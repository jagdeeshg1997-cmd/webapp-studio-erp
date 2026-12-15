// Builds the whole ERP into one self-contained HTML file: npm run build:html -> dist-html/webapp-studio-erp.html
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { readFileSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';

const ASSETS = { '/logo.png': 'image/png', '/icon.png': 'image/png', '/logo-reverse.svg': 'image/svg+xml', '/icon.svg': 'image/svg+xml', '/favicon.svg': 'image/svg+xml' };
const dataUrl = (p) => `data:${ASSETS[p]};base64,${readFileSync(resolve('public' + p)).toString('base64')}`;

// Logos are referenced as "/logo.png" etc.; in a single file they become data URLs.
const inlineAssets = () => ({
  name: 'inline-public-assets',
  enforce: 'pre',
  transform(code, id) {
    if (!/\/src\/.*\.jsx$/.test(id)) return null;
    let out = code;
    for (const p of Object.keys(ASSETS)) out = out.split(`"${p}"`).join(JSON.stringify(dataUrl(p)));
    return out === code ? null : out;
  },
  transformIndexHtml(html) {
    return html.replace('href="/favicon.svg"', `href="${dataUrl('/favicon.svg')}"`);
  },
  closeBundle() {
    try { renameSync(resolve('dist-html/index.html'), resolve('dist-html/webapp-studio-erp.html')); } catch { /* already renamed */ }
  },
});

export default defineConfig({
  root: 'standalone',
  publicDir: false,
  plugins: [inlineAssets(), react(), viteSingleFile()],
  build: { outDir: '../dist-html', emptyOutDir: true, target: 'es2022' },
});
