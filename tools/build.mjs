#!/usr/bin/env node
// Build: src/  ->  www/index.html (ONE file). Run:  node tools/build.mjs [--release]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const release = process.argv.includes('--release');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const read = (p) => readFileSync(join(src, p), 'utf8');
const m = JSON.parse(read('manifest.json'));
let css = m.css.map((n) => read(`css/${n}.css`)).join('');
let js = m.js.map((n) => read(`js/${n}.js`)).join('');
if (release) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n{2,}/g, '\n');
}
const page = read('index.html').replace('@@CSS@@\n', () => css).replace('@@JS@@\n', () => js);
mkdirSync(join(root, 'www'), { recursive: true });
writeFileSync(join(root, 'www', 'index.html'), page);
console.log('Built www/index.html' + (release ? ' (release)' : ''), (page.length / 1024).toFixed(0) + ' KB');
