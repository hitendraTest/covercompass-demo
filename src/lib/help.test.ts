import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { HELP_FORM, helpBody, isContact, isEmail, isPhone } from './help.ts';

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

test('the form that Netlify reads in index.html has the same name and fields', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const form = html.match(/<form[^>]*>[^]*?<\/form>/)?.[0] ?? '';
  const names = [...form.matchAll(/\bname="([^"]+)"/g)].map((match) => match[1]);
  const body = new URLSearchParams(helpBody({ contact: 'a@b.co', details: 'x & y' }, ''));
  assert.deepEqual([...body.keys()], ['form-name', ...names.slice(1)]);
  assert.equal(names[0], HELP_FORM);
  assert.equal(body.get('details'), 'x & y');
  assert.match(form, / data-netlify="true" netlify-honeypot="website"/);
});
