import test from 'node:test';
import assert from 'node:assert/strict';
import { KeySounds } from '../src/sound.ts';

class Param {
  events: [number, number][] = [];
  setValueAtTime(value: number, at: number) { this.events.push([value, at]); }
  linearRampToValueAtTime = this.setValueAtTime;
  exponentialRampToValueAtTime = this.setValueAtTime;
}

class NodeStub {
  connected = false;
  connect() { this.connected = true; }
  disconnect() { this.connected = false; }
}

class Voice extends NodeStub {
  frequency = new Param();
  startAt = -1;
  stopAt = -1;
  onended = () => {};
  start(at: number) { this.startAt = at; }
  stop(at = 0) { this.stopAt = at; }
}

class Context {
  static instances: Context[] = [];
  state = 'running';
  currentTime = 5;
  destination = {};
  voices: Voice[] = [];
  gains: (NodeStub & { gain: Param })[] = [];
  constructor() { Context.instances.push(this); }
  createOscillator() {
    const voice = new Voice();
    this.voices.push(voice);
    return voice;
  }
  createGain() {
    const gain = Object.assign(new NodeStub(), { gain: new Param() });
    this.gains.push(gain);
    return gain;
  }
}

function install(mock: typeof Context) {
  Context.instances = [];
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: mock });
}
test.afterEach(() => { Reflect.deleteProperty(globalThis, 'AudioContext'); });

test('five distinct sound cues reuse a context with bounded gain and finite envelopes', async () => {
  install(Context);
  const sound = new KeySounds();
  assert.equal(Context.instances.length, 0);
  for (const key of ['5', '+', 'Escape', '=', 'error']) assert.ok(await sound.play(key, key === 'error'));
  assert.equal(Context.instances.length, 1);
  const ctx = Context.instances[0]!;
  assert.equal(ctx.voices.length, 7);
  assert.equal(new Set(ctx.voices.slice(0, 3).map(v => v.frequency.events[0]![0])).size, 3);
  assert.ok(ctx.voices[4]!.startAt > ctx.voices[3]!.startAt);
  for (const [index, voice] of ctx.voices.entries()) {
    const node = ctx.gains[index]!;
    assert.ok(voice.connected && node.connected);
    assert.ok(voice.stopAt > voice.startAt && voice.stopAt < ctx.currentTime + .25);
    const events = node.gain.events;
    assert.equal(events[0]![0], 0);
    assert.ok(events[1]![0] <= .08 && events[1]![0] > 0);
    assert.ok(events[2]![0] < .001 && events[2]![1] < voice.stopAt);
    voice.onended();
    assert.ok(!voice.connected && !node.connected);
  }
});

test('rapid presses cap polyphony and muting stops scheduled voices', async () => {
  install(Context);
  const sound = new KeySounds();
  for (let i = 0; i < 50; i++) await sound.play('=');
  const voices = Context.instances[0]!.voices;
  assert.equal(voices.length, 8);
  sound.mute();
  assert.ok(voices.every(v => v.stopAt === 0));
  await sound.play('5');
  assert.equal(voices.length, 9);
});

test('muting while the audio device resumes prevents delayed sounds', async () => {
  let resume!: () => void;
  class Suspended extends Context {
    state = 'suspended';
    resume() { return new Promise<void>(resolve => { resume = () => { this.state = 'running'; resolve(); }; }); }
  }
  install(Suspended);
  const sound = new KeySounds();
  const pending = sound.play('1');
  sound.mute();
  resume();
  assert.ok(await pending);
  assert.equal(Context.instances[0]!.voices.length, 0);
});

test('an unsupported browser returns a recoverable failure', async () => {
  assert.equal(await new KeySounds().play('1'), false);
});
