import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

execFileSync(process.execPath, ['scripts/build.mjs']);
const html = readFileSync('dist/index.html', 'utf8');
const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)?.[1]!;
const keys = [...html.matchAll(/<button[^>]* data-key="([^"]+)"/g)].map(m => m[1]!);

test('production page is single-file and has all 20 distinct keys', () => {
  assert.deepEqual(readdirSync('dist'), ['index.html']);
  assert.equal(keys.length, 20);
  assert.equal(new Set(keys).size, 20);
  assert.ok(script);
  assert.doesNotMatch(html, /<script[^>]+src=|href="(?!data:)|@import\s|url\(["']?https?:|{{\w+}}/i);
  assert.ok(Buffer.byteLength(html) < 150_000);
});

// A minimal DOM adapter executes the shipped script, including minification.
// This checks event wiring and accessible text, without simulating CSS layout.
class ElementStub {
  children: ElementStub[] = [];
  open = false;
  hidden = false;
  style = {};
  dataset: Record<string, string> = {};
  textContent = '';
  clientWidth = 256;
  classList = { add() {}, remove() {}, toggle() {} };
  onclick!: () => void;
  append(child: ElementStub) { this.children.push(child); }
  replaceChildren() { this.children = []; }
  showModal() { this.open = true; }
  close() { this.open = false; }
  toggleAttribute() {}
  setAttribute() {}
  focus() {}
}

function mounted() {
  const ids = new Map([...html.matchAll(/ id="([^"]+)"/g)].map(m => [m[1]!, new ElementStub()]));
  const element = (id: string) => ids.get(id)!;
  const dialog = new ElementStub();
  const buttons = keys.map(key => Object.assign(new ElementStub(), { dataset: { key } }));
  const events: Record<string, Function> = {};
  const document = {
    documentElement: new ElementStub(),
    getElementById: element,
    querySelector: () => dialog,
    querySelectorAll: () => buttons,
    createElement: () => new ElementStub(),
    addEventListener: (event: string, listener: Function) => { events[event] = listener; }
  };
  runInNewContext(script, {
    document, HTMLButtonElement: ElementStub, setTimeout() {},
    window: { setTimeout() {}, clearTimeout() {} },
    ResizeObserver: class { observe() {} }
  }, { timeout: 1500 });
  const tap = (key: string) => buttons.find(b => b.dataset.key === key)!.onclick();
  const type = (key: string) => events.keydown!({ key, preventDefault() {} });
  return { element, tap, type, dialog, root: document.documentElement };
}

test('mixed keypad and keyboard input reaches the shipped display', () => {
  const { element, tap, type } = mounted();
  ['0', '.', '1', '+'].forEach(tap);
  [',', '2', 'Enter'].forEach(type);
  assert.equal(element('spoken').textContent, '0.1 + 0.2 = 0.3');
  assert.equal(element('digits').children.length, 3);
  type('Enter');
  assert.equal(element('spoken').textContent, '0.3 + 0.2 = 0.5');
});

test('errors recover, history recalls, and dialogs block calculator input', () => {
  const { element, tap, type, dialog } = mounted();
  ['8','/','0','='].forEach(tap);
  assert.equal(element('spoken').textContent, 'Cannot divide by zero');
  ['6','*','7','='].forEach(tap);
  type('Escape');
  type('h');
  assert.equal(dialog.open, true);
  type('9');
  assert.equal(element('spoken').textContent.trim(), '0');
  element('items').children[0]!.onclick();
  assert.equal(dialog.open, false);
  assert.equal(element('spoken').textContent.trim(), '42');
  element('history').onclick();
  element('clear-history').onclick();
  assert.equal(element('empty').hidden, false);
  assert.equal(element('items').children.length, 0);
});

test('theme and shortcuts work with storage disabled', () => {
  const { element, root, type } = mounted();
  element('theme').onclick();
  assert.equal(root.dataset.theme, 'dark');
  type('?');
  assert.equal(element('help').hidden, false);
  assert.equal(element('journal').hidden, true);
});
