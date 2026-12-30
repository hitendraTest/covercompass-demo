import { z } from 'zod';
import { isActive, stateOf, type Run, type RunState } from './runs.ts';

const user = z.object({ login: z.string() }).nullable();

export const issuesSchema = z.array(
  z.object({
    number: z.number(),
    title: z.string(),
    html_url: z.string().url(),
    state: z.string(),
    state_reason: z.string().nullish(),
    labels: z.array(z.object({ name: z.string() })),
    created_at: z.string(),
    updated_at: z.string(),
    pull_request: z.unknown(), // only there when GitHub lists a pull request as an issue
  }),
);
export const pullsSchema = z.array(
  z.object({
    number: z.number(),
    title: z.string(),
    body: z.string().nullable(),
    html_url: z.string().url(),
    state: z.string(),
    draft: z.boolean().optional(),
    merged_at: z.string().nullable(),
    updated_at: z.string(),
    user,
    head: z.object({
      ref: z.string(),
      sha: z.string(),
      repo: z.object({ full_name: z.string() }).nullable(),
    }),
  }),
);
export const commentsSchema = z.array(
  z.object({ body: z.string().nullish(), issue_url: z.string(), user }),
);

type Issue = z.infer<typeof issuesSchema>[number];
type Pull = z.infer<typeof pullsSchema>[number];
type Comment = z.infer<typeof commentsSchema>[number];
export type Activity = { issues: Issue[]; pulls: Pull[]; comments: Comment[]; runs: Run[] };

export type Stage = 'waiting' | 'working' | 'stopped' | 'review' | 'done' | 'closed';
export type Kind = 'ticket' | 'dependency' | 'change';
export type Preview = { status: 'ready' | 'building' | 'failed'; url: string | null };
export type Checks = { status: 'passed' | 'failed' | 'running' | 'approval'; url: string };
export type Task = {
  key: string;
  kind: Kind;
  title: string;
  stage: Stage;
  updatedAt: string;
  ticket: { number: number; url: string; hasAgentLabel: boolean } | null;
  pull: { number: number; url: string; draft: boolean } | null;
  preview: Preview | null;
  checks: Checks | null;
  agentRun: Run | null;
  ciRun: Run | null;
};

/** The ticket that a pull request works on. Forks are ignored: anyone can name a branch anything. */
export function ticketOf(pull: Pull, repo: string): number | null {
  if (pull.head.repo?.full_name !== repo) return null;
  const found =
    pull.head.ref.match(/^agent\/issue-(\d+)-/) ??
    pull.body?.match(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):? #(\d+)\b/i);
  return found ? Number(found[1]) : null;
}

/** Reads the comment that Netlify keeps up to date. Comments from other people are not trusted. */
export function previewOf(pull: number, comments: Comment[]): Preview | null {
  const body = comments.find(
    (comment) =>
      comment.user?.login === 'netlify[bot]' && comment.issue_url.endsWith(`/issues/${pull}`),
  )?.body;
  if (!body) return null;
  const title = body.split('\n')[0];
  if (/failed|cancell?ed/i.test(title)) return { status: 'failed', url: null };
  const found = body.match(/https:\/\/deploy-preview-(\d+)--[a-z0-9-]+\.netlify\.app/);
  const url = found && Number(found[1]) === pull ? found[0] : null;
  return /ready!/i.test(title) && url
    ? { status: 'ready', url }
    : { status: 'building', url: null };
}

/** The live site has the same address as a preview, without the prefix. */
export function liveSiteOf(tasks: Task[]): string | null {
  const url = tasks.find((task) => task.preview?.url)?.preview?.url;
  return url ? url.replace(/deploy-preview-\d+--/, '') : null;
}

const newest = (runs: Run[]): Run | undefined =>
  [...runs].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

const ciRunOf = (pull: Pull, runs: Run[]): Run | undefined =>
  newest(runs.filter((run) => run.name === 'CI' && run.head_sha === pull.head.sha));

const CHECKS: Record<RunState, Checks['status']> = {
  queued: 'running',
  running: 'running',
  approval: 'approval',
  passed: 'passed',
  failed: 'failed',
  cancelled: 'failed',
  skipped: 'failed',
};

const pullStage = (pull: Pull): Stage =>
  pull.merged_at ? 'done' : pull.state === 'open' ? 'review' : 'closed';

function ticketStage(issue: Issue, pull: Pull | undefined, run: Run | undefined): Stage {
  if (run && isActive(run)) return 'working';
  if (pull && pullStage(pull) !== 'closed') return pullStage(pull);
  if (issue.state === 'closed') return issue.state_reason === 'not_planned' ? 'closed' : 'done';
  if (run && run.conclusion !== 'success') return 'stopped';
  return pull ? 'closed' : 'waiting';
}

