import test from 'node:test';
import assert from 'node:assert/strict';
import { fitDisplay } from '../src/display.ts';

test('display fits 12 digits, sign and decimal across panel widths', () => {
  for (const height of [44, 48, 65, 89]) {
    for (let width = 164; width <= 380; width++) {
      for (const value of ['0', '12.', '123456', '-0.00000000001', '-999999999999', '123456789.012']) {
        const { size, padding } = fitDisplay(value, width, height);
        const cells = value.replace('.', '').length + padding;
        const dot = value.includes('.') ? 1 : 0;
        const extent = cells * .55 + dot * .12 + (cells + dot - 1) * .09 + Math.tan(4 * Math.PI / 180);
        assert.ok(extent * size + 2 <= width && size <= height && size >= 18);
        assert.ok(padding >= 0 && Number.isInteger(padding));
      }
    }
  }
});

test('a small panel drops inactive digits before shrinking an active digit', () => {
  assert.deepEqual(fitDisplay('5', 180, 64), { size: 64, padding: 3 });
  assert.equal(fitDisplay('-123456789.012', 180, 64).padding, 0);
});
