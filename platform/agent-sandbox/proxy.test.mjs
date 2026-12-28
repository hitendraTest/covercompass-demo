import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAllowed, isPublic, parseAllowlist } from './proxy.mjs';

const hosts = parseAllowlist('# comment\nregistry.npmjs.org\n\n');

test('allows only the exact host on port 443', () => {
  assert.ok(isAllowed('registry.npmjs.org:443', hosts));
  assert.ok(isAllowed('Registry.NPMJS.org:443', hosts));
  for (const target of [
    'registry.npmjs.org:22',
    'evil.registry.npmjs.org:443',
    'registry.npmjs.org.evil.com:443',
    'registry.npmjs.org@evil.com:443',
    '169.254.169.254:443',
    '[::1]:443',
    '# comment:443',
    '',
    undefined,
  ])
    assert.ok(!isAllowed(target, hosts), String(target));
});

test('refuses internal addresses behind an allowed name', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '172.17.0.1', '192.168.1.1'])
    assert.ok(!isPublic(ip), ip);
  assert.ok(isPublic('104.16.0.1'));
});
