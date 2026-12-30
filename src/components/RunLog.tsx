import { useJobs, useRecord } from '@/api/useTower';
import { OutLink } from '@/components/OutLink';
import { StateIcon } from '@/components/StateIcon';
import { duration, isActive, stateOf, stepName, withPending, type Job, type Run } from '@/lib/runs';
import { formatClock, formatDate } from '@/lib/time';
import { useNow } from '@/lib/useNow';

function JobLog({ job, now }: { job: Job; now: number }) {
  const state = stateOf(job);
  const started = state !== 'queued' && state !== 'skipped';
  return (
    <details
      open={state === 'failed' || state === 'running'}
      className="group border-t border-slate-200 first:border-t-0"
    >
      <summary className="flex cursor-pointer items-center gap-2.5 px-3 py-2.5 text-sm hover:bg-slate-50">
        <StateIcon state={state} />
        <span className="min-w-0 flex-1 break-words font-medium">{job.name}</span>
        <span className="text-xs tabular-nums text-slate-500">
          {started ? duration(job.started_at, job.completed_at, now) : ''}
        </span>
      </summary>
      <div className="bg-slate-900 px-3 py-2 font-mono text-xs leading-6 text-slate-300">
        {job.steps.length === 0 && (
          <p>{state === 'skipped' ? 'Skipped. An earlier stage did not pass.' : 'Not started.'}</p>
        )}
        <ol>
          {job.steps.map((step) => {
            const stepState = stateOf(step);
            return (
              <li key={step.number} className="flex items-start gap-2">
                <span className="hidden shrink-0 text-slate-500 sm:inline">
                  {step.started_at ? formatClock(step.started_at) : '--:--:--'}
                </span>
                <span className="flex h-6 items-center">
                  <StateIcon state={stepState} className="h-3.5 w-3.5 brightness-150" />
                </span>
                <span
                  className={
                    stepState === 'failed'
                      ? 'min-w-0 flex-1 break-words text-red-300'
                      : 'min-w-0 flex-1 break-words'
                  }
                >
                  {stepName(step.name)}
                </span>
                <span className="shrink-0 tabular-nums text-slate-500">
                  {duration(step.started_at, step.completed_at, now)}
                </span>
              </li>
            );
          })}
        </ol>
        {state === 'failed' && job.html_url && (
          <a
            href={job.html_url}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-block text-teal-300 underline"
          >
            Read the full output on GitHub (sign in there)
          </a>
        )}
      </div>
    </details>
  );
}

function AgentRecord({ run }: { run: Run }) {
  const { data: record } = useRecord(run);
  if (!record) return null;
  const facts = [
    ['Started by', record.startedBy],
    ['Model', record.model ?? 'Not recorded'],
    ['AI requests', record.use?.requests.toLocaleString('en') ?? 'Not recorded'],
    [
      'Tokens in / out',
      record.use
        ? `${record.use.input.toLocaleString('en')} / ${record.use.output.toLocaleString('en')}`
        : 'Not recorded',
    ],
  ];
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
      {facts.map(([name, value]) => (
        <div key={name} className="min-w-0">
          <dt className="text-xs text-slate-500">{name}</dt>
          <dd className="break-words font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The stages of one run with the steps inside them, live while the run is active. */
export function RunLog({ run }: { run: Run }) {
  const { data, error, isPending } = useJobs(run);
  const active = isActive(run);
  const now = useNow(active);
  const jobs = data ? withPending(data, run) : [];
  const ended = jobs.filter((job) => job.status === 'completed').length;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
        <StateIcon state={stateOf(run)} withLabel />
        <span>{formatDate(run.run_started_at)}</span>
        <span>{duration(run.run_started_at, active ? null : run.updated_at, now)}</span>
        {run.run_attempt > 1 && <span>Attempt {run.run_attempt}</span>}
        {active && jobs.length > 0 && (
          <span>
            {ended} of {jobs.length} stages ended
          </span>
        )}
      </div>
      {isPending && (
        <p role="status" className="mt-3 text-sm text-slate-600">
          Reading the log…
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-900">
          The log could not be read. {error.message}
        </p>
      )}
      {jobs.length > 0 && (
        <div className="mt-3 overflow-hidden rounded-lg border border-slate-200">
          {jobs.map((job) => (
            <JobLog key={job.id} job={job} now={now} />
          ))}
        </div>
      )}
      <AgentRecord run={run} />
      <div className="mt-3">
        <OutLink href={run.html_url}>Open this run on GitHub</OutLink>
      </div>
    </div>
  );
}
