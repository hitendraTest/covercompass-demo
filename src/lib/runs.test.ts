import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  duration,
  inFilter,
  mergeRuns,
  pollEvery,
  resumeOf,
  stateOf,
  stepName,
  withPending,
  type Job,
  type Run,
} from './runs.ts';

const start = '2026-12-01T08:00:00Z';
const DAY = 86_400_000;
const run = (extra: Partial<Run> = {}): Run => ({
  id: 1,
  name: 'Agent',
  display_title: 'Add a page',
  event: 'issues',
  head_sha: 'main',
  status: 'completed',
  conclusion: 'success',
  html_url: 'https://github.com/me/app/actions/runs/1',
  run_attempt: 1,
  run_started_at: start,
  created_at: start,
  updated_at: start,
  ...extra,
});
const job = (name: string): Job => ({
  id: 9,
  name,
  status: 'completed',
  conclusion: 'success',
  html_url: null,
  started_at: start,
  completed_at: start,
  steps: [],
});

test('names the state of a run, a job or a step', () => {
  assert.equal(stateOf({ status: 'queued', conclusion: null }), 'queued');
  assert.equal(stateOf({ status: 'in_progress', conclusion: null }), 'running');
  assert.equal(stateOf({ status: 'waiting', conclusion: null }), 'approval');
  assert.equal(stateOf({ status: 'completed', conclusion: 'action_required' }), 'approval');
  assert.equal(stateOf({ status: 'completed', conclusion: 'timed_out' }), 'failed');
  assert.equal(stateOf({ status: 'completed', conclusion: 'cancelled' }), 'cancelled');
});

test('keeps the newest facts about a run and puts active runs first', () => {
  const old = run({ status: 'in_progress', conclusion: null });
  const active = run({ id: 2, status: 'queued', conclusion: null });
  const newer = run({ id: 3, run_started_at: '2026-12-02T08:00:00Z' });
  const merged = mergeRuns([old, newer], [run(), active]);
  assert.deepEqual(
    merged.map((item) => item.id),
    [2, 3, 1],
  );
  assert.equal(merged[2].status, 'completed');
  assert.equal(inFilter(active, 'active'), true);
  assert.equal(inFilter(newer, 'failed'), false);
});

test('lists the stages that an active agent run still has to do', () => {
  const jobs = [job('2. Run in the sandbox'), job('1. Check the person, clean the text')];
  const active = withPending(jobs, run({ status: 'in_progress', conclusion: null }));
  assert.deepEqual(
    active.map((item) => [item.name[0], item.status]),
    [
      ['1', 'completed'],
      ['2', 'completed'],
      ['3', 'queued'],
      ['4', 'queued'],
      ['5', 'queued'],
      ['6', 'queued'],
    ],
  );
  assert.equal(withPending(jobs, run()).length, 2);
});

test('offers the shortest way to resume that still works', () => {
  const failed = run({ conclusion: 'failure' });
  const after = (days: number) => resumeOf(failed, Date.parse(start) + days * DAY);
  assert.equal(after(1), 'failed-jobs');
  assert.equal(after(8), 'all-jobs');
  assert.equal(after(31), 'new-run');
  assert.equal(resumeOf(run(), Date.parse(start)), null);
});

test('spreads the requests that are left until GitHub resets them', () => {
  const budget = (remaining: number) => ({ remaining, resetAt: 1_200_000 });
  assert.equal(pollEvery(30_000, null, 0), 30_000);
  assert.equal(pollEvery(30_000, budget(5), 2_000_000), 30_000);
  assert.equal(pollEvery(30_000, budget(50), 0), 60_000);
  assert.equal(pollEvery(30_000, budget(10), 0), 1_201_000);
});

test('writes durations and step names for people', () => {
  assert.equal(duration(start, '2026-12-01T08:00:09Z', 0), '9s');
  assert.equal(duration(start, null, Date.parse(start) + 215_000), '3m 35s');
  assert.equal(duration(null, null, 0), '');
  const sha = 'a'.repeat(40);
  assert.equal(stepName(`Run actions/checkout@${sha}`), 'actions/checkout');
  assert.equal(stepName(`Post Run actions/checkout@${sha}`), 'Clean up: actions/checkout');
});
