import { Bot } from 'lucide-react';
import { OutLink } from '@/components/OutLink';
import { REPO } from '@/api/github';
import { cn } from '@/lib/cn';
import { isActive, stateOf, type Run } from '@/lib/runs';

type Props = { runs: Run[]; paused: boolean | undefined; onSelect: (run: Run) => void };

/** Whether agents may start, what they do now, and the button that stops or restarts all of them. */
export function AgentStatus({ runs, paused, onSelect }: Props) {
  // A label other than "agent" starts a run that skips all its work.
  const agentRuns = runs.filter((run) => run.name === 'Agent' && stateOf(run) !== 'skipped');
  const active = agentRuns.filter(isActive);
  const ended = agentRuns.filter((run) => !isActive(run));
  const passed = ended.filter((run) => stateOf(run) === 'passed').length;
  const [title, dot] =
    paused === undefined
      ? ['Reading the agent status…', 'bg-slate-400']
      : active.length > 0
        ? [`${active.length} ${active.length === 1 ? 'agent' : 'agents'} running`, 'bg-sky-500']
        : paused
          ? ['Agents are paused', 'bg-amber-500']
          : ['Agents are ready', 'bg-teal-500'];
  return (
    <section
      aria-label="Agent status"
      className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-slate-200 bg-white p-4"
    >
      <div className="flex items-center gap-3">
        <span className="relative rounded-lg bg-slate-900 p-2.5 text-white">
          <Bot className="h-5 w-5" aria-hidden />
          <span
            className={cn(
              'absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-white',
              dot,
            )}
          />
        </span>
        <div>
          <h2 className="font-semibold">{title}</h2>
          <p className="text-sm text-slate-600">
            {paused
              ? 'New tickets wait until you resume.'
              : ended.length > 0
                ? `${passed} of ${ended.length} agent runs finished successfully`
                : 'No agent has run yet'}
          </p>
        </div>
      </div>
      {active.length > 0 && (
        <ul className="flex min-w-0 flex-wrap gap-2">
          {active.map((run) => (
            <li key={run.id} className="min-w-0">
              <button
                type="button"
                onClick={() => onSelect(run)}
                className="max-w-full truncate rounded-md bg-sky-50 px-3 py-1.5 text-sm font-medium text-sky-900 hover:bg-sky-100"
              >
                Watch: {run.display_title}
              </button>
            </li>
          ))}
        </ul>
      )}
      {paused !== undefined && (
        <div className="sm:ml-auto">
          <OutLink
            look={paused ? 'primary' : 'secondary'}
            href={`https://github.com/${REPO}/actions/workflows/pause-agents.yml`}
          >
            {paused ? 'Resume all agents' : 'Pause all agents'}
          </OutLink>
        </div>
      )}
    </section>
  );
}
