import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isContact, isEmail, isPhone } from './help.ts';

test('accepts an email address as contact', () => {
  assert.equal(isEmail('sam@example.com'), true);
  assert.equal(isContact('  sam@example.com  '), true);
});

test('accepts a phone number as contact', () => {
  assert.equal(isPhone('+44 20 7946 0958'), true);
  assert.equal(isPhone('(555) 010-1234'), true);
  assert.equal(isContact('5550101234'), true);
});

test('rejects contact values that are neither an email nor a phone number', () => {
  assert.equal(isContact(''), false);
  assert.equal(isContact('not-a-contact'), false);
  assert.equal(isContact('123'), false);
  assert.equal(isContact('sam@'), false);
});
