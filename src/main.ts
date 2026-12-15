import { initial, press, recall, format, label, symbols } from './calculator.ts';
import { KeySounds } from './sound.ts';
import { fitDisplay } from './display.ts';
import { LcdEffects, cueFor } from './effects.ts';

const byId = (id: string) => document.getElementById(id)!;
const root = document.documentElement;
const dialog = document.querySelector('dialog')!;
const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-key]'));
let state = initial();
let timer: number | undefined;

function notify(message: string) {
  window.clearTimeout(timer);
  byId('notice').textContent = message;
  timer = window.setTimeout(() => {
    byId('notice').textContent = '';
    byId('copy').classList.remove('done');
  }, 1800);
}

const lcd = new LcdEffects(byId('lcd-fx') as HTMLCanvasElement);
const quiet = window.matchMedia?.('(prefers-reduced-motion: reduce), (forced-colors: active)');
let enabled = true;
let moving = false;
try { enabled = localStorage.getItem('forma.fx') !== 'off'; } catch { /* session only */ }

const motions = new Map<HTMLElement, Animation>();
function animate(target: HTMLElement, frames: Keyframe[], duration: number) {
  if (!moving || !target.animate) return;
  motions.get(target)?.cancel();
  const motion = target.animate(frames, { duration, easing: 'cubic-bezier(.2,.7,.32,1)' });
  motions.set(target, motion);
  motion.onfinish = () => { if (motions.get(target) === motion) motions.delete(target); };
}

function syncEffects() {
  moving = enabled && !quiet?.matches;
  root.dataset.fx = moving ? 'on' : 'off';
  const button = byId('fx');
  button.setAttribute('aria-pressed', String(moving));
  button.setAttribute('aria-disabled', String(!!quiet?.matches));
  button.title = quiet?.matches ? 'Effects paused by system preferences' :
    (moving ? 'Disable' : 'Enable') + ' visual effects (F)';
  if (!moving) {
    for (const motion of motions.values()) motion.cancel();
    motions.clear();
  }
  lcd.configure(moving && !document.hidden, root.dataset.theme === 'dark');
}

function toggleEffects() {
  if (quiet?.matches) {
    notify('Motion limited');
    return;
  }
  enabled = !enabled;
  try { localStorage.setItem('forma.fx', enabled ? 'on' : 'off'); } catch { /* session only */ }
  syncEffects();
}

byId('fx').onclick = toggleEffects;
quiet?.addEventListener?.('change', syncEffects);
document.addEventListener('visibilitychange', () => {
  lcd.configure(moving && !document.hidden, root.dataset.theme === 'dark');
});

function flourish(key: string) {
  if (!moving) return;
  const cue = cueFor(key, !!state.error);
  lcd.play(cue);
  const digits = byId('digits');
  const glass = byId('glass');
  for (const target of [digits, glass]) {
    motions.get(target)?.cancel();
    motions.delete(target);
  }
  animate(byId('pilot'), [
    { transform: 'scale(1.45)', boxShadow: '0 0 12px 3px #ff823f' },
    { transform: 'scale(1)' }
  ], 320);
  if (cue === 'result' || cue === 'error' || cue === 'clear') {
    const color = cue === 'error' ? '#ff572a' : root.dataset.theme === 'dark' ? '#59ffda' : '#eba62c';
    animate(glass, [
      { outlineColor: color + '00', outlineOffset: '0px' },
      { outlineColor: color + 'cc', outlineOffset: '1px', offset: .18 },
      { outlineColor: color + '00', outlineOffset: '6px' }
    ], 610);
  }
  if (cue === 'error') {
    animate(digits, [0, -4, 3, -2, 0].map(x => ({ transform: 'translateX(' + x + 'px)' })), 330);
  } else if (cue === 'result') {
    animate(digits, [
      { transform: 'scale(.93) translateY(3px)', opacity: .75 },
      { transform: 'scale(1.018)', opacity: 1, offset: .46 },
      { transform: 'scale(1)' }
    ], 380);
  } else if (cue === 'clear') {
    animate(digits, [{ opacity: .4, transform: 'translateY(-3px)' }, { opacity: 1, transform: 'none' }], 225);
  }
}

