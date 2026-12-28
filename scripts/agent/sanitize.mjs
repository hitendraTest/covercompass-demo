// Turns an issue or pull request event into a plain ticket file for an agent.
// Removes text a person cannot see on GitHub but a model would read: HTML comments, zero-width,
// bidirectional and other invisible characters.
// Usage: node scripts/agent/sanitize.mjs <event.json> <ticket.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const MAX_LENGTH = 20_000;

// Unicode's own list of characters that are drawn as nothing (zero-width, soft hyphen, tag
// characters, variation selectors), plus bidirectional controls and control characters.
// Tab and newline stay.
const INVISIBLE =
  /[\p{Default_Ignorable_Code_Point}\p{Bidi_Control}\uFFF9-\uFFFB\u0000-\u0008\u000B-\u001F\u007F-\u009F]/gu;
// GitHub hides an unclosed comment up to the end of the text, so that is removed too.
const COMMENT = /<!--[\s\S]*?(?:--!?>|$)/g;

export function sanitize(text) {
  let clean = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(INVISIBLE, '');
  // Removing one comment can join the pieces of another, so repeat until nothing changes.
  for (let before = ''; before !== clean;) {
    before = clean;
    clean = clean.replace(COMMENT, '');
  }
  return clean.slice(0, MAX_LENGTH).trim();
}

export function toTicket(event) {
  const source = event.issue ?? event.pull_request;
  if (!Number.isInteger(source?.number)) throw new Error('No issue or pull request in the event');
  return {
    number: source.number,
    title: sanitize(source.title).replace(/\s+/g, ' '),
    body: sanitize(source.body),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [input, output] = process.argv.slice(2);
  const ticket = toTicket(JSON.parse(readFileSync(input, 'utf8')));
  writeFileSync(output, `${JSON.stringify(ticket, null, 2)}\n`);
  console.log(`Ticket ${ticket.number}: ${ticket.body.length} characters after cleaning`);
}
