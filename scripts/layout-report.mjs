import { readFile, writeFile, mkdir } from 'node:fs/promises';
import './build.mjs';

const template = await readFile('qa/responsive.html', 'utf8');
const app = await readFile('dist/index.html', 'utf8');
// Isolate preferences and keep geometry still without opening 12 GPU contexts.
const isolated = app.replace('<head>', '<head><script>Object.defineProperty(window,"localStorage",{value:{getItem(k){return k==="forma.fx"?"off":null},setItem(){}}})</script>');
const literal = JSON.stringify(isolated).replaceAll('<', '\\u003c');
const report = template.replace('/* INLINE_APP */ ""', () => literal);
await mkdir('report', { recursive: true });
await writeFile('report/responsive.html', report);
console.log('Open report/responsive.html in a browser to run the layout checks.');
