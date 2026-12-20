// ---- Settings ----
const FONT_SIZE = 18;            // px per character cell
const MIN_SPEED = 8;             // cells per second
const MAX_SPEED = 26;
const TRAIL_LIFE = [1.0, 2.2];   // seconds a letter stays visible (min, max)
const GREEN = '#00ff41';
const HEAD = '#d8ffe0';
const TYPED = '#d8ffe0';         // colour of the letters you type
const TYPED_SIZE = 64;           // font size (px) of the letters you type
const ECHO_MS = 1200;            // a letter you just typed stays visible this long
const GLOW_MS = 8000;            // each part of a typed letter fades out this long after the rain head passes it

// 3D scene (distances in px; z = 0 is the screen, positive is further away)
const FOCAL = 800;               // perspective strength: smaller is more dramatic
const NEAR_Z = -300;
const FAR_Z = 900;
const DENSITY = 0.3;             // rain columns per px of window width
const MAX_YAW = 0.6;             // how far the camera swings left / right (radians)
const MAX_PITCH = 0.3;           // how far it tilts up / down

// Cursor interaction (in rem)
const CLEAR_REM = 0.5;           // no letter may enter this radius around the cursor
const BEND_REM = 6;              // letters start bending around the cursor from this far away

// Half-width katakana + digits + a few symbols, as in the film
const CHARS = 'ｦｧｨｩｪｫｬｭｮｯｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789:.=*+-<>'.split('');
const FONT = `${FONT_SIZE}px "Hiragino Kaku Gothic ProN", "Noto Sans JP", "MS Gothic", monospace`;
const SPRITE = FONT_SIZE * 2;    // sprite size, with room for the glow

const LETTER_RES = 3;            // sharpness of the typed letters

// A typed letter covers a block of rain cells: this many columns and rows
const TYPED_COLS = Math.ceil(TYPED_SIZE * 0.7 / FONT_SIZE);
const TYPED_ROWS = Math.ceil(TYPED_SIZE * 1.1 / FONT_SIZE);

// Elements that keep their normal click and keyboard behaviour
const CONTROLS = 'a, button, input, textarea, select';

