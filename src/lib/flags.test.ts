import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_FLAGS, parseFlags } from './flags.ts';

test('reads whether quotes can be submitted', () => {
  assert.deepEqual(parseFlags({ quoteSubmission: false }), { quoteSubmission: false });
  assert.deepEqual(parseFlags({ quoteSubmission: true }), { quoteSubmission: true });
});

test('falls back to the default when the answer is not usable', () => {
  for (const value of [null, {}, { quoteSubmission: 'no' }, '<!doctype html>'])
    assert.deepEqual(parseFlags(value), DEFAULT_FLAGS);
});
