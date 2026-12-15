import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import terser from '../vendor/terser.cjs';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const [page, engine, sound, display, effects, ui, css, pico, paths, picoLicense, iconLicense] = await Promise.all([
  'src/index.html', 'src/calculator.ts', 'src/sound.ts', 'src/display.ts', 'src/effects.ts', 'src/main.ts', 'src/style.css',
  'vendor/pico.min.css', 'vendor/icons.json', 'vendor/pico.LICENSE', 'vendor/lucide.LICENSE'
].map(read));

// Only the controller imports modules. Inline each dependency in its own scope.
const sources = new Map([['calculator', engine], ['sound', sound], ['display', display], ['effects', effects]]);
const link = /^import \{ ([\w, ]+) \} from '\.\/(\w+)\.ts';/gm;
const js = stripTypeScriptTypes(ui).replace(link, (_, names, name) => {
  if (!sources.has(name)) throw Error('Unexpected module ' + name);
  const source = stripTypeScriptTypes(sources.get(name));
  sources.delete(name);
  if (/^import /m.test(source)) throw Error('Expected a leaf module');
  const exports = new Set(Array.from(source.matchAll(/^export (?:function|const|class) (\w+)/gm), m => m[1]));
  for (const symbol of names.split(', ')) {
    if (!exports.has(symbol)) throw Error('Missing export ' + symbol);
  }
  return 'const {' + names + '} = (() => {\n' + source.replace(/^export /gm, '') + '\nreturn {' + names + '};})();';
});
if (sources.size || /^import /m.test(js)) throw Error('Check the controller imports');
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
