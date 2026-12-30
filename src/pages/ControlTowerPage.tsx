import { ArrowLeft, Plus, RefreshCw, Search } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { REPO } from '@/api/github';
import { useTower } from '@/api/useTower';
import { AgentStatus } from '@/components/AgentStatus';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { OutLink } from '@/components/OutLink';
import { ResumeBox } from '@/components/ResumeBox';
import { RunLog } from '@/components/RunLog';
import { RunRow } from '@/components/RunRow';
import { TaskPanel } from '@/components/TaskPanel';
import { TaskRow } from '@/components/TaskRow';
import { TicketDialog } from '@/components/TicketDialog';
import { cn } from '@/lib/cn';
import { inFilter, isActive, processName, RUN_FILTERS, type RunFilter } from '@/lib/runs';
import { inView, liveSiteOf, matches, VIEWS, type Kind, type View } from '@/lib/tasks';
import { formatClock } from '@/lib/time';

const control =
  'rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600';
const card = 'rounded-xl border border-slate-200 bg-white';
const DOT: Record<View, string> = {
  all: 'bg-slate-900',
  pending: 'bg-slate-400',
  running: 'bg-sky-500',
  failed: 'bg-red-500',
  review: 'bg-amber-500',
  done: 'bg-teal-500',
  closed: 'bg-slate-300',
};
const names = <T extends string>(record: Record<T, unknown>) => Object.keys(record) as T[];

function Message({ children }: { children: ReactNode }) {
  return <p className="p-6 text-sm text-slate-600">{children}</p>;
}