// Runs the rain on the given canvas and returns a function that stops it
export function createRain(canvas) {
    const ctx = canvas.getContext('2d');
    const listeners = new AbortController();
    const { signal } = listeners;

    let width, height, rows, columns, drops;
    let halfHeight, worldRows;       // vertical extent of the 3D rain
    const camera = { yaw: 0, pitch: 0 };
    let atlas = {};                  // char -> { green, head, pale } pre-rendered sprites
    let clearRadius, bendRadius;

    // Cursor state: the position is smoothed, and "strength" fades the effect in and out
    const cursor = { x: -9999, y: -9999, tx: -9999, ty: -9999, strength: 0, inside: false };

    // Typed letters: "col,row" of the top-left cell -> { image, born, lit } (lit = per-cell time the rain head last passed)
    const typed = new Map();
    // Every rain cell a typed letter covers: "col,row" -> { letter, idx }
    const cover = new Map();
    const caret = { col: 0, row: 0, startCol: 0, active: false };

    const cellKey = (col, row) => `${col},${row}`;

    let clock = performance.now();   // current frame time, shared with reveal

    function rebuildCover() {
        cover.clear();
        typed.forEach((letter, key) => {
            const [col, row] = key.split(',').map(Number);
            for (let c = 0; c < TYPED_COLS; c++) {
                for (let r = 0; r < TYPED_ROWS; r++) cover.set(cellKey(col + c, row + r), { letter, idx: r * TYPED_COLS + c });
            }
        });
    }

    const rand = (min, max) => min + Math.random() * (max - min);
    const randomChar = () => CHARS[Math.floor(Math.random() * CHARS.length)];

    // ---- Sprites ----
    // Each glyph is drawn once, mirrored like in the film, so frames only copy images
    function makeSprite(char, color, glow, dpr) {
        const c = document.createElement('canvas');
        c.width = c.height = SPRITE * dpr;
        const g = c.getContext('2d');
        g.scale(dpr, dpr);
        g.translate(SPRITE / 2, SPRITE / 2);
        g.scale(-1, 1);
        g.font = FONT;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = color;
        g.shadowColor = color;
        g.shadowBlur = glow;
        g.fillText(char, 0, 0);
        return c;
    }

    function buildAtlas(dpr) {
        atlas = {};
        CHARS.forEach(ch => {
            atlas[ch] = {
                green: makeSprite(ch, GREEN, 6, dpr),
                head: makeSprite(ch, HEAD, 12, dpr),
                pale: makeSprite(ch, TYPED, 10, dpr)
            };
        });
    }

    // ---- Drops ----
    // Each drop is a vertical column of rain at its own place (x, z) in the 3D scene
    function newDrop(startAnywhere = false) {
        return {
            x: rand(-1.2, 1.2) * width,
            z: rand(NEAR_Z, FAR_Z),
            head: startAnywhere ? Math.floor(rand(0, worldRows)) : -Math.floor(rand(0, 25)),
            lastRow: -999,
            prevRow: null,           // row of the typed plane the head was seen over last frame
            speed: rand(MIN_SPEED, MAX_SPEED),
            life: rand(TRAIL_LIFE[0], TRAIL_LIFE[1]),
            cells: []                // { row, char, age, isHead }
        };
    }

    function resize() {
        const dpr = window.devicePixelRatio || 1;
        width = canvas.clientWidth;
        height = canvas.clientHeight;

        canvas.width = width * dpr;
        canvas.height = height * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
        // Measured to the edge of a letter, so add half a letter to get the distance to its centre
        clearRadius = CLEAR_REM * rem + FONT_SIZE / 2;
        bendRadius = Math.max(BEND_REM * rem, clearRadius * 2);

        rows = Math.ceil(height / FONT_SIZE);
        columns = Math.ceil(width / FONT_SIZE);
        halfHeight = height * 0.9;
        worldRows = Math.ceil(halfHeight * 2 / FONT_SIZE);
        drops = Array.from({ length: Math.round(width * DENSITY) }, () => newDrop(true));

        buildAtlas(dpr * 1.5);       // extra resolution for letters close to the camera
    }

    // ---- Cursor avoidance ----
    // Letters inside the bend radius are pushed outwards so that nothing is left inside
    // the clear radius. Distance maps linearly from [0, bend] to [clear, bend], which makes
    // the letters flow smoothly around the cursor instead of jumping.
    function avoid(x, y) {
        if (cursor.strength < 0.001) return [x, y];

        const dx = x - cursor.x;
        const dy = y - cursor.y;
        const d = Math.hypot(dx, dy);
        if (d >= bendRadius) return [x, y];

        const pushed = clearRadius + (bendRadius - clearRadius) * (d / bendRadius);
        const d2 = d + (pushed - d) * cursor.strength;
        const ux = d > 0.001 ? dx / d : 1;
        const uy = d > 0.001 ? dy / d : 0;
        return [cursor.x + ux * d2, cursor.y + uy * d2];
    }

    // ---- 3D projection ----
    // Turns the scene around its middle by the camera angles, then applies perspective
    function makeProjector(drop) {
        const pivot = (NEAR_Z + FAR_Z) / 2;
        const cosY = Math.cos(camera.yaw), sinY = Math.sin(camera.yaw);
        const cosP = Math.cos(camera.pitch), sinP = Math.sin(camera.pitch);
        const x = drop.x * cosY + (drop.z - pivot) * sinY;
        const turned = (drop.z - pivot) * cosY - drop.x * sinY;

        return y => {
            const depth = turned * cosP + y * sinP + pivot;
            const scale = FOCAL / Math.max(FOCAL * 0.3, FOCAL + depth);
            return {
                x: width / 2 + x * scale,
                y: height / 2 + (y * cosP - turned * sinP) * scale,
                scale,
                // Far letters are dimmer
                light: Math.max(0.15, Math.min(1, 1 - (depth - NEAR_Z) / (FAR_Z - NEAR_Z) * 0.85))
            };
        };
    }

    const worldY = row => row * FONT_SIZE - halfHeight;

    // Typed letters live on a flat plane inside the scene at z = 0. Seen from the front, a point
    // on that plane is exactly where it would be on screen.
    function planeToScreen(px, py) {
        return makeProjector({ x: px - width / 2, z: 0 })(py - height / 2);
    }

    // The opposite: which point of the plane is seen at this screen position
    function screenToPlane(sx, sy) {
        const pivot = (NEAR_Z + FAR_Z) / 2;
        const cosY = Math.cos(camera.yaw), sinY = Math.sin(camera.yaw);
        const cosP = Math.cos(camera.pitch), sinP = Math.sin(camera.pitch);
        const u = (sx - width / 2) / FOCAL;
        const v = (sy - height / 2) / FOCAL;
        const turned = -pivot * cosY;
        const depth = FOCAL + pivot + turned * cosP;

        // Two linear equations in the plane's x and y
        const a = cosY + u * sinY * cosP, b = -u * sinP, e = u * depth + pivot * sinY;
        const c = sinY * sinP + v * sinY * cosP, d = cosP - v * sinP, f = v * depth + turned * sinP;
        const det = a * d - b * c;
        return { x: (e * d - b * f) / det + width / 2, y: (a * f - e * c) / det + height / 2 };
    }

    function ownerAt(point) {
        const plane = screenToPlane(point.x, point.y);
        return cover.get(cellKey(Math.floor(plane.x / FONT_SIZE), Math.floor(plane.y / FONT_SIZE)));
    }

    // While the head of a drop crosses a typed letter on screen, that part of the letter is
    // revealed (it then fades). All rows passed since the last frame count.
    function reveal(drop, point) {
        if (!cover.size) return;
        const plane = screenToPlane(point.x, point.y);
        const col = Math.floor(plane.x / FONT_SIZE);
        const to = Math.floor(plane.y / FONT_SIZE);
        const from = drop.prevRow ?? to;
        drop.prevRow = to;

        for (let row = Math.max(0, Math.min(from, to)); row <= Math.min(rows, Math.max(from, to)); row++) {
            const owner = cover.get(cellKey(col, row));
            if (owner) owner.letter.lit[owner.idx] = clock;
        }
    }

    function drawCell(cell, point) {
        const sprite = SPRITE * point.scale;
        if (point.x < -sprite || point.x > width + sprite || point.y < -sprite || point.y > height + sprite) return;

        const sprites = atlas[cell.char];
        const owner = cover.size ? ownerAt(point) : undefined;
        const image = owner ? sprites.pale : cell.isHead ? sprites.head : sprites.green;
        const [x, y] = avoid(point.x, point.y);

        ctx.globalAlpha = (cell.isHead ? 1 : cell.alpha) * point.light;
        ctx.drawImage(image, x - sprite / 2, y - sprite / 2, sprite, sprite);
    }

    // ---- Typed text ----
    // Each typed letter is drawn once, flat, and then mapped onto the plane
    function makeLetterImage(char) {
        const c = document.createElement('canvas');
        c.width = TYPED_COLS * FONT_SIZE * LETTER_RES;
        c.height = TYPED_ROWS * FONT_SIZE * LETTER_RES;
        const g = c.getContext('2d');
        g.scale(LETTER_RES, LETTER_RES);
        g.font = `600 ${TYPED_SIZE}px "Hiragino Kaku Gothic ProN", "Noto Sans JP", "MS Gothic", monospace`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = TYPED;
        g.shadowColor = TYPED;
        g.shadowBlur = 16 * LETTER_RES;
        g.fillText(char, TYPED_COLS * FONT_SIZE / 2, TYPED_ROWS * FONT_SIZE / 2);
        return c;
    }

    // Draws with (0, 0)-(w, h) stretched over the given part of the plane, as the camera sees it
    function onPlane(px, py, w, h, draw) {
        const a = planeToScreen(px, py);
        const b = planeToScreen(px + w, py);
        const c = planeToScreen(px, py + h);
        ctx.save();
        ctx.transform((b.x - a.x) / w, (b.y - a.y) / w, (c.x - a.x) / h, (c.y - a.y) / h, a.x, a.y);
        draw();
        ctx.restore();
    }

    // Typed letters are hidden. As the rain head runs down through the block a letter covers,
    // each cell it passes reveals that part of the letter, which then fades over GLOW_MS.
    // A brief echo of the whole letter is also drawn right after typing.
    function drawTyped(now) {
        typed.forEach((letter, key) => {
            const [col, row] = key.split(',').map(Number);
            const echo = 1 - (now - letter.born) / ECHO_MS;
            const size = FONT_SIZE * LETTER_RES;

            // Cell by cell: the whole letter during the echo, then only what the rain has passed
            letter.lit.forEach((litAt, idx) => {
                const alpha = Math.max(echo, 1 - (now - litAt) / GLOW_MS);
                if (alpha <= 0) return;

                const c = idx % TYPED_COLS;
                const r = Math.floor(idx / TYPED_COLS);
                onPlane((col + c) * FONT_SIZE, (row + r) * FONT_SIZE, FONT_SIZE, FONT_SIZE, () => {
                    ctx.globalAlpha = Math.min(1, alpha);
                    ctx.drawImage(letter.image, c * size, r * size, size, size, 0, 0, FONT_SIZE, FONT_SIZE);
                });
            });
        });
        ctx.globalAlpha = 1;

        // Blinking caret
        if (caret.active && now % 1060 < 530) {
            const tall = TYPED_ROWS * FONT_SIZE;
            onPlane(caret.col * FONT_SIZE, caret.row * FONT_SIZE, 3, tall, () => {
                ctx.fillStyle = TYPED;
                ctx.fillRect(0, 0, 3, tall);
            });
        }
    }

    function moveCaret(col, row) {
        const lastRow = Math.max(0, rows - TYPED_ROWS);
        caret.col = Math.max(0, col);
        caret.row = Math.max(0, Math.min(lastRow, row));
        if (caret.col + TYPED_COLS > columns) {   // wrap at the right edge
            caret.col = caret.startCol;
            caret.row = Math.min(lastRow, caret.row + TYPED_ROWS);
        }
    }

    // ---- Animation ----
    let last = performance.now();

    function frame(now) {
        const dt = Math.min((now - last) / 1000, 0.1);
        last = now;
        clock = now;

        // Ease the cursor position and the strength of the effect
        cursor.x += (cursor.tx - cursor.x) * Math.min(1, dt * 25);
        cursor.y += (cursor.ty - cursor.y) * Math.min(1, dt * 25);
        cursor.strength += ((cursor.inside ? 1 : 0) - cursor.strength) * Math.min(1, dt * 10);

        // The camera follows the cursor, and drifts back to the front when it leaves
        const yaw = cursor.inside ? (cursor.tx / width - 0.5) * 2 * MAX_YAW : 0;
        const pitch = cursor.inside ? (cursor.ty / height - 0.5) * 2 * MAX_PITCH : 0;
        camera.yaw += (yaw - camera.yaw) * Math.min(1, dt * 3);
        camera.pitch += (pitch - camera.pitch) * Math.min(1, dt * 3);

        ctx.globalAlpha = 1;
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, width, height);

        // Far columns are drawn first, so near ones pass in front of them
        const turnedDepth = d => d.z * Math.cos(camera.yaw) - d.x * Math.sin(camera.yaw);
        // Columns behind the typed plane (z > 0) go before it, the others after it
        drops.sort((a, b) => (b.z > 0) - (a.z > 0) || turnedDepth(b) - turnedDepth(a));
        let typedDrawn = false;

        drops.forEach((drop, i) => {
            if (!typedDrawn && drop.z <= 0) {
                drawTyped(now);
                typedDrawn = true;
            }

            // Move the head down; each new row it enters gets a new letter
            drop.head += drop.speed * dt;
            const row = Math.floor(drop.head);
            const project = makeProjector(drop);

            if (row !== drop.lastRow) {
                drop.cells.forEach(c => { c.isHead = false; });
                if (row >= 0 && row < worldRows) {
                    drop.cells.push({ row, char: randomChar(), age: 0, isHead: true });
                }
                drop.lastRow = row;
            }
            if (row >= 0 && row < worldRows) reveal(drop, project(worldY(row)));

            // Age the trail, occasionally change a letter, and draw
            drop.cells = drop.cells.filter(cell => {
                cell.age += dt;
                const fade = 1 - cell.age / drop.life;
                if (fade <= 0) return false;

                cell.alpha = fade * fade;
                if (!cell.isHead && Math.random() < 0.002) cell.char = randomChar();
                drawCell(cell, project(worldY(cell.row)));
                return true;
            });

            // Finished and fully faded: start again after a random pause
            if (row >= worldRows && drop.cells.length === 0) drops[i] = newDrop();
        });

        ctx.globalAlpha = 1;
        raf = requestAnimationFrame(frame);
    }

    // ---- Input ----
    // Pointer position relative to the canvas, which need not fill the window
    const local = e => {
        const rect = canvas.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    window.addEventListener('pointermove', e => {
        const { x, y } = local(e);
        if (!cursor.inside) {
            cursor.x = x;               // appear at the cursor, don't slide in from elsewhere
            cursor.y = y;
        }
        cursor.tx = x;
        cursor.ty = y;
        cursor.inside = true;
    }, { signal });

    document.documentElement.addEventListener('pointerleave', () => { cursor.inside = false; }, { signal });
    window.addEventListener('pointerup', e => { if (e.pointerType === 'touch') cursor.inside = false; }, { signal });
    window.addEventListener('blur', () => { cursor.inside = false; }, { signal });

    // Press anywhere to place the caret, then type
    window.addEventListener('pointerdown', e => {
        if (e.target.closest(CONTROLS)) {
            caret.active = false;
            return;
        }
        caret.active = true;
        const { x, y } = local(e);
        const plane = screenToPlane(x, y);
        caret.startCol = Math.max(0, Math.min(columns - TYPED_COLS, Math.floor(plane.x / FONT_SIZE)));
        moveCaret(caret.startCol, Math.floor(plane.y / FONT_SIZE));
    }, { signal });

    window.addEventListener('keydown', e => {
        if (!caret.active || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.(CONTROLS)) return;

        const here = cellKey(caret.col, caret.row);

        if (e.key === 'Escape') {
            caret.active = false;
        } else if (e.key === 'Enter') {
            moveCaret(caret.startCol, caret.row + TYPED_ROWS);
        } else if (e.key === 'Backspace') {
            if (caret.col > caret.startCol) moveCaret(caret.col - TYPED_COLS, caret.row);
            typed.delete(cellKey(caret.col, caret.row));
            rebuildCover();
        } else if (e.key === 'ArrowLeft') {
            moveCaret(caret.col - TYPED_COLS, caret.row);
        } else if (e.key === 'ArrowRight') {
            moveCaret(caret.col + TYPED_COLS, caret.row);
        } else if (e.key === 'ArrowUp') {
            moveCaret(caret.col, caret.row - TYPED_ROWS);
        } else if (e.key === 'ArrowDown') {
            moveCaret(caret.col, caret.row + TYPED_ROWS);
        } else if (e.key.length === 1) {
            if (e.key === ' ') typed.delete(here);
            else typed.set(here, { image: makeLetterImage(e.key), born: performance.now(), lit: new Array(TYPED_COLS * TYPED_ROWS).fill(-Infinity) });
            rebuildCover();
            moveCaret(caret.col + TYPED_COLS, caret.row);
        } else {
            return;
        }
        e.preventDefault();
    }, { signal });

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    let raf = requestAnimationFrame(frame);

    // Stop the animation and remove every listener (called when the component unmounts)
    return () => {
        cancelAnimationFrame(raf);
        observer.disconnect();
        listeners.abort();
    };
}
