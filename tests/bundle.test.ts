import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { fragment, vertex } from '../src/effects.ts';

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
  className = '';
  classList = { add() {}, remove() {}, toggle() {} };
  onclick!: () => void;
  addEventListener() {}
  querySelector(selector: string) { return this.children.find(child => '.' + child.className === selector); }
  append(child: ElementStub) { this.children.push(child); }
  replaceChildren(row?: ElementStub) { this.children = row?.children ?? []; }
  showModal() { this.open = true; }
  close() { this.open = false; }
  toggleAttribute() {}
  attributes: Record<string, string> = {};
  setAttribute(k: string, v: string) { this.attributes[k] = v; }
  focus() {}
}

function mounted(environment: Record<string, unknown> = {}) {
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
    createDocumentFragment: () => new ElementStub(),
    addEventListener: (event: string, listener: Function) => { events[event] = listener; }
  };
  runInNewContext(script, {
    document, HTMLButtonElement: ElementStub, setTimeout() {},
    window: { setTimeout() {}, clearTimeout() {} },
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    ResizeObserver: class { observe() {} },
    ...environment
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
  const row = element('digits').children;
  assert.equal(row.at(-2)?.className, 'point');
  assert.equal(row.at(-1)?.children.filter(piece => piece.className.split(' ').includes('lit')).length, 5);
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

test('sound is opt-in and unavailable Web Audio leaves the keypad working', async () => {
  const { element, tap, type } = mounted();
  const sound = element('sound');
  assert.equal(sound.attributes['aria-pressed'], 'false');
  type('m');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sound.attributes['aria-pressed'], 'false');
  assert.equal(element('notice').textContent, 'Sound unavailable');
  ['7', '*', '8', '='].forEach(tap);
  assert.equal(element('spoken').textContent, '7 × 8 = 56');
});

test('restored audio preference creates no context until a keypad action', async () => {
  const saves = new Map([['forma.sound', 'on']]);
  let instances = 0;
  class AudioContext {
    state = 'suspended';
    constructor() { instances++; }
    resume() { return Promise.reject(Error('blocked')); }
  }
  const localStorage = {
    getItem: (key: string) => saves.get(key),
    setItem: (key: string, value: string) => saves.set(key, value)
  };
  const { element, tap } = mounted({ AudioContext, localStorage });
  assert.equal(instances, 0);
  assert.equal(element('sound').attributes['aria-pressed'], 'true');
  tap('5');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(instances, 1);
  assert.equal(saves.get('forma.sound'), 'off');
  assert.equal(element('spoken').textContent.trim(), '5');
});

test('M toggles the sound preference and does not bubble through dialogs', () => {
  const saves = new Map();
  const localStorage = {
    getItem: (key: string) => saves.get(key),
    setItem: (key: string, value: string) => saves.set(key, value)
  };
  const { type, element } = mounted({ localStorage });
  type('m');
  assert.equal(saves.get('forma.sound'), 'on');
  type('?');
  type('m');
  assert.equal(saves.get('forma.sound'), 'on');
  element('close').onclick();
  element('sound').onclick();
  assert.equal(saves.get('forma.sound'), 'off');
});

test('FX shortcut and button share a saved preference, independent of sound', () => {
  const saves = new Map([['forma.fx', 'off']]);
  const localStorage = {
    getItem: (key: string) => saves.get(key),
    setItem: (key: string, value: string) => saves.set(key, value)
  };
  const { root, type, element } = mounted({ localStorage });
  assert.equal(root.dataset.fx, 'off');
  type('F');
  assert.equal(element('fx').attributes['aria-pressed'], 'true');
  assert.equal(saves.get('forma.fx'), 'on');
  element('fx').onclick();
  assert.equal(saves.get('forma.fx'), 'off');
  assert.equal(saves.has('forma.sound'), false);
});

test('system motion limits override FX and react to changes during a calculation', () => {
  let sync!: Function;
  let frames = 0;
  const media = { matches: true, addEventListener(_: string, callback: Function) { sync = callback; } };
  const { root, type, element } = mounted({
    window: { matchMedia: () => media, setTimeout() {}, clearTimeout() {} },
    requestAnimationFrame: () => ++frames
  });
  type('f');
  ['6','*'].forEach(type);
  assert.equal(root.dataset.fx, 'off');
  assert.equal(frames, 0);
  media.matches = false;
  sync();
  assert.equal(root.dataset.fx, 'on');
  type('7');
  media.matches = true;
  sync();
  type('=');
  assert.equal(element('spoken').textContent, '6 × 7 = 42');
  assert.equal(root.dataset.fx, 'off');
});

test('the minified app ships both shaders intact and survives shader rejection', () => {
  let render!: FrameRequestCallback;
  const { element, type } = mounted({
    window: { devicePixelRatio: 1, setTimeout() {}, clearTimeout() {} },
    requestAnimationFrame(callback: FrameRequestCallback) { render = callback; return 1; }
  });
  const sources: string[] = [];
  const canvas = Object.assign(element('lcd-fx'), {
    clientHeight: 120,
    getContext: () => ({
      createProgram: () => ({}), createBuffer: () => ({}), createShader: () => ({}),
      shaderSource(_: unknown, source: string) { sources.push(source); },
      compileShader() {}, attachShader() {}, deleteShader() {}, bindAttribLocation() {},
      linkProgram() {}, getProgramParameter: () => false, deleteProgram() {}, deleteBuffer() {}
    })
  });
  render(0);
  assert.deepEqual(sources, [vertex, fragment]);
  assert.equal((canvas.style as CSSStyleDeclaration).visibility, 'hidden');
  ['7', '*', '9', '='].forEach(type);
  assert.equal(element('spoken').textContent, '7 × 9 = 63');
});