export function ControlTowerPage() {
  const tower = useTower();
  const { tasks, runs, agentsPaused, error, isFetching, updatedAt, requestsLeft } = tower;
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<View>('all');
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [search, setSearch] = useState('');
  const [runFilter, setRunFilter] = useState<RunFilter>('all');
  const [writing, setWriting] = useState(false);

  const tab = params.get('tab') === 'processes' ? 'processes' : 'tasks';
  const opened = params.get('open'); // a task key or a run number, so a link can point at it
  const open = (nextTab: string, item?: string) =>
    setParams(item ? { tab: nextTab, open: item } : { tab: nextTab });

  // On a phone the detail takes the place of the list, so begin at its top.
  const detail = useRef<HTMLElement>(null);
  useEffect(() => {
    if (opened && !window.matchMedia('(min-width: 1024px)').matches)
      detail.current?.scrollIntoView();
  }, [opened]);

  const found = (tasks ?? []).filter((task) => matches(task, kind, search));
  const shown = found.filter((task) => inView(task, view));
  const shownRuns = runs.filter((run) => inFilter(run, runFilter));
  const activeRuns = runs.filter(isActive).length;
  const liveSite = liveSiteOf(tasks ?? []);

  // A wide screen always shows a detail. Work that runs or failed comes before the newest.
  const task =
    tasks?.find((item) => item.key === opened) ??
    shown.find((item) => item.stage === 'working' || item.stage === 'stopped') ??
    shown[0];
  const run = runs.find((item) => String(item.id) === opened) ?? shownRuns[0];
  const stopped = tasks?.find((item) => item.stage === 'stopped' && item.agentRun?.id === run?.id);

  return (
    <AppShell>
      <div className="mx-auto max-w-[96rem] space-y-4 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Control tower</h1>
            <p className="mt-1 text-sm text-slate-600">
              {updatedAt > 0 ? `Read at ${formatClock(updatedAt)}` : 'Reading GitHub…'}
              {requestsLeft !== undefined && `, ${requestsLeft} GitHub requests left this hour`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {liveSite && (
              <OutLink look="secondary" href={liveSite}>
                Live site
              </OutLink>
            )}
            <OutLink look="secondary" href={`https://github.com/${REPO}`}>
              GitHub
            </OutLink>
            <Button variant="secondary" disabled={isFetching} onClick={tower.refresh}>
              <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} aria-hidden />
              Refresh
            </Button>
            <Button onClick={() => setWriting(true)}>
              <Plus className="h-4 w-4" aria-hidden /> New task
            </Button>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-900">
            The dashboard could not be refreshed. {error.message}
          </p>
        )}
        <AgentStatus
          runs={runs}
          paused={agentsPaused}
          onSelect={(item) => open('processes', String(item.id))}
        />

        <div role="group" aria-label="Show" className="flex gap-6 border-b border-slate-300">
          {(['tasks', 'processes'] as const).map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={tab === name}
              onClick={() => open(name)}
              className={cn(
                '-mb-px border-b-2 px-1 py-2 font-medium',
                tab === name
                  ? 'border-teal-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900',
              )}
            >
              {name === 'tasks' ? 'Tasks' : 'Processes'}
              {name === 'processes' && activeRuns > 0 && (
                <span className="ml-2 rounded bg-sky-100 px-1.5 py-0.5 text-xs text-sky-900">
                  {activeRuns} running
                </span>
              )}
            </button>
          ))}
        </div>

        {tab === 'tasks' && (
          <div
            role="group"
            aria-label="Filter by status"
            className={cn(
              'grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7',
              opened && 'hidden lg:grid',
            )}
          >
            {names(VIEWS).map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={view === name}
                onClick={() => {
                  setView(name);
                  open('tasks');
                }}
                className={cn(
                  card,
                  'px-4 py-3 text-left transition-colors hover:border-slate-400',
                  name === 'all' && 'col-span-2 xl:col-span-1',
                  view === name && 'border-teal-700 ring-1 ring-teal-700',
                )}
              >
                <span className="flex items-center gap-2 text-sm text-slate-600">
                  <span className={cn('h-2 w-2 rounded-full', DOT[name])} aria-hidden />
                  {VIEWS[name].label}
                </span>
                <span className="mt-1 block text-2xl font-semibold tabular-nums">
                  {tasks ? found.filter((item) => inView(item, name)).length : '–'}
                </span>
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,32rem)]">
          <section
            aria-label={tab === 'tasks' ? 'Tasks' : 'Processes'}
            aria-busy={isFetching}
            className={cn(card, 'overflow-hidden', opened && 'hidden lg:block')}
          >
            <div className="flex flex-col gap-2 border-b border-slate-200 p-3 sm:flex-row">
              {tab === 'tasks' ? (
                <>
                  <div className="relative sm:flex-1">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden
                    />
                    <input
                      type="search"
                      aria-label="Search by title or number"
                      placeholder="Search by title or #number"
                      className={cn(control, 'w-full pl-9')}
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                  </div>
                  <select
                    aria-label="Type of work"
                    className={control}
                    value={kind}
                    onChange={(event) => setKind(event.target.value as Kind | 'all')}
                  >
                    <option value="all">All types</option>
                    <option value="ticket">Tickets</option>
                    <option value="change">Team changes</option>
                    <option value="dependency">Package updates</option>
                  </select>
                </>
              ) : (
                <div role="group" aria-label="Filter by result" className="flex flex-wrap gap-1">
                  {names(RUN_FILTERS).map((name) => (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={runFilter === name}
                      onClick={() => {
                        setRunFilter(name);
                        open('processes');
                      }}
                      className={cn(
                        'rounded-md px-3 py-1.5 text-sm font-medium',
                        runFilter === name
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-700 hover:bg-slate-100',
                      )}
                    >
                      {RUN_FILTERS[name].label}{' '}
                      <span className="tabular-nums opacity-70">
                        {runs.filter((item) => inFilter(item, name)).length}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <ul className="divide-y divide-slate-200 lg:max-h-[44rem] lg:overflow-y-auto">
              {tab === 'tasks'
                ? shown.map((item) => (
                    <TaskRow
                      key={item.key}
                      task={item}
                      selected={item === task}
                      onSelect={() => open('tasks', item.key)}
                    />
                  ))
                : shownRuns.map((item) => (
                    <RunRow
                      key={item.id}
                      run={item}
                      selected={item === run}
                      onSelect={() => open('processes', String(item.id))}
                    />
                  ))}
            </ul>
            {isFetching && !tasks && <Message>Reading tasks and processes from GitHub…</Message>}
            {tab === 'tasks' && tasks && shown.length === 0 && (
              <Message>
                No task matches. Choose another status or type, or clear the search.
              </Message>
            )}
            {tab === 'processes' && tasks && shownRuns.length === 0 && (
              <Message>
                {runFilter === 'active' ? 'Nothing is running now.' : 'No process matches.'}
              </Message>
            )}
          </section>

          <section
            ref={detail}
            aria-label="Details"
            className={cn(
              card,
              'min-h-screen p-4 [overflow-anchor:none] sm:p-5 lg:min-h-0',
              !opened && 'hidden lg:block',
            )}
          >
            <button
              type="button"
              onClick={() => open(tab)}
              className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-teal-800 lg:hidden"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden /> Back to the list
            </button>
            {tab === 'tasks' && task && (
              <TaskPanel key={task.key} task={task} paused={agentsPaused ?? false} />
            )}
            {tab === 'processes' && run && (
              <>
                <h2 className="text-lg font-semibold">{processName(run)}</h2>
                <p className="mb-4 mt-1 break-words text-sm text-slate-600">{run.display_title}</p>
                {stopped?.ticket && (
                  <div className="mb-4">
                    <ResumeBox
                      run={run}
                      ticketUrl={stopped.ticket.url}
                      paused={agentsPaused ?? false}
                    />
                  </div>
                )}
                <RunLog key={run.id} run={run} />
              </>
            )}
            {!(tab === 'tasks' ? task : run) && (
              <p className="text-sm text-slate-600">Choose an item to see its progress and log.</p>
            )}
          </section>
        </div>
      </div>
      <TicketDialog open={writing} onClose={() => setWriting(false)} onReturn={tower.refresh} />
    </AppShell>
  );
}
