import { projects } from './app/content.js';

// Static files on GitHub Pages: no server. The home page and each project's demo page are
// rendered to real HTML at build time, so content paints before the JS runs. Any other
// path gets the SPA fallback (copied to 404.html by the build script), routed on the client.
export default {
  ssr: false,
  prerender: ['/', ...projects.map(({ id }) => `/demo/${id}`)],
};
