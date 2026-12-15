import { initial, press, recall, format, label, symbols } from './calculator.ts';
import { KeySounds } from './sound.ts';
import { fitDisplay } from './display.ts';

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

// Each glyph lights some of the seven segments, clockwise from the top.
const masks: Record<string, string> = {
  '0':'abcdef', '1':'bc', '2':'abdeg', '3':'abcdg', '4':'bcfg',
  '5':'acdfg', '6':'acdefg', '7':'abc', '8':'abcdefg', '9':'abcdfg', '-':'g'
};

function draw(text: string) {
  const display = byId('digits');
  const { size, padding } = fitDisplay(text, display.clientWidth, display.clientHeight || 64);
  display.style.fontSize = size + 'px';
  const row = document.createDocumentFragment();
  for (const char of ' '.repeat(padding) + text) {
    const glyph = document.createElement('span');
    glyph.className = char === '.' ? 'point' : 'glyph';
    if (char !== '.') {
      for (const segment of 'abcdefg') {
        const piece = document.createElement('i');
        piece.className = segment + (masks[char]?.includes(segment) ? ' lit' : '');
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
  if (state.error) byId('digits').textContent = state.error;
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

for (const button of buttons) button.onclick = () => input(button.dataset.key!);

let tabNavigation = false;
document.addEventListener('pointerdown', () => { tabNavigation = false; });
document.addEventListener('keydown', event => {
  if (dialog.open || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
  // Tab navigation keeps native button activation. A pointer click or
  // number shortcut must not turn the next Enter into another digit.
  if (event.key === 'Enter' && tabNavigation && event.target instanceof HTMLButtonElement) return;
  if (event.key === 'Tab') tabNavigation = true;
  const key = event.key.toLowerCase();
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
  input(action);
  button.classList.add('pressed');
  setTimeout(() => button.classList.remove('pressed'), 100);
});

// Size changes should not re-announce a calculation to assistive technology.
new ResizeObserver(() => {
  if (!state.error) draw(state.entry ?? format(state.value).text);
}).observe(byId('digits'));
render();
