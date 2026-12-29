// Describes one agent run for the log. Holds fingerprints of the ticket and the patch, not their
// text, so nothing an outsider wrote ends up in the log.
// Usage: node scripts/agent/record.mjs   (reads the environment set in agent.yml, prints JSON)
import { pathToFileURL } from 'node:url';

const STAGES = ['ticket', 'work', 'check', 'publish', 'guard'];

export function toRecord(env, now = new Date()) {
  const needs = JSON.parse(env.NEEDS);
  const stopped = STAGES.find((stage) => needs[stage].result !== 'success');
  return {
    finished: now.toISOString(),
    run: `https://github.com/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`,
    attempt: Number(env.GITHUB_RUN_ATTEMPT),
    issue: Number(env.ISSUE),
    startedBy: env.STARTED_BY,
    code: env.GITHUB_SHA,
    result: stopped ? needs[stopped].result : 'success',
    stoppedAt: stopped ?? null,
    stages: Object.fromEntries(STAGES.map((stage) => [stage, needs[stage].result])),
    ticketSha256: needs.ticket.outputs?.sha256 || null,
    patchSha256: needs.work.outputs?.sha256 || null,
    use: JSON.parse(needs.work.outputs?.use || 'null'), // requests and tokens at the AI service
    model: needs.work.outputs?.model || null,
    pullRequest: Number(needs.publish.outputs?.pr) || null,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  console.log(JSON.stringify(toRecord(process.env), null, 2));
