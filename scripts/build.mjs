import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import terser from '../vendor/terser.cjs';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const [page, engine, ui, css, pico, paths, picoLicense, iconLicense] = await Promise.all([
  'src/index.html', 'src/calculator.ts', 'src/main.ts', 'src/style.css',
  'vendor/pico.min.css', 'vendor/icons.json', 'vendor/pico.LICENSE', 'vendor/lucide.LICENSE'
].map(read));

// One named import connects the two files. Fail if the module graph changes.
const link = /^import \{ ([\w, ]+) \} from '\.\/calculator\.ts';/;
const controller = stripTypeScriptTypes(ui).trim();
const core = stripTypeScriptTypes(engine).trim();
const names = controller.match(link)?.[1];
if (!names || /^import /m.test(controller.replace(link, '') + core)) throw Error('Unexpected imports');
for (const name of names.split(', ')) {
  if (!core.includes('export function ' + name + '(') && !core.includes('export const ' + name + ' ')) {
    throw Error('Missing calculator export ' + name);
  }
}
const js = core.replace(/^export /gm, '') + '\n' + controller.replace(link, '');
const { code } = await terser.minify(js, { module: true, ecma: 2022, compress: { passes: 2 }, mangle: true });
if (!code || /<\/script/i.test(code)) throw Error('Unsafe or empty script');
const styles = css.replace(/\s+/g, ' ').replace(/\s*([{}:;,>])\s*/g, '$1').replaceAll(';}','}');
const icons = JSON.parse(paths);
const html = page.trim().replace(/>\s+</g, '><').replace(/{{(\w+)}}/g, (_, name) => {
  if (!icons[name]) throw Error('Missing icon ' + name);
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">' + icons[name] + '</svg>';
}).replace('/* CSS */', () => pico + styles).replace('/* JS */', () => code)
  + '\n<!--\n' + picoLicense + '\n' + iconLicense + '\n-->\n';
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', html);
console.log('Built dist/index.html (' + Buffer.byteLength(html) + ' bytes)');
