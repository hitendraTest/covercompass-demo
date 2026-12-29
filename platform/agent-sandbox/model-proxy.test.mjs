import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { after, test } from 'node:test';
import { createGateway, prepare, PROVIDERS, readUsage, weigh } from './model-proxy.mjs';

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