// Each glyph lights some of the seven segments, clockwise from the top.
const masks: Record<string, string> = {
  '0':'abcdef', '1':'bc', '2':'abdeg', '3':'abcdg', '4':'bcfg',
  '5':'acdfg', '6':'acdefg', '7':'abc', '8':'abcdefg', '9':'abcdfg', '-':'g'
};

let previous = '';
function draw(text: string, resize = false) {
  const display = byId('digits');
  const { size, padding } = fitDisplay(text, display.clientWidth, display.clientHeight || 64);
  display.style.fontSize = size + 'px';
  const row = document.createDocumentFragment();
  const next = ' '.repeat(padding) + text;
  const last = previous.padStart(next.length).slice(-next.length);
  previous = next;
  for (const [i, char] of Array.from(next).entries()) {
    const glyph = document.createElement('span');
    glyph.className = char === '.' ? 'point' : 'glyph';
    if (char !== '.') {
      for (const segment of 'abcdefg') {
        const piece = document.createElement('i');
        piece.className = segment + (masks[char]?.includes(segment) ? ' lit' : '');
        if (moving && !resize && masks[char]?.includes(segment) && !masks[last[i]!]?.includes(segment)) {
          piece.className += ' light-up';
        }
        glyph.append(piece);
      }
    }
    row.append(glyph);
  }
  display.replaceChildren(row);
}

function render() {
  const { text, approximate } = format(state.value);
  const value = state.entry ?? text;
  const pending = state.pending;
  const expression = pending ? label(pending.left) + ' ' + symbols[pending.op]
    : state.expression ? state.expression + ' =' : '';
  byId('mode').textContent = state.error ? 'ERROR' : pending ? 'INPUT'
    : state.expression ? 'RESULT' : state.entry ? 'INPUT' : 'READY';
  byId('mode').classList.toggle('warning', !!state.error);
  byId('expression').textContent = state.error ? 'AC or type a number' : expression + (approximate ? ' ≈' : '');
  byId('spoken').textContent = state.error ?? (expression + (approximate ? ' approximately ' : ' ') + value);
  byId('digits').classList.toggle('error', !!state.error);
  if (state.error) {
    previous = '';
    byId('digits').textContent = state.error;
  }
  else draw(value);
  byId('copy').toggleAttribute('disabled', !!state.error);
  byId('history').classList.toggle('filled', state.history.length > 0);
  for (const button of buttons) {
    button.classList.toggle('selected', !!pending && pending.op === button.dataset.key);
  }
}

const sounds = new KeySounds();
let audible = false;

function setSound(enabled: boolean) {
  audible = enabled;
  if (!enabled) sounds.mute();
  const button = byId('sound');
  button.setAttribute('aria-pressed', String(enabled));
  button.title = (enabled ? 'Mute' : 'Enable') + ' key sounds (M)';
}

function saveSound(enabled: boolean) {
  setSound(enabled);
  try { localStorage.setItem('forma.sound', enabled ? 'on' : 'off'); } catch { /* session only */ }
}

function feedback(key: string, failed = false) {
  if (!audible) return;
  void sounds.play(key, failed).then(ok => {
    if (!ok && audible) {
      saveSound(false);
      notify('Sound unavailable');
    }
  });
}

function toggleSound() {
  saveSound(!audible);
  if (audible) feedback('=');
}

try { setSound(localStorage.getItem('forma.sound') === 'on'); } catch { setSound(false); }
byId('sound').onclick = toggleSound;

function input(key: string) {
  const before = state;
  state = press(state, key);
  if (before !== state) feedback(key, !!state.error);
  byId('copy').classList.remove('done');
  notify(before === state && /^[0-9.]$/.test(key) && !(key === '.' && state.entry?.includes('.')) ? '12 digit limit' : '');
  render();
  if (before !== state) flourish(key);
}

function showHistory() {
  const items = byId('items');
  items.replaceChildren();
  byId('empty').hidden = state.history.length > 0;
  byId('clear-history').hidden = !state.history.length;
  for (const item of state.history) {
    const row = document.createElement('button');
    const expression = document.createElement('span');
    const result = document.createElement('strong');
    expression.textContent = item.expression;
    result.textContent = label(item.value);
    row.title = 'Use result';
    row.append(expression, result);
    row.onclick = () => {
      state = recall(state, item.value);
      dialog.close();
      render();
      flourish('=');
    };
    items.append(row);
  }
  items.scrollTop = 0;
}

