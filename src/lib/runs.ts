import { z } from 'zod';

export const runSchema = z.object({
  id: z.number(),
  name: z.string().nullish(),
  display_title: z.string(),
  event: z.string(),
  head_sha: z.string(),
  status: z.string().nullable(),
  conclusion: z.string().nullable(),
  html_url: z.string().url(),
  run_attempt: z.number(),
  run_started_at: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});
export const runsSchema = z.object({ workflow_runs: z.array(runSchema) });
export const jobsSchema = z.object({
  jobs: z.array(
    z.object({
      id: z.number(),
      name: z.string(),
      status: z.string(),
      conclusion: z.string().nullable(),
      html_url: z.string().url().nullable(),
      started_at: z.string().nullable(),
      completed_at: z.string().nullable(),
      steps: z
        .array(
          z.object({
            number: z.number(),
            name: z.string(),
            status: z.string(),
            conclusion: z.string().nullable(),
            started_at: z.string().nullish(),
            completed_at: z.string().nullish(),
          }),
        )
        .default([]),
    }),
  ),
});
/** What scripts/agent/record.mjs writes to the agent-log branch after every agent run. */
export const recordSchema = z.object({
  startedBy: z.string(),
  model: z.string().nullable(),
  use: z.object({ requests: z.number(), input: z.number(), output: z.number() }).nullable(),
});

export type Run = z.infer<typeof runSchema>;
export type Job = z.infer<typeof jobsSchema>['jobs'][number];
export type RunRecord = z.infer<typeof recordSchema>;
export type RunState =
  'queued' | 'running' | 'approval' | 'passed' | 'failed' | 'cancelled' | 'skipped';

/** GitHub describes runs, jobs and steps in the same two words. */
export function stateOf(item: { status: string | null; conclusion: string | null }): RunState {
  if (item.conclusion === 'action_required' || item.status === 'waiting') return 'approval';
  if (item.status === 'in_progress') return 'running';
  if (item.status !== 'completed') return 'queued';
  if (item.conclusion === 'success' || item.conclusion === 'neutral') return 'passed';
  if (item.conclusion === 'cancelled') return 'cancelled';
  return item.conclusion === 'skipped' ? 'skipped' : 'failed';
}

export const isActive = (run: Run): boolean => run.status !== 'completed';

export const RUN_FILTERS = {
  all: { label: 'All', states: null },
  active: { label: 'Running and waiting', states: ['queued', 'running', 'approval'] },
  failed: { label: 'Failed', states: ['failed', 'cancelled'] },
  passed: { label: 'Passed', states: ['passed'] },
} satisfies Record<string, { label: string; states: RunState[] | null }>;
export type RunFilter = keyof typeof RUN_FILTERS;

export function inFilter(run: Run, filter: RunFilter): boolean {
  const states: RunState[] | null = RUN_FILTERS[filter].states;
  return !states || states.includes(stateOf(run));
}

/** One list without doubles, active runs first. A later list holds newer facts about a run. */
export function mergeRuns(...lists: Run[][]): Run[] {
  const byId = new Map(lists.flat().map((run) => [run.id, run]));
  return [...byId.values()].sort(
    (a, b) =>
      Number(isActive(b)) - Number(isActive(a)) || b.run_started_at.localeCompare(a.run_started_at),
  );
}

export const processName = (run: Run): string =>
  run.event === 'dynamic' ? 'Dependabot' : (run.name ?? 'Workflow');

export function duration(
  from: string | null | undefined,
  to: string | null | undefined,
  now: number,
): string {
  if (!from) return '';
  const seconds = Math.max(0, Math.round(((to ? Date.parse(to) : now) - Date.parse(from)) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60
    ? `${minutes}m ${seconds % 60}s`
    : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** "Run actions/checkout@<40 characters>" is hard to read. */
export const stepName = (name: string): string =>
  name
    .replace(/^Post (?=Run )/, 'Clean up: ')
    .replace(/(^|: )Run /, '$1')
    .replace(/@[0-9a-f]{40}$/, '');

// The jobs of .github/workflows/agent.yml. GitHub lists a job only when the one before it has ended.
const AGENT_JOBS = [
  '1. Check the person, clean the text',
  '2. Run in the sandbox',
  '3. Check the change',
  '4. Open a pull request',
  '5. Judge the changed paths',
  '6. Record the run',
];

/** The jobs in order, with the ones that an active agent run still has to do. */
export function withPending(jobs: Job[], run: Run): Job[] {
  const missing =
    run.name === 'Agent' && isActive(run)
      ? AGENT_JOBS.filter((name) => !jobs.some((job) => job.name.startsWith(name.slice(0, 2))))
      : [];
  const pending = missing.map((name): Job => ({
    id: -Number(name[0]),
    name,
    status: 'queued',
    conclusion: null,
    html_url: null,
    started_at: null,
    completed_at: null,
    steps: [],
  }));
  return [...jobs, ...pending].sort((a, b) =>
    a.name.localeCompare(b.name, 'en', { numeric: true }),
  );
}

const DAY = 86_400_000;
export type Resume = 'failed-jobs' | 'all-jobs' | 'new-run';

/**
 * How a stopped agent run can go on. The ticket and the patch are kept for 7 days (agent.yml), so
 * until then only the failed jobs need to run again. GitHub repeats a run for up to 30 days.
 */
export function resumeOf(run: Run, now: number): Resume | null {
  const state = stateOf(run);
  if (state !== 'failed' && state !== 'cancelled') return null;
  const age = now - Date.parse(run.created_at);
  return age < 7 * DAY ? 'failed-jobs' : age < 30 * DAY ? 'all-jobs' : 'new-run';
}

export type Budget = { remaining: number; resetAt: number };

/**
 * Time until the next automatic read. Two lists are polled, and the requests that are left must last
 * until GitHub resets them. Ten are kept for the person who opens a task or presses Refresh.
 */
export function pollEvery(wanted: number, budget: Budget | null, now: number): number {
  if (!budget || budget.resetAt <= now) return wanted;
  const left = budget.resetAt - now;
  const spare = budget.remaining - 10;
  return spare <= 0 ? Math.max(wanted, left + 1000) : Math.max(wanted, (2 * left) / spare);
}
