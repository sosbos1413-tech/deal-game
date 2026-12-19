import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' blob: data:",
  "connect-src 'self'",
  "frame-src 'self' blob:",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]);
}

/** يولّد sw.js بقائمة ملفات البناء ونسخة مشتقة من محتواها. */
function serviceWorker() {
  return {
    name: 'diwan-sw',
    apply: 'build',
    closeBundle() {
      const dist = path.resolve('dist');
      const files = walk(dist).filter((f) => !/sw\.js$|\.map$|README\.txt$/.test(f)).sort();
      const rel = files.map((f) => './' + path.relative(dist, f).split(path.sep).join('/'));
      const h = crypto.createHash('sha256');
      for (const f of files) h.update(fs.readFileSync(f));
      const src = fs.readFileSync(path.resolve('src/sw.js'), 'utf8')
        .replace('__VERSION__', h.digest('hex').slice(0, 12))
        .replace('__ASSETS__', JSON.stringify(['./', ...rel]));
      fs.writeFileSync(path.join(dist, 'sw.js'), src);
    },
  };
}

function csp(single) {
  return {
    name: 'diwan-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return single ? html : html.replace('<!--CSP-->', `<meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
    },
  };
}

export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: './',
    plugins: [react(), single ? viteSingleFile() : serviceWorker(), csp(single)],
    define: { 'import.meta.env.VITE_SINGLE': JSON.stringify(single) },
    build: {
      outDir: single ? 'dist-single' : 'dist',
      emptyOutDir: true,
      assetsInlineLimit: single ? 100_000_000 : 4096,
      sourcemap: false,
      target: 'es2022',
    },
    server: { host: true },
  };
});
