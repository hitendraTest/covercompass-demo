import type { ZodType, ZodTypeDef } from 'zod';
import {
  commentsSchema,
  issuesSchema,
  pullsSchema,
  runsSchema,
  toTasks,
  type Task,
} from '@/lib/tasks';

export const REPO = 'hitendraTest/covercompass-demo';

async function read<T>(path: string, schema: ZodType<T, ZodTypeDef, unknown>): Promise<T> {
  const response = await fetch(`https://api.github.com/repos/${REPO}/${path}`, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-cache',
  });
  if (response.headers.get('x-ratelimit-remaining') === '0' && !response.ok) {
    const reset = new Date(Number(response.headers.get('x-ratelimit-reset')) * 1000);
    const time = reset.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    throw new Error(`GitHub allows 60 requests an hour without signing in. Try again at ${time}.`);
  }
  if (!response.ok) throw new Error(`GitHub did not answer as expected (${response.status}).`);
  return schema.parse(await response.json());
}

/** Reads the public repository without a key: 5 of the 60 requests that GitHub allows an hour. */
export async function fetchTasks(): Promise<Task[]> {
  const [issues, pulls, comments, pullRuns, agentRuns] = await Promise.all([
    read('issues?state=all&per_page=100', issuesSchema),
    read('pulls?state=all&per_page=100', pullsSchema),
    read('issues/comments?sort=created&direction=desc&per_page=100', commentsSchema),
    read('actions/runs?event=pull_request&per_page=100', runsSchema),
    read('actions/runs?event=issues&per_page=100', runsSchema),
  ]);
  const runs = [...pullRuns.workflow_runs, ...agentRuns.workflow_runs];
  return toTasks({ issues, pulls, comments, runs }, REPO);
}
