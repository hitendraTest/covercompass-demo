import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newTicketUrl, ticketSchema } from './ticket.ts';

const ticket = {
  title: 'Add a claims page',
  details: 'Show open claims & their status #1',
  doneWhen: '',
  startAgent: true,
};

test('fills in the ticket on GitHub', () => {
  const url = new URL(newTicketUrl({ ...ticket, doneWhen: 'It works on a phone' }, 'me/app'));
  assert.equal(url.origin + url.pathname, 'https://github.com/me/app/issues/new');
  assert.equal(url.searchParams.get('title'), ticket.title);
  assert.equal(
    url.searchParams.get('body'),
    `## What to build\n\n${ticket.details}\n\n## Done when\n\nIt works on a phone`,
  );
  assert.equal(url.searchParams.get('labels'), 'agent');
});

test('adds the agent label only when asked', () => {
  const url = new URL(newTicketUrl({ ...ticket, startAgent: false }, 'me/app'));
  assert.equal(url.searchParams.has('labels'), false);
});

test('refuses a ticket that does not fit in an address, counted after encoding', () => {
  assert.equal(ticketSchema.safeParse(ticket).success, true);
  assert.equal(ticketSchema.safeParse({ ...ticket, details: 'é'.repeat(1500) }).success, false);
});
