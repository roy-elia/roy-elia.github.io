# Roy Elia — portfolio

![Screenshot of the portfolio home page](public/site-preview.png)

Source for [roy-elia.github.io](https://roy-elia.github.io): a portfolio where every project can be tried live, from a Shopify store and an AI agent pipeline to Mac apps and a deployed ML model. Each project opens a working (or clearly labelled simulated) demo in the browser.

Built with [React Router](https://reactrouter.com/) in framework mode (the home page and demo pages are prerendered to static HTML at build time), [Three.js](https://threejs.org/) and [Framer Motion](https://www.framer.com/motion/), and deployed as a static site on GitHub Pages.

## Credits

- **Template:** based on [Hamish Williams' open-source portfolio](https://github.com/HamishMW/portfolio), used under the MIT licence (see `LICENSE`). The theme and components come from his work; the content, demos and green accent are mine.
- **Font:** [Montserrat](https://github.com/JulietaUla/Montserrat) by The Montserrat Project Authors, under the SIL Open Font License 1.1, installed from the [`@fontsource/montserrat`](https://www.npmjs.com/package/@fontsource/montserrat) npm package.
- **3D models:** the phone and laptop models (`app/assets/iphone-pro-max.glb`, `app/assets/macbook-pro-16.glb`) are generated from three.js geometry by `scripts/build-device-models.mjs`; run `node scripts/build-device-models.mjs` after changing a dimension there.

## Develop

Requires Node.js 19.9+ and npm 9.6+.

```bash
npm install
npm run dev        # dev server
npm run build      # static build in build/client (also writes 404.html for SPA deep links)
npm run e2e        # Playwright tests (builds and serves the site itself)
```

All facts, projects and links live in `app/content.js`.

## Maintenance scripts

- `python3 scripts/redact-resume.py` writes `public/roy-elia-resume.pdf` from the source résumé with the phone number redacted; `node scripts/check-resume.mjs` verifies it.
- `node scripts/snapshot-casa.mjs` saves the five Casa product pages as runnable HTML in `public/casa-live/`, which the Casa demo's Live mode runs inside the device frames (the store itself refuses to be framed). Run it again after a theme change.
- `scripts/films/` makes a demo's film, which plays on its laptop before the demo (`app/demos/film/`). `iris/scene.js` is the 3D scene, on the beat of `iris/cues.json`, which holds the music and effects. `node scripts/films/render.mjs iris stills 6.5,12` draws single frames to check; `WIDTH=960 PASSES=4 ... iris video` draws a quick draft; `PASSES=20 ... iris video 0 15` and `... 15 29.5`, side by side, draw the picture (keep one take in the folder: `encode.mjs` joins every `picture-*.mp4`); `python scripts/films/sound.py scripts/films/iris media-src/films/iris/sound.wav` makes the soundtrack (all synthesised, nothing to license); `node scripts/films/encode.mjs iris` writes `public/media/films/`. It needs the raw recording's frames in `media-src/films/iris/`, which stay out of the repo.
- `node scripts/capture-textures.mjs` rebuilds the site and screenshots each demo into `app/assets/demo-*.jpg`, the textures on the 3D devices. Run it again after any demo changes (`CAPTURE_PORT` sets the port, `SKIP_BUILD=1` reuses the last build).
