import { z } from 'zod';

const MAX_URL = 6000; // GitHub refuses addresses of about 8,000 characters

const fields = z.object({
  title: z.string().trim().min(5, 'Enter a short title').max(120, 'Use at most 120 characters'),
  details: z.string().trim().min(15, 'Describe what should change'),
  doneWhen: z.string().trim(),
  startAgent: z.boolean(),
});
export type Ticket = z.infer<typeof fields>;

/**
 * The GitHub page for a new ticket, already filled in. The person confirms it there with their own
 * account, so this public page needs no key and cannot start an agent for a stranger.
 */
export function newTicketUrl(ticket: Ticket, repo: string): string {
  const doneWhen = ticket.doneWhen ? `\n\n## Done when\n\n${ticket.doneWhen}` : '';
  const query = new URLSearchParams({
    title: ticket.title,
    body: `## What to build\n\n${ticket.details}${doneWhen}`,
  });
  if (ticket.startAgent) query.set('labels', 'agent');
  return `https://github.com/${repo}/issues/new?${query}`;
}

export const ticketSchema = fields.refine((ticket) => newTicketUrl(ticket, '').length <= MAX_URL, {
  path: ['details'],
  message: 'This is too long to hand over to GitHub. Shorten it, or split it into two tickets',
});