/** One task per ticket, together with its pull request, and one per pull request without a ticket. */
export function toTasks({ issues, pulls, comments, runs }: Activity, repo: string): Task[] {
  const tickets = issues.filter((issue) => !issue.pull_request);
  const numbers = new Set(tickets.map((ticket) => ticket.number));
  const pullPart = (pull: Pull | undefined) => {
    const ciRun = (pull && ciRunOf(pull, runs)) ?? null;
    return {
      pull: pull ? { number: pull.number, url: pull.html_url, draft: Boolean(pull.draft) } : null,
      preview: pull ? previewOf(pull.number, comments) : null,
      checks: ciRun && { status: CHECKS[stateOf(ciRun)], url: ciRun.html_url },
      ciRun,
    };
  };

  const fromTickets = tickets.map((issue): Task => {
    const linked = pulls
      .filter((pull) => ticketOf(pull, repo) === issue.number)
      .sort((a, b) => b.number - a.number);
    const pull =
      linked.find((item) => item.state === 'open') ??
      linked.find((item) => item.merged_at) ??
      linked[0];
    // An agent run does not name its ticket, only the title. Other labels start runs that skip.
    const run = newest(
      runs.filter(
        (item) =>
          item.name === 'Agent' &&
          item.conclusion !== 'skipped' &&
          item.display_title.trim() === issue.title.trim() &&
          item.created_at >= issue.created_at,
      ),
    );
    return {
      key: `ticket-${issue.number}`,
      kind: 'ticket',
      title: issue.title,
      stage: ticketStage(issue, pull, run),
      updatedAt: pull && pull.updated_at > issue.updated_at ? pull.updated_at : issue.updated_at,
      ticket: {
        number: issue.number,
        url: issue.html_url,
        hasAgentLabel: issue.labels.some((label) => label.name === 'agent'),
      },
      ...pullPart(pull),
      agentRun: run ?? null,
    };
  });

  const fromPulls = pulls
    .filter((pull) => !numbers.has(ticketOf(pull, repo) ?? -1))
    .map((pull): Task => ({
      key: `pull-${pull.number}`,
      kind: pull.user?.login === 'dependabot[bot]' ? 'dependency' : 'change',
      title: pull.title,
      stage: pullStage(pull),
      updatedAt: pull.updated_at,
      ticket: null,
      ...pullPart(pull),
      agentRun: null,
    }));

  return [...fromTickets, ...fromPulls].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

const PREVIEWS = { ready: 'passed', building: 'running', failed: 'failed' } as const;

/** The road of a task from request to merge, and how far it is. */
export function journeyOf(task: Task): { label: string; state: RunState }[] {
  const ended = task.stage === 'done' || task.stage === 'closed';
  const open: RunState = ended ? 'skipped' : 'queued';
  const steps: { label: string; state: RunState }[] = [
    { label: 'Pull request', state: task.pull ? 'passed' : open },
    { label: 'CI checks', state: task.ciRun ? stateOf(task.ciRun) : open },
    { label: 'Preview', state: task.preview ? PREVIEWS[task.preview.status] : open },
    {
      label: task.stage === 'closed' ? 'Not merged' : 'Merged',
      state: task.stage === 'done' ? 'passed' : task.stage === 'closed' ? 'cancelled' : 'queued',
    },
  ];
  if (!task.ticket) return steps;
  const agent = task.agentRun ? stateOf(task.agentRun) : task.pull ? 'skipped' : open;
  return [{ label: 'Ticket', state: 'passed' }, { label: 'Agent', state: agent }, ...steps];
}

export const VIEWS = {
  all: {
    label: 'All tasks',
    stages: ['waiting', 'working', 'stopped', 'review', 'done', 'closed'],
  },
  pending: { label: 'Pending', stages: ['waiting'] },
  running: { label: 'Agent running', stages: ['working'] },
  failed: { label: 'Agent failed', stages: ['stopped'] },
  review: { label: 'To review', stages: ['review'] },
  done: { label: 'Done', stages: ['done'] },
  closed: { label: 'Not merged', stages: ['closed'] },
} satisfies Record<string, { label: string; stages: Stage[] }>;
export type View = keyof typeof VIEWS;

export const inView = (task: Task, view: View): boolean =>
  (VIEWS[view].stages as Stage[]).includes(task.stage);

export function matches(task: Task, kind: Kind | 'all', search: string): boolean {
  if (kind !== 'all' && task.kind !== kind) return false;
  const text = `${task.title} #${task.ticket?.number ?? ''} #${task.pull?.number ?? ''}`;
  return text.toLowerCase().includes(search.trim().toLowerCase());
}
