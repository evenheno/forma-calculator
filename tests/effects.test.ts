import test from 'node:test';
import assert from 'node:assert/strict';
import { cueFor, LcdEffects } from '../src/effects.ts';

test('calculator actions map to distinct LCD passes, with errors taking priority', () => {
  assert.deepEqual(['0','.','+','=', 'Escape'].map(k => cueFor(k, false)),
    ['digit','digit','operator','result','clear']);
  assert.equal(cueFor('=', true), 'error');
});

// Isolated in this test file's Node process. No actual display or GL driver required.
function rig(mode: 'ok' | 'unavailable' | 'link failure' = 'ok') {
  let id = 0, contexts = 0, draws = 0;
  const queue = new Map<number, FrameRequestCallback>();
  const events = new Map<string, Function>();
  const uniforms = new Map<string, number>();
  let resize!: Function;
  Object.assign(globalThis, {
    window: { devicePixelRatio: 3 },
    ResizeObserver: class {
      constructor(callback: Function) { resize = callback; }
      observe() {}
    },
    requestAnimationFrame(callback: FrameRequestCallback) { queue.set(++id, callback); return id; },
    cancelAnimationFrame(key: number) { queue.delete(key); }
  });
  function tick(time: number) {
    assert.equal(queue.size, 1);
    const [key, frame] = queue.entries().next().value!;
    queue.delete(key);
    frame(time);
  }
  const gl = {
    createProgram: () => ({}), createBuffer: () => ({}), createShader: () => ({}),
    shaderSource() {}, compileShader() {}, attachShader() {}, deleteShader() {},
    bindAttribLocation() {}, linkProgram() {}, getProgramParameter: () => mode !== 'link failure',
    deleteProgram() {}, deleteBuffer() {}, useProgram() {}, bindBuffer() {}, bufferData() {},
    enableVertexAttribArray() {}, vertexAttribPointer() {}, viewport() {}, uniform2f() {},
    getUniformLocation: (_: unknown, name: string) => name,
    uniform1f: (name: string, value: number) => uniforms.set(name, value),
    drawArrays() { draws++; }
  };
  const canvas = {
    clientWidth: 320, clientHeight: 140, width: 0, height: 0, style: { visibility: '' },
    addEventListener: (name: string, listener: Function) => events.set(name, listener),
    getContext() { contexts++; return mode === 'unavailable' ? null : gl; }
  };
  const lcd = new LcdEffects(canvas as unknown as HTMLCanvasElement);
  return { lcd, canvas, events, tick, queue, uniforms, resize,
    get contexts() { return contexts; }, get draws() { return draws; } };
}

test('rapid taps replace a single scheduled frame and the last cue settles to idle', () => {
  const r = rig();
  r.lcd.configure(false, false);
  r.lcd.play('digit');
  assert.equal(r.queue.size, 0);
  r.lcd.configure(true, true);
  r.tick(10);
  for (let i = 0; i < 100; i++) r.lcd.play('digit');
  r.lcd.play('result');
  r.tick(20);
  assert.equal(r.uniforms.get('night'), 1);
  assert.equal(r.uniforms.get('style'), 2);
  r.tick(435);
  assert.equal(r.uniforms.get('progress'), .5);
  r.tick(900);
  assert.equal(r.uniforms.get('progress'), 1);
  assert.equal(r.queue.size, 0);
  assert.equal(r.contexts, 1);
  assert.equal(r.draws, 4);
  assert.equal(r.canvas.width, 640);
  r.canvas.clientWidth = 200;
  r.resize();
  r.tick(1000);
  assert.equal(r.canvas.width, 400);
  assert.equal(r.queue.size, 0);
  r.lcd.play('error');
  r.lcd.configure(false, true);
  assert.equal(r.queue.size, 0);
  assert.equal(r.canvas.style.visibility, 'hidden');
});

for (const mode of ['unavailable', 'link failure'] as const) {
  test('WebGL ' + mode + ' hides the overlay without retrying every key', () => {
    const r = rig(mode);
    r.lcd.configure(true, false);
    r.tick(0);
    r.lcd.play('result');
    r.resize();
    assert.equal(r.contexts, 1);
    assert.equal(r.draws, 0);
    assert.equal(r.canvas.style.visibility, 'hidden');
    assert.equal(r.queue.size, 0);
  });
}

test('a restored context recreates the pass and shows the overlay again', () => {
  const r = rig();
  r.lcd.configure(true, false);
  r.tick(0);
  let prevented = false;
  r.events.get('webglcontextlost')!({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(r.canvas.style.visibility, 'hidden');
  assert.equal(r.queue.size, 0);
  r.events.get('webglcontextrestored')!();
  r.tick(100);
  assert.equal(r.contexts, 2);
  assert.equal(r.canvas.style.visibility, 'visible');
  assert.equal(r.draws, 2);
});
