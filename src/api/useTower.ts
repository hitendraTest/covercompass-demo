import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import {
  fetchJobs,
  fetchOverview,
  fetchRecord,
  fetchRuns,
  REPO,
  requestBudget,
} from '@/api/github';
import { isActive, mergeRuns, pollEvery, type Run } from '@/lib/runs';
import { toTasks } from '@/lib/tasks';

const MINUTE = 60_000;
const LIVE = MINUTE / 2;
const every = (wanted: number) => pollEvery(wanted, requestBudget(), Date.now());

/** Changes when an agent starts or ends and when something is merged: then the tasks change too. */
function landmarks(runs: Run[]): string {
  const newest = (name: string) => runs.find((run) => run.name === name);
  const agent = newest('Agent');
  return [agent?.id, agent?.run_attempt, agent && isActive(agent), newest('Release')?.id].join();
}

export function useTower() {
  const overview = useQuery({
    queryKey: ['overview'],
    queryFn: fetchOverview,
    refetchInterval: () => every(20 * MINUTE),
    staleTime: 10 * MINUTE,
    retry: false,
  });
  const live = useQuery({
    queryKey: ['runs'],
    queryFn: fetchRuns,
    refetchInterval: (query) => every(query.state.data?.some(isActive) ? LIVE : 5 * MINUTE),
    staleTime: MINUTE,
    retry: false,
  });
  const { refetch: readOverview } = overview;
  const { refetch: readRuns } = live;

  const mark = live.data && landmarks(live.data);
  const lastMark = useRef(mark);
  useEffect(() => {
    if (lastMark.current !== undefined && mark !== lastMark.current) void readOverview();
    lastMark.current = mark;
  }, [mark, readOverview]);

  const runs = useMemo(
    () => mergeRuns(overview.data?.runs ?? [], live.data ?? []),
    [overview.data, live.data],
  );
  const tasks = useMemo(
    () => (overview.data ? toTasks({ ...overview.data, runs }, REPO) : undefined),
    [overview.data, runs],
  );
  return {
    tasks,
    runs,
    agentsPaused: overview.data?.agentsPaused,
    error: overview.error ?? live.error,
    isFetching: overview.isFetching || live.isFetching,
    updatedAt: Math.max(overview.dataUpdatedAt, live.dataUpdatedAt),
    requestsLeft: requestBudget()?.remaining,
    refresh: () => void Promise.all([readOverview(), readRuns()]),
  };
}

/** The stages of one run. Read again while it runs, and once more when it has ended. */
export const useJobs = (run: Run) =>
  useQuery({
    queryKey: ['jobs', run.id, run.run_attempt, isActive(run)],
    queryFn: () => fetchJobs(run.id),
    refetchInterval: () => (isActive(run) ? every(LIVE) : false),
    staleTime: isActive(run) ? LIVE : Infinity,
    placeholderData: (before, query) => (query?.queryKey[1] === run.id ? before : undefined),
    retry: false,
  });

export const useRecord = (run: Run) =>
  useQuery({
    queryKey: ['record', run.id, run.run_attempt],
    queryFn: () => fetchRecord(run),
    enabled: run.name === 'Agent' && !isActive(run),
    staleTime: Infinity,
    retry: false,
  });
