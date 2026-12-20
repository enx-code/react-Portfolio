# React Portfolio

My personal portfolio as a front-end developer, built with React and Bootstrap.

**[View the live site](https://enx-code.github.io/react-Portfolio/)**

## Pages

- **Home:** an interactive 3D digital rain background. Move the cursor to turn the view, or click the background and type. Includes links to LinkedIn, WhatsApp, email and Instagram.
- **About Me:** a short introduction.
- **Work:** my projects, each with a screenshot, a link and a details page.
- **Contact Me:** a contact form that sends messages through [Web3Forms](https://web3forms.com/).

## Built with

- React and React Router
- Bootstrap
- JavaScript, CSS and the Canvas API
- Vite
- GitHub Actions and GitHub Pages

## Run it locally

```bash
git clone https://github.com/enx-code/react-Portfolio.git
cd react-Portfolio
npm install
npm run dev
```

For the contact form to work, create a `.env.local` file with your own Web3Forms access key:

```
VITE_WEB3FORMS_KEY=your_access_key
```

## Deployment

Every push to `main` builds the site and deploys it to GitHub Pages.

## License

[MIT](LICENSE)
