import { RotateCcw } from 'lucide-react';
import { OutLink } from '@/components/OutLink';
import { resumeOf, type Run } from '@/lib/runs';

const HOW = {
  'failed-jobs': {
    text: 'Choose "Re-run jobs", then "Re-run failed jobs". The agent goes on from the stage that failed.',
    label: 'Resume on GitHub',
  },
  'all-jobs': {
    text: 'The saved files of this run are gone. Choose "Re-run jobs", then "Re-run all jobs".',
    label: 'Run again on GitHub',
  },
  'new-run': {
    text: 'This run is too old to repeat. On the ticket, remove the label "agent" and add it again.',
    label: 'Open the ticket',
  },
};

type Props = { run: Run; ticketUrl: string; paused: boolean };

/** GitHub restarts the run, with the person's own account. This public page holds no key. */
export function ResumeBox({ run, ticketUrl, paused }: Props) {
  const resume = resumeOf(run, Date.now());
  if (!resume) return null;
  const { text, label } = HOW[resume];
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-3">
      <p className="flex items-center gap-2 text-sm font-semibold text-red-900">
        <RotateCcw className="h-4 w-4" aria-hidden />
        {run.conclusion === 'cancelled' ? 'The agent was cancelled' : 'The agent failed'}
      </p>
      <p className="mb-3 mt-1 text-sm text-red-900">
        {paused ? 'Agents are paused, so resume all agents first. ' : ''}
        {text}
      </p>
      <OutLink look="primary" href={resume === 'new-run' ? ticketUrl : run.html_url}>
        {label}
      </OutLink>
    </div>
  );
}
