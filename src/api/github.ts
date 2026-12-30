import type { ZodType, ZodTypeDef } from 'zod';
import { z } from 'zod';
import {
  jobsSchema,
  recordSchema,
  runsSchema,
  type Budget,
  type Job,
  type Run,
  type RunRecord,
} from '@/lib/runs';
import { commentsSchema, issuesSchema, pullsSchema, type Activity } from '@/lib/tasks';

export const REPO = 'hitendraTest/covercompass-demo';

let budget: Budget | null = null;
/** How many requests GitHub still answers, as told in its last answer. */
export const requestBudget = (): Budget | null => budget;

async function read<T>(path: string, schema: ZodType<T, ZodTypeDef, unknown>): Promise<T> {
  const response = await fetch(`https://api.github.com/repos/${REPO}/${path}`, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-cache',
  });
  const remaining = response.headers.get('x-ratelimit-remaining');
  const resetAt = Number(response.headers.get('x-ratelimit-reset')) * 1000;
  if (remaining !== null) budget = { remaining: Number(remaining), resetAt };
  if (remaining === '0' && !response.ok) {
    const time = new Date(resetAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    throw new Error(`GitHub allows 60 requests an hour without signing in. Try again at ${time}.`);
  }
  if (!response.ok) throw new Error(`GitHub did not answer as expected (${response.status}).`);
  return schema.parse(await response.json());
}

export type Overview = Activity & { agentsPaused: boolean };

/** Reads the public repository without a key: 6 of the 60 requests that GitHub allows an hour. */
export async function fetchOverview(): Promise<Overview> {
  const [issues, pulls, comments, ciRuns, agentRuns, agent] = await Promise.all([
    read('issues?state=all&per_page=100', issuesSchema),
    read('pulls?state=all&per_page=100', pullsSchema),
    read('issues/comments?sort=created&direction=desc&per_page=100', commentsSchema),
    read('actions/workflows/ci.yml/runs?per_page=100', runsSchema),
    read('actions/workflows/agent.yml/runs?per_page=100', runsSchema),
    read('actions/workflows/agent.yml', z.object({ state: z.string() })),
  ]);
  const runs = [...ciRuns.workflow_runs, ...agentRuns.workflow_runs];
  return { issues, pulls, comments, runs, agentsPaused: agent.state !== 'active' };
}

/** The latest runs of every workflow, in one request, so it can be read more often. */
export const fetchRuns = async (): Promise<Run[]> =>
  (await read('actions/runs?per_page=100', runsSchema)).workflow_runs;

export const fetchJobs = async (runId: number): Promise<Job[]> =>
  (await read(`actions/runs/${runId}/jobs?per_page=100`, jobsSchema)).jobs;

/** The agent's own record of a run. It does not count towards the 60 requests. */
export async function fetchRecord(run: Run): Promise<RunRecord | null> {
  const name = `${run.id}-${run.run_attempt}.json`;
  const response = await fetch(`https://raw.githubusercontent.com/${REPO}/agent-log/runs/${name}`);
  return response.ok ? recordSchema.parse(await response.json()) : null;
}
