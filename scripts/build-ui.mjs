import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const jsResult = await esbuild.build({
  entryPoints: [path.join(root, 'src/ui/main.ts')],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: true,
  write: false,
});

const bundledJs = jsResult.outputFiles[0].text;
const css = fs.readFileSync(path.join(root, 'src/ui/styles.css'), 'utf8');
const template = fs.readFileSync(path.join(root, 'src/ui/index.html'), 'utf8');

const html = template
  .replace('/* __INLINE_CSS__ */', () => css)
  .replace('/* __INLINE_JS__ */', () => bundledJs);

const distDir = path.join(root, 'dist');
fs.mkdirSync(distDir, { recursive: true });
fs.writeFileSync(path.join(distDir, 'board.html'), html, 'utf8');
console.log(`Built dist/board.html (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KiB)`);
