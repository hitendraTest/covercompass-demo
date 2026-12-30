import { ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import type { Checks, Kind, Stage, Task } from '@/lib/tasks';

const STAGE: Record<Stage, { label: string; style: string }> = {
  waiting: { label: 'Waiting', style: 'bg-slate-100 text-slate-700' },
  working: { label: 'Agent working', style: 'bg-sky-100 text-sky-900' },
  stopped: { label: 'Agent stopped', style: 'bg-red-100 text-red-900' },
  review: { label: 'To review', style: 'bg-amber-100 text-amber-900' },
  done: { label: 'Done', style: 'bg-teal-100 text-teal-900' },
  closed: { label: 'Not merged', style: 'bg-slate-100 text-slate-700' },
};
const KIND: Record<Kind, string> = {
  ticket: 'Ticket',
  dependency: 'Package update',
  change: 'Team change',
};
const CHECKS: Record<Checks['status'], { label: string; style: string }> = {
  passed: { label: 'CI passed', style: 'text-teal-800' },
  failed: { label: 'CI failed', style: 'text-red-700' },
  running: { label: 'CI running', style: 'text-sky-800' },
  approval: { label: 'CI waits for your approval', style: 'text-amber-800' },
};
const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

function Out({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={cn('hover:underline', className)}>
      {children}
    </a>
  );
}

function PreviewLink({ task }: { task: Task }) {
  if (task.preview?.status === 'ready' && task.preview.url)
    return (
      <Out
        href={task.preview.url}
        className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-3 py-2 text-sm font-medium text-white hover:bg-teal-800 hover:no-underline"
      >
        Open preview <ExternalLink className="h-4 w-4" aria-hidden />
        <span className="sr-only">of {task.title}</span>
      </Out>
    );
  const text = !task.preview
    ? task.pull && 'No preview'
    : task.preview.status === 'failed'
      ? 'Preview failed'
      : 'Preview is building';
  return text ? <span className="text-sm text-slate-500">{text}</span> : null;
}

export function TaskRow({ task }: { task: Task }) {
  const { ticket, pull, checks } = task;
  const stage = STAGE[task.stage];
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className={cn('rounded px-2 py-0.5 text-xs font-medium', stage.style)}>
            {stage.label}
          </span>
          <span className="text-xs text-slate-500">
            {KIND[task.kind]}, updated {date.format(new Date(task.updatedAt))}
          </span>
        </div>
        <h3 className="mt-1 break-words font-medium">{task.title}</h3>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-teal-800">
          {ticket && <Out href={ticket.url}>Ticket #{ticket.number}</Out>}
          {pull && (
            <Out href={pull.url}>
              Pull request #{pull.number}
              {pull.draft && ' (draft)'}
            </Out>
          )}
          {task.stage === 'review' && pull && <Out href={`${pull.url}/files`}>Review changes</Out>}
          {checks && (
            <Out href={checks.url} className={CHECKS[checks.status].style}>
              {CHECKS[checks.status].label}
            </Out>
          )}
          {(task.stage === 'working' || task.stage === 'stopped') && task.runUrl && (
            <Out href={task.runUrl}>See the agent run</Out>
          )}
          {task.stage === 'waiting' && (
            <span className="text-slate-600">
              {ticket?.hasAgentLabel
                ? 'The agent has not started yet'
                : 'Add the label "agent" on GitHub to start'}
            </span>
          )}
        </div>
      </div>
      <div className="shrink-0">
        <PreviewLink task={task} />
      </div>
    </li>
  );
}
