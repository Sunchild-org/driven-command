import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

/**
 * Lists the Firebase files in index.html. The app loads them a moment after opening, and public/sw.js only saves
 * files named in the page, so without this a phone that has opened the app once cannot open it with no signal.
 * The spreadsheet reader is left out: it is large and only used when an attendance file is imported.
 */
const listLaterFiles = () => ({
  name: 'list-later-files',
  transformIndexHtml: {
    order: 'post',
    handler: (html, { bundle }) => Object.values(bundle || {})
      .filter((file) => file.type === 'chunk' && !file.isEntry && !/xlsx|demo/.test(file.fileName))
      .map((file) => ({
        tag: 'link',
        attrs: { rel: 'modulepreload', crossorigin: true, href: './' + file.fileName },
        injectTo: 'head'
      }))
  }
});

export default defineConfig({
  base: './',
  plugins: [preact(), listLaterFiles()],
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 900 }
});
