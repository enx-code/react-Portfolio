import { useEffect, useRef } from 'react';
import { createRain } from './rain.js';

export default function MatrixRain() {
    const canvasRef = useRef(null);

    // The animation draws straight to the canvas, so React only starts and stops it
    useEffect(() => createRain(canvasRef.current), []);

    return <canvas ref={canvasRef} id="rain" aria-hidden="true" />;
}
