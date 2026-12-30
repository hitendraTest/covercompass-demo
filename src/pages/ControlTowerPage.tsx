import { useQuery } from '@tanstack/react-query';
import { Compass, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchTasks, REPO } from '@/api/github';
import { Button } from '@/components/Button';
import { ReleaseBadge } from '@/components/ReleaseBadge';
import { TaskRow } from '@/components/TaskRow';
import { TicketForm } from '@/components/TicketForm';
import { cn } from '@/lib/cn';
import { inView, liveSiteOf, matches, VIEWS, type Kind, type View } from '@/lib/tasks';

const TEN_MINUTES = 600_000; // GitHub allows 60 requests an hour and one refresh takes 5
const control =
  'rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600';

export function ControlTowerPage() {
  const [view, setView] = useState<View>('all');
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [search, setSearch] = useState('');
  const { data, error, isFetching, dataUpdatedAt, refetch } = useQuery({
    queryKey: ['tasks'],
    queryFn: fetchTasks,
    refetchInterval: TEN_MINUTES,
    staleTime: TEN_MINUTES,
    retry: false,
  });
  const found = (data ?? []).filter((task) => matches(task, kind, search));
  const shown = found.filter((task) => inView(task, view));
  const liveSite = liveSiteOf(data ?? []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-200 bg-white px-6 py-4">
        <Link to="/" className="flex items-center gap-2 font-semibold">
          <Compass className="h-5 w-5 text-teal-700" aria-hidden /> Cover Compass Go
        </Link>
        <div className="flex flex-wrap items-center gap-4 text-sm text-teal-700">
          {liveSite && (
            <a href={liveSite} target="_blank" rel="noreferrer" className="hover:underline">
              Live site
            </a>
          )}
          <a
            href={`https://github.com/${REPO}`}
            target="_blank"
            rel="noreferrer"
            className="hover:underline"
          >
            GitHub
          </a>
          <ReleaseBadge />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <h1 className="text-2xl font-semibold">Control tower</h1>
        <p className="mt-2 text-slate-600">
          Ask for a change, follow it to its pull request, and open the preview.
        </p>
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <section className="rounded-lg border border-slate-200 bg-white p-4 lg:sticky lg:top-6">
            <h2 className="text-lg font-semibold">New ticket</h2>
            <TicketForm onReturn={() => void refetch()} />
          </section>
          <section aria-busy={isFetching}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Tickets and pull requests</h2>
              <div className="flex items-center gap-3">
                {dataUpdatedAt > 0 && (
                  <span className="text-xs text-slate-500">
                    Read at{' '}
                    {new Date(dataUpdatedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
                <Button variant="secondary" disabled={isFetching} onClick={() => void refetch()}>
                  <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} aria-hidden />
                  Refresh
                </Button>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Filter by status">
              {(Object.keys(VIEWS) as View[]).map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={view === name}
                  onClick={() => setView(name)}
                  className={cn(
                    'rounded-md border px-3 py-1.5 text-sm font-medium',
                    view === name
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100',
                  )}
                >
                  {VIEWS[name].label}{' '}
                  {data && (
                    <span className="tabular-nums">
                      {found.filter((task) => inView(task, name)).length}
                    </span>
                  )}
                </button>
              ))}
            </div>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                type="search"
                aria-label="Search by title or number"
                placeholder="Search by title or #number"
                className={cn(control, 'sm:flex-1')}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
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
            </div>
            {error && (
              <p role="alert" className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-900">
                The list could not be refreshed. {error.message}
              </p>
            )}
            {!data && isFetching && (
              <p role="status" className="mt-6 text-sm text-slate-600">
                Reading tickets and pull requests from GitHub…
              </p>
            )}
            {data && shown.length === 0 && (
              <p className="mt-3 rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
                Nothing matches. Choose another status or type, or clear the search.
              </p>
            )}
            {shown.length > 0 && (
              <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                {shown.map((task) => (
                  <TaskRow key={task.key} task={task} />
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
