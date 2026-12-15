/** Reduced fractions preserve precision across chained operations. */
export type Value = Readonly<{ n: bigint; d: bigint }>;
export type Operator = '+' | '-' | '*' | '/';
type Operation = { op: Operator; right: Value };
export type RecordItem = { expression: string; value: Value };
export type State = Readonly<{
  value: Value;
  entry?: string;
  percentApplied?: boolean;
  pending?: { left: Value; op: Operator };
  repeat?: Operation;
  expression?: string;
  error?: string;
  history: readonly RecordItem[];
}>;

const digits = 12;
const zero: Value = { n: 0n, d: 1n };
const magnitude = (n: bigint) => n < 0n ? -n : n;
export const symbols = { '+': '+', '-': '−', '*': '×', '/': '÷' };

function reduce(n: bigint, d: bigint): Value {
  if (!d) throw new RangeError('Cannot divide by zero');
  let a = magnitude(n);
  let b = magnitude(d);
  while (b) [a, b] = [b, a % b];
  const divisor = d < 0n ? -a : a;
  return { n: n / divisor, d: d / divisor };
}

function parseEntry(text: string): Value {
  const [whole, fraction = ''] = text.split('.');
  return reduce(BigInt(whole + fraction), 10n ** BigInt(fraction.length));
}

function calculate(a: Value, op: Operator, b: Value): Value {
  switch (op) {
    case '+': return reduce(a.n * b.d + b.n * a.d, a.d * b.d);
    case '-': return reduce(a.n * b.d - b.n * a.d, a.d * b.d);
    case '*': return reduce(a.n * b.n, a.d * b.d);
    case '/': return reduce(a.n * b.d, a.d * b.n);
  }
}

/** Count the leading zero as a digit and round ties away from zero. */
export function format({ n, d }: Value) {
  const abs = magnitude(n);
  const places = digits - String(abs / d).length;
  if (places < 0) throw new RangeError('Number too large');
  const scale = 10n ** BigInt(places);
  const scaled = abs * scale;
  const rounded = (scaled + d / 2n) / d;
  if (rounded === 0n && n) throw new RangeError('Number too small');
  const whole = String(rounded / scale);
  if (whole.length > digits) throw new RangeError('Number too large');
  const tail = String(rounded % scale).padStart(places, '0').replace(/0+$/, '');
  const text = (n < 0n ? '-' : '') + whole + (tail ? '.' + tail : '');
  return { text, approximate: scaled % d !== 0n };
}

export function label(v: Value): string {
  const { text, approximate } = format(v);
  return (approximate ? '≈' : '') + text.replace('-', '−');
}

export function initial(history: State['history'] = []): State {
  return { value: zero, history };
}

export function recall(state: State, value: Value): State {
  return { value, history: state.history };
}

function finish(state: State, left: Value, { op, right }: Operation): State {
  const value = calculate(left, op, right);
  const expression = label(left) + ' ' + symbols[op] + ' ' + label(right);
  const history = [{ expression, value }, ...state.history].slice(0, 30);
  return { value, expression, history, repeat: { op, right } };
}

function edit(state: State, entry: string): State {
  if (entry.replace(/\D/g, '').length > digits) return state;
  return { entry, value: parseEntry(entry), pending: state.pending, history: state.history };
}

function transition(s: State, key: string): State {
  if (key === 'Escape') return initial(s.history);
  if (s.error) {
    if (!/^[0-9.]$/.test(key) && key !== 'Backspace') return s;
    s = initial(s.history);
  }
  const waiting = s.pending && s.entry === undefined && !s.percentApplied;
  if (/^[0-9]$/.test(key)) return edit(s, (s.entry ?? '').replace(/^(-?)0$/, '$1') + key);
  if (key === '.') {
    if (s.entry?.includes('.')) return s;
    return edit(s, (s.entry ?? '0') + '.');
  }
  if (key === 'Backspace') {
    if (waiting) return recall(s, s.value);
    if (s.percentApplied && s.pending) return edit(s, '0');
    if (!s.entry) return initial(s.history);
    const trimmed = s.entry.slice(0, -1);
    return edit(s, trimmed === '-' || !trimmed ? '0' : trimmed);
  }
  if (key === 'F9') {
    if (waiting) return edit(s, '-0');
    if (s.entry) return edit(s, s.entry.startsWith('-') ? s.entry.slice(1) : '-' + s.entry);
    if (!s.value.n) return edit(s, '-0');
    return { ...recall(s, { n: -s.value.n, d: s.value.d }), pending: s.pending, percentApplied: s.percentApplied };
  }
  if (key === '%') {
    if (waiting) return s;
    const base = s.pending && ['+', '-'].includes(s.pending.op) ? s.pending.left : { n: 1n, d: 1n };
    const value = reduce(base.n * s.value.n, base.d * s.value.d * 100n);
    return { value, history: s.history, pending: s.pending, percentApplied: true };
  }
  if (key === '=') {
    if (s.pending) return finish(s, s.pending.left, { op: s.pending.op, right: s.value });
    if (s.repeat) return finish(s, s.value, s.repeat);
    return recall(s, s.value);
  }
  if (Object.hasOwn(symbols, key)) {
    const result = s.pending && !waiting ? transition(s, '=') : s;
    return { ...recall(result, result.value), pending: { left: result.value, op: key as Operator } };
  }
  return s;
}

/** A failed operation leaves the last successful history intact. */
export function press(state: State, key: string): State {
  try {
    const next = transition(state, key);
    format(next.value);
    return next;
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return { ...initial(state.history), error: error.message };
  }
}
