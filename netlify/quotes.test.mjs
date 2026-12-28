import assert from 'node:assert/strict';
import { test } from 'node:test';
import quotes, { config } from './functions/quotes.mjs';

const call = (method) => quotes(new Request(`https://example.com${config.path}`, { method }));

test('answers a quote request like nginx does', async () => {
  const response = call('POST');
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { reference: 'Q-DEMO', status: 'received' });
  assert.equal(call('GET').status, 405);
});
