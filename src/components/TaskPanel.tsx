import { useState } from 'react';
import { OutLink } from '@/components/OutLink';
import { ResumeBox } from '@/components/ResumeBox';
import { RunLog } from '@/components/RunLog';
import { StageBadge } from '@/components/StageBadge';
import { StateIcon } from '@/components/StateIcon';
import { cn } from '@/lib/cn';
import { journeyOf, type Task } from '@/lib/tasks';

/** What a person can do now, in one sentence. */
function nextStep(task: Task, paused: boolean): string | null {
  if (task.stage === 'waiting') {
    if (!task.ticket?.hasAgentLabel) return 'Add the label "agent" on GitHub to start the agent.';
    return paused
      ? 'Agents are paused. Resume them, then remove the label "agent" and add it again.'
      : 'The agent has not started yet.';
  }
  if (task.stage !== 'review') return null;
  if (task.checks?.status === 'approval') return 'CI waits until you approve it on GitHub.';
  if (task.checks?.status === 'failed') return 'CI failed. Read the log below before you review.';
  return 'Open the preview, read the change, then merge it on GitHub.';
}

export function TaskPanel({ task, paused }: { task: Task; paused: boolean }) {
  const { ticket, pull, preview, agentRun, ciRun } = task;
  const logs = [
    { name: 'Agent', run: agentRun },
    { name: 'CI', run: ciRun },
  ].flatMap(({ name, run }) => (run ? [{ name, run }] : []));
  const [chosen, setChosen] = useState<string | null>(null);
  const log = logs.find((item) => item.name === chosen) ?? logs[0];
  const next = nextStep(task, paused);
  return (
    <div className="space-y-5">
      <div>
        <StageBadge stage={task.stage} />
        <h2 className="mt-2 break-words text-lg font-semibold leading-snug">{task.title}</h2>
        {next && <p className="mt-1 text-sm text-slate-600">{next}</p>}
      </div>
      {task.stage === 'stopped' && agentRun && ticket && (
        <ResumeBox run={agentRun} ticketUrl={ticket.url} paused={paused} />
      )}
      <ol aria-label="Progress" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {journeyOf(task).map((step) => (
          <li key={step.label} className="rounded-lg border border-slate-200 px-3 py-2">
            <span className="block text-sm font-medium">{step.label}</span>
            <StateIcon
              state={step.state}
              withLabel
              passed={step.label === 'CI checks' ? 'Passed' : 'Done'}
            />
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {preview?.url && (
          <OutLink look="primary" href={preview.url}>
            Open preview
          </OutLink>
        )}
        {pull && task.stage === 'review' && (
          <OutLink look="secondary" href={`${pull.url}/files`}>
            Review changes
          </OutLink>
        )}
        {ticket && <OutLink href={ticket.url}>Ticket #{ticket.number}</OutLink>}
        {pull && (
          <OutLink href={pull.url}>
            Pull request #{pull.number}
            {pull.draft && ' (draft)'}
          </OutLink>
        )}
      </div>
      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="font-semibold">Log</h3>
          {logs.length > 1 && (
            <div role="group" aria-label="Which log" className="flex rounded-md bg-slate-100 p-0.5">
              {logs.map(({ name }) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={name === log.name}
                  onClick={() => setChosen(name)}
                  className={cn(
                    'rounded px-3 py-1 text-sm font-medium',
                    name === log.name ? 'bg-white shadow-sm' : 'text-slate-600',
                  )}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
        </div>
        {log ? (
          <RunLog key={log.run.id} run={log.run} />
        ) : (
          <p className="text-sm text-slate-600">No agent or CI run was found for this task.</p>
        )}
      </section>
    </div>
  );
}
