import { reactRouter } from '@react-router/dev/vite';
import { defineConfig } from 'vite';
import jsconfigPaths from 'vite-jsconfig-paths';
import mediaVersions from './scripts/media-versions.mjs';

export default defineConfig({
  assetsInclude: ['**/*.glb', '**/*.hdr', '**/*.glsl'],
  build: {
    // The 3D screens' placeholder captures (app/assets/demo-*-placeholder.jpg, 350-800 B
    // each) stay files: inlined, nine of them rode in the first-load JS as base64 (~4.5 KB
    // of a budget they don't need: the home page preloads them at the first scroll)
    assetsInlineLimit: (filePath, content) =>
      /demo-[\w-]+-placeholder\.jpg$/.test(filePath) ? false : content.length < 1024,
  },
  server: {
    port: 7777,
  },
  plugins: [
    reactRouter(),
    jsconfigPaths(),
    mediaVersions(),
  ],
});
