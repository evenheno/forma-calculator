import { readFile, writeFile, mkdir } from 'node:fs/promises';
import './build.mjs';

const template = await readFile('qa/responsive.html', 'utf8');
const app = await readFile('dist/index.html', 'utf8');
// Prevent test previews from reading or changing a user's theme and sound preferences.
// The app's own storage fallback paths are exercised instead.
const isolated = app.replace('<head>', '<head><script>Object.defineProperty(window,"localStorage",{get(){throw Error("QA isolation")}})</script>');
const literal = JSON.stringify(isolated).replaceAll('<', '\\u003c');
const report = template.replace('/* INLINE_APP */ ""', () => literal);
await mkdir('report', { recursive: true });
await writeFile('report/responsive.html', report);
console.log('Open report/responsive.html in a browser to run the layout checks.');
