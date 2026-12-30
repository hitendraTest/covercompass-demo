import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  journeyOf,
  liveSiteOf,
  matches,
  previewOf,
  ticketOf,
  toTasks,
  type Activity,
} from './tasks.ts';

const REPO = 'me/app';
const early = '2026-12-01T08:00:00Z';
const late = '2026-12-01T09:00:00Z';

const issue = (extra: Partial<Activity['issues'][number]> = {}): Activity['issues'][number] => ({
  number: 5,
  title: 'Add a page',
  html_url: 'https://github.com/me/app/issues/5',
  state: 'open',
  labels: [{ name: 'agent' }],
  created_at: early,
  updated_at: early,
  ...extra,
});
const pull = (extra: Partial<Activity['pulls'][number]> = {}): Activity['pulls'][number] => ({
  number: 6,
  title: 'Agent work for issue #5',
  body: null,
  html_url: 'https://github.com/me/app/pull/6',
  state: 'open',
  merged_at: null,
  updated_at: late,
  user: { login: 'github-actions[bot]' },
  head: { ref: 'agent/issue-5-123', sha: 'abc', repo: { full_name: REPO } },
  ...extra,
});
const run = (extra: Partial<Activity['runs'][number]> = {}): Activity['runs'][number] => ({
  id: 1,
  name: 'Agent',
  display_title: 'Add a page',
  event: 'issues',
  head_sha: 'main',
  run_attempt: 1,
  run_started_at: early,
  updated_at: early,
  status: 'completed',
  conclusion: 'success',
  html_url: 'https://github.com/me/app/actions/runs/1',
  created_at: early,
  ...extra,
});
const comment = (body: string, login = 'netlify[bot]') => ({
  body,
  user: { login },
  issue_url: 'https://api.github.com/repos/me/app/issues/6',
});
const READY =
  '### ✅ Deploy Preview for *my-site* ready!\n[x](https://deploy-preview-6--my-site.netlify.app)';
const tasks = (activity: Partial<Activity>) =>
  toTasks({ issues: [], pulls: [], comments: [], runs: [], ...activity }, REPO);

test('shows a ticket and its pull request as one task', () => {
  const found = tasks({ issues: [issue()], pulls: [pull()], comments: [comment(READY)] });
  assert.equal(found.length, 1);
  assert.equal(found[0].stage, 'review');
  assert.equal(found[0].pull?.number, 6);
  assert.equal(found[0].preview?.url, 'https://deploy-preview-6--my-site.netlify.app');
  assert.equal(found[0].updatedAt, late);
  assert.equal(liveSiteOf(found), 'https://my-site.netlify.app');
});

test('follows a ticket from waiting to done', () => {
  const stage = (activity: Partial<Activity>) => tasks({ issues: [issue()], ...activity })[0].stage;
  const failed = run({ conclusion: 'failure' });
  const merged = pull({ state: 'closed', merged_at: late });
  assert.equal(stage({}), 'waiting');
  assert.equal(stage({ runs: [run({ conclusion: 'skipped' })] }), 'waiting');
  assert.equal(stage({ runs: [run({ status: 'in_progress', conclusion: null })] }), 'working');
  assert.equal(stage({ runs: [failed] }), 'stopped');
  assert.equal(stage({ runs: [failed, run({ created_at: late })], pulls: [pull()] }), 'review');
  assert.equal(stage({ pulls: [merged] }), 'done');
  assert.equal(stage({ pulls: [pull({ state: 'closed' })] }), 'closed');
  assert.equal(stage({ issues: [issue({ state: 'closed', state_reason: 'completed' })] }), 'done');
  assert.equal(
    stage({ issues: [issue({ state: 'closed', state_reason: 'not_planned' })] }),
    'closed',
  );
});

test('does not list a pull request twice when GitHub returns it as an issue', () => {
  const found = tasks({ issues: [issue({ number: 6, pull_request: {} })], pulls: [pull()] });
  assert.deepEqual(
    found.map((task) => task.key),
    ['pull-6'],
  );
});

test('links a pull request by branch or closing word, but never from a fork', () => {
  const head = { ref: 'claims', sha: 'abc', repo: { full_name: REPO } };
  assert.equal(ticketOf(pull(), REPO), 5);
  assert.equal(ticketOf(pull({ head, body: 'Fixes #12' }), REPO), 12);
  assert.equal(ticketOf(pull({ head, body: 'See #12' }), REPO), null);
  const fork = { ...pull().head, repo: { full_name: 'stranger/app' } };
  assert.equal(ticketOf(pull({ head: fork }), REPO), null);
});

test('trusts only a preview address that Netlify posted for this pull request', () => {
  assert.equal(previewOf(6, [comment(READY, 'stranger')]), null);
  assert.equal(previewOf(7, [comment(READY)]), null);
  assert.deepEqual(previewOf(6, [comment('### ❌ Deploy Preview for *my-site* failed.')]), {
    status: 'failed',
    url: null,
  });
  const other = READY.replace('my-site.netlify.app', 'my-site.example.com');
  assert.equal(previewOf(6, [comment(other)])?.url, null);
});

test('reads the checks of the latest commit', () => {
  const ci = (extra: Partial<Activity['runs'][number]>) =>
    tasks({ pulls: [pull()], runs: [run({ name: 'CI', head_sha: 'abc', ...extra })] })[0].checks
      ?.status;
  assert.equal(ci({}), 'passed');
  assert.equal(ci({ conclusion: 'failure' }), 'failed');
  assert.equal(ci({ conclusion: 'action_required' }), 'approval');
  assert.equal(ci({ status: 'queued', conclusion: null }), 'running');
  assert.equal(ci({ head_sha: 'older' }), undefined);
});

test('filters by type, title and number', () => {
  const [task] = tasks({ issues: [issue()], pulls: [pull()] });
  assert.equal(matches(task, 'all', ' PAGE '), true);
  assert.equal(matches(task, 'ticket', '#6'), true);
  assert.equal(matches(task, 'dependency', ''), false);
  assert.equal(matches(task, 'all', 'claims'), false);
});

test('shows how far a task is on its road to the merge', () => {
  const states = (activity: Partial<Activity>) =>
    journeyOf(tasks({ issues: [issue()], ...activity })[0]).map((step) => step.state);
  const waits = ['queued', 'queued', 'queued', 'queued'];
  assert.deepEqual(states({}), ['passed', 'queued', ...waits]);
  assert.deepEqual(states({ runs: [run({ conclusion: 'failure' })] }), [
    'passed',
    'failed',
    ...waits,
  ]);
  const merged = pull({ state: 'closed', merged_at: late });
  assert.deepEqual(states({ pulls: [merged], runs: [run()], comments: [comment(READY)] }), [
    'passed',
    'passed',
    'passed',
    'skipped',
    'passed',
    'passed',
  ]);
  assert.equal(journeyOf(tasks({ pulls: [pull()] })[0]).length, 4);
});
