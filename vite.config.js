import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'remove-source-redirect',
      apply: 'build',
      transformIndexHtml: {
        order: 'pre',
        handler: html => html.replace(/<!-- source-only -->[\s\S]*?<!-- \/source-only -->/, '')
      }
    },
    viteSingleFile()
  ],
  build: { chunkSizeWarningLimit: 12000 }
});