function openPanel(history: boolean) {
  byId('heading').textContent = history ? 'History' : 'Keyboard shortcuts';
  byId('journal').hidden = !history;
  byId('help').hidden = history;
  if (history) showHistory();
  dialog.showModal();
}

byId('history').onclick = () => openPanel(true);
byId('shortcuts').onclick = () => openPanel(false);
byId('close').onclick = () => dialog.close();
dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
byId('clear-history').onclick = () => {
  state = { ...state, history: [] };
  showHistory();
  render();
  byId('close').focus();
};

function theme(dark: boolean) {
  root.dataset.theme = dark ? 'dark' : 'light';
  const button = byId('theme');
  button.title = 'Switch to ' + (dark ? 'light' : 'dark') + ' mode';
  button.setAttribute('aria-label', button.title);
}

byId('theme').onclick = () => {
  theme(root.dataset.theme !== 'dark');
  syncEffects();
  animate(byId('theme'), [{ transform: 'rotate(-55deg) scale(.7)' }, { transform: 'none' }], 360);
  try { localStorage.setItem('forma.theme', root.dataset.theme!); } catch { /* storage can be disabled */ }
};
try { theme(localStorage.getItem('forma.theme') === 'dark'); } catch { theme(false); }

byId('copy').onclick = async () => {
  const current = state;
  const value = state.entry ?? format(state.value).text;
  try {
    await navigator.clipboard.writeText(value);
    if (current !== state) return;
    byId('copy').classList.add('done');
    notify('Copied');
  } catch {
    window.prompt('Copy this displayed value', value);
  }
};

const releaseTimers = new WeakMap<HTMLButtonElement, number>();
function activate(button: HTMLButtonElement, keyboard: boolean) {
  const key = button.dataset.key!;
  input(key);
  if (keyboard) {
    button.classList.add('pressed');
    window.clearTimeout(releaseTimers.get(button));
    releaseTimers.set(button, window.setTimeout(() => button.classList.remove('pressed'), 90));
  }
  if (moving) {
    const spark = button.querySelector<HTMLElement>('.spark');
    if (spark && keyboard) spark.style.left = spark.style.top = '50%';
    if (spark) animate(spark, [
      { transform: 'translate(-50%,-50%) scale(.05)', opacity: .74 },
      { transform: 'translate(-50%,-50%) scale(1)', opacity: 0 }
    ], key === '=' ? 530 : 345);
  }
}

for (const button of buttons) {
  const spark = document.createElement('span');
  spark.className = 'spark';
  spark.setAttribute('aria-hidden', 'true');
  button.append(spark);
  button.onpointerdown = event => {
    if (!moving) return;
    const bounds = button.getBoundingClientRect();
    spark.style.left = event.clientX - bounds.left + 'px';
    spark.style.top = event.clientY - bounds.top + 'px';
  };
  button.onclick = event => activate(button, event?.detail === 0 && event.isTrusted);
}

let tabNavigation = false;
document.addEventListener('pointerdown', () => { tabNavigation = false; });
document.addEventListener('keydown', event => {
  if (dialog.open || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
  // Tab navigation keeps native button activation. A pointer click or
  // number shortcut must not turn the next Enter into another digit.
  if (event.key === 'Enter' && tabNavigation && event.target instanceof HTMLButtonElement) return;
  if (event.key === 'Tab') tabNavigation = true;
  const key = event.key.toLowerCase();
  if (key === 'f') {
    event.preventDefault();
    if (!event.repeat) toggleEffects();
    return;
  }
  if (key === 'm') {
    event.preventDefault();
    if (!event.repeat) toggleSound();
    return;
  }
  if (key === 'h' || key === '?') {
    event.preventDefault();
    openPanel(key === 'h');
    return;
  }
  const aliases: Record<string, string> = { Enter: '=', ',': '.', x: '*', X: '*', Delete: 'Escape' };
  const action = aliases[event.key] ?? event.key;
  const button = buttons.find(b => b.dataset.key === action);
  if (!button) return;
  event.preventDefault();
  tabNavigation = false;
  activate(button, true);
});

// Size changes should not re-announce a calculation to assistive technology.
new ResizeObserver(() => {
  if (!state.error) draw(state.entry ?? format(state.value).text, true);
}).observe(byId('digits'));
syncEffects();
render();
