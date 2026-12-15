import test from 'node:test';
import assert from 'node:assert/strict';
import { format, initial, label, press, recall, type State } from '../src/calculator.ts';

function run(keys: string, state: State = initial()): State {
  return [...keys].reduce((s, k) => press(s, ({ '~': 'F9', '<': 'Backspace', '!': 'Escape' } as Record<string, string>)[k] ?? k), state);
}

const scenarios = [
  ['addition', '23+19=', '42'],
  ['subtraction below zero', '3-7=', '-4'],
  ['signed multiplication', '6*~7=', '-42'],
  ['division', '17/4=', '4.25'],
  ['negative divisor', '8/2~=', '-4'],
  ['fractional operands', '.1+.2=', '0.3'],
  ['exact chained division', '1/3*3=', '1'],
  ['repeating decimal', '2/3=', '0.66666666667'],
  ['left to right', '2+3*4=', '20'],
  ['replace operator', '9+-2=', '7'],
  ['repeat equals', '2+3===', '11'],
  ['implicit second operand', '7*=', '49'],
  ['new digit after result', '1+1=5', '5'],
  ['ignore repeated decimal', '000.3.4', '0.34'],
  ['backspace', '19<3=', '13'],
  ['backspace cancels operator', '8+<*3=', '24'],
  ['erase sign with last digit', '~5<', '0'],
  ['change sign after equals', '2+4=~', '-6'],
  ['negative zero normalizes', '0~=', '0'],
  ['percentage', '25%', '0.25'],
  ['relative discount', '120-15%=', '102'],
  ['relative increase', '200+10%=', '220'],
  ['multiply by percentage', '80*25%=', '20'],
  ['divide by percentage', '80/25%=', '320'],
  ['replace a percent operand', '200+25%3=', '203'],
  ['limit entry', '1234567890123', '123456789012'],
  ['maximum integer', '999999999998+1=', '999999999999'],
  ['carry across decimal point', '9.99999999999+.00000000001=', '10'],
  ['restart after failure', '8/0=4+1=', '5'],
  ['clear pending expression', '23+5!3=', '3'],
  ['ignored characters', '1abc+2=', '3']
] as const;

for (const [name, keys, expected] of scenarios) {
  test(name, () => {
    const state = run(keys);
    assert.equal(state.error, undefined);
    assert.equal(format(state.value).text, expected);
  });
}

for (const [keys, error] of [
  ['0/0=', 'Cannot divide by zero'],
  ['1/~0=', 'Cannot divide by zero'],
  ['3/0+', 'Cannot divide by zero'],
  ['999999999999+1=', 'Number too large'],
  ['.00000000001/3=', 'Number too small']
] as const) {
  test(keys + ' reports ' + error, () => {
    const state = run(keys);
    assert.equal(state.error, error);
    assert.deepEqual(state.history, []);
    assert.deepEqual(run('!', state), initial());
  });
}

test('rounded display leaves original fraction available for recall', () => {
  const a = run('1/3=');
  assert.equal(label(a.value), '≈0.33333333333');
  const b = run('!5+9=', a);
  const c = recall(b, b.history[1]!.value);
  assert.equal(label(run('*3=', c).value), '1');
  assert.equal(a.history.length, 1);
});

test('history is bounded, newest first, and survives AC and errors', () => {
  const s = run('0+1' + '='.repeat(35) + '!1/0=');
  assert.equal(s.history.length, 30);
  assert.equal(s.history[0]?.expression, '34 + 1');
  assert.equal(s.history.at(-1)?.expression, '5 + 1');
});

test('halfway cases round away from zero, with an approximation indicator', () => {
  assert.equal(label(run('~.00000000001/2=').value), '≈−0.00000000001');
});

test('typing preserves editing details', () => {
  assert.equal(run('~.000').entry, '-0.000');
  assert.equal(run('0.0<').entry, '0.');
});

test('integer arithmetic agrees with independent small-integer results', () => {
  for (let i = 0; i < 25; i++) {
    for (let j = 1; j <= 25; j++) {
      for (const [op, expected] of [['+', i + j], ['-', i - j], ['*', i * j], ['/', i / j]] as const) {
        const s = run(i + op + j + '=');
        assert.equal(s.error, undefined);
        assert.equal(Number(s.value.n) / Number(s.value.d), expected);
      }
    }
  }
});
