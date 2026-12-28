import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimatePremium, MINIMUM_PREMIUM } from './premium.ts';

test('applies the rate for the cover type', () => {
  assert.equal(estimatePremium('property', 1_000_000), 1800);
  assert.equal(estimatePremium('cyber', 1_000_000), 6500);
});

test('never goes below the minimum premium', () => {
  assert.equal(estimatePremium('property', 1000), MINIMUM_PREMIUM);
});

test('returns 0 until a sum insured is entered', () => {
  assert.equal(estimatePremium('motor', Number.NaN), 0);
  assert.equal(estimatePremium('motor', 0), 0);
});
