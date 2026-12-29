import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { after, test } from 'node:test';
import {
  createGateway,
  prepare,
  PROVIDERS,
  readUsage,
  reasonOf,
  retryDelay,
  weigh,
} from './model-proxy.mjs';

const servers = [];
after(() => servers.forEach((server) => server.close()));
async function listen(server) {
  servers.push(server.listen(0, '127.0.0.1'));
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}
const refused = (body) => prepare(JSON.stringify({ model: 'm', ...body }), 'm').refuse;

test('OpenRouter is limited to free models', () => {
  assert.ok(PROVIDERS.openrouter.allows('z-ai/glm-5.3:free'));
  for (const model of ['openai/gpt-6.2-sol', 'x:free:nitro', ':freedom', ''])
    assert.ok(!PROVIDERS.openrouter.allows(model), model);
  assert.ok(PROVIDERS.openrouter.backups.every(PROVIDERS.openrouter.allows));
  assert.deepEqual(PROVIDERS.openai.backups, []);
});

test('refuses other models, and tools that run outside the sandbox', () => {
  assert.equal(refused({ tools: [{ type: 'function', name: 'shell' }] }), undefined);
  assert.ok(refused({ model: 'expensive' }));
  for (const type of ['web_search', 'mcp', 'code_interpreter', 'openrouter:web_fetch', undefined])
    assert.ok(refused({ tools: [{ type }] }), type);
  assert.ok(refused({ tools: [{ type: 'namespace', tools: [{ type: 'mcp' }] }] }));
  assert.ok(refused({ tools: [{ type: 'shell', environment: { type: 'container_auto' } }] }));
  assert.ok(refused({ plugins: [{ id: 'web' }] }));
  assert.ok(refused({ models: ['expensive'] }));
  assert.ok(prepare('nonsense', 'm').refuse);
});

test('stores nothing and caps the length of an answer', () => {
  const { body } = prepare('{"model":"m","store":true,"max_output_tokens":999999}', 'm');
  assert.deepEqual(JSON.parse(body), { model: 'm', store: false, max_output_tokens: 32000 });
});

test('names other models for when the first one is busy', () => {
  const models = (backups) => JSON.parse(prepare('{"model":"m"}', 'm', backups).body).models;
  assert.deepEqual(models(['a', 'm', 'b']), ['a', 'b']);
  assert.equal(models([]), undefined);
});

test('counts what an answer used', () => {
  const usage = {
    input_tokens: 100,
    input_tokens_details: { cached_tokens: 60 },
    output_tokens: 7,
  };
  const stream = `data: {"type":"x"}\n\ndata: ${JSON.stringify({ response: { usage } })}\n\n`;
  assert.deepEqual(readUsage(stream), { input: 100, cached: 60, output: 7 });
  assert.equal(readUsage('data: broken "usage"'), null);
  assert.equal(weigh({ input: 100, cached: 60, output: 7 }), 78);
});

test('adds the key, passes only one address, and stops at the limits', async () => {
  const seen = [];
  const usage = { input_tokens: 1000, output_tokens: 100 };
  const upstream = await listen(
    createServer((request, response) => {
      seen.push(request.headers.authorization);
      response.end(`data: ${JSON.stringify({ response: { usage } })}\n\n`);
    }),
  );
  const start = (limits) =>
    listen(
      createGateway({ key: 'k', model: 'm', upstream, budget: 1e6, maxRequests: 9, ...limits }),
    );
  const ask = async (gateway, path = '/v1/responses', method = 'POST') => {
    const body = method === 'POST' ? '{"model":"m"}' : undefined;
    const headers = { authorization: 'Bearer from-the-sandbox' };
    const response = await fetch(gateway + path, { method, body, headers });
    await response.text();
    return response.status;
  };

  const open = await start({});
  assert.equal(await ask(open), 200);
  assert.deepEqual(seen, ['Bearer k']);
  assert.equal(await ask(open, '/v1/files'), 403);
  assert.equal(await ask(open, '/v1/models', 'GET'), 403);

  const few = await start({ maxRequests: 1 });
  assert.deepEqual([await ask(few), await ask(few)], [200, 403]);
  const cheap = await start({ budget: 1400 });
  assert.deepEqual([await ask(cheap), await ask(cheap)], [200, 403]);
  assert.equal(seen.length, 3);
});

test('waits as long as the AI service asks', () => {
  const between = (value, low, high) => assert.ok(value >= low && value <= high, String(value));
  between(retryDelay({ 'retry-after': '30' }, 0), 30_000, 37_500);
  between(retryDelay({ 'x-ratelimit-reset': '61000' }, 0, 1000), 61_000, 61_250);
  between(retryDelay({}, 0), 5000, 6250);
  between(retryDelay({ 'retry-after': 'soon' }, 2), 20_000, 25_000);
  between(retryDelay({ 'retry-after': '5' }, 3), 40_000, 50_000);
  between(retryDelay({}, 9), 60_000, 75_000);
});

test('explains a refusal without repeating its message', () => {
  const metadata = { limit_source: 'openrouter_new_account', error_type: 'Key sk-123' };
  const text = JSON.stringify({ error: { message: 'Key sk-123', metadata } });
  assert.equal(
    reasonOf(text, { 'x-ratelimit-reset': '0' }),
    'limit_source=openrouter_new_account, limit resets at 1970-01-01T00:00:00.000Z',
  );
  assert.equal(reasonOf('oops'), 'no reason given');
});

test('asks again when the AI service is busy, but not without end', async () => {
  let count = 0;
  let headers = { 'retry-after': '0.01' };
  let busy = 1;
  const upstream = await listen(
    createServer((request, response) => {
      request.resume();
      if (count++ < busy) return response.writeHead(429, headers).end('{}');
      response.end('fine');
    }),
  );
  const ask = async (limits) => {
    count = 0;
    const options = { key: 'k', model: 'm', upstream, budget: 1e6, maxRequests: 9 };
    const gateway = await listen(createGateway({ ...options, firstWait: 5, ...limits }));
    const response = await fetch(`${gateway}/v1/responses`, {
      method: 'POST',
      body: '{"model":"m"}',
    });
    await response.text();
    return [response.status, count];
  };
  assert.deepEqual(await ask({}), [200, 2]);
  busy = 3;
  assert.deepEqual(await ask({ maxRequests: 1 }), [200, 4], 'refused tries are not counted');
  busy = 999;
  const [status, tries] = await ask({ maxWait: 400 });
  assert.equal(status, 429);
  assert.ok(tries > 2 && tries < 9, `${tries} tries, each after a longer wait`);
  headers = { 'x-ratelimit-reset': String(Date.now() + 3_600_000) };
  assert.deepEqual(await ask({}), [429, 1]);
  headers = { 'retry-after': '0.01', 'x-should-retry': 'false' };
  assert.deepEqual(await ask({}), [429, 1]);
});
