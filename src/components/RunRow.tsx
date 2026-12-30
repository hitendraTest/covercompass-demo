import { ChevronRight } from 'lucide-react';
import { StateIcon } from '@/components/StateIcon';
import { cn } from '@/lib/cn';
import { duration, isActive, processName, stateOf, type Run } from '@/lib/runs';
import { formatDate } from '@/lib/time';
import { useNow } from '@/lib/useNow';

type Props = { run: Run; selected: boolean; onSelect: () => void };

export function RunRow({ run, selected, onSelect }: Props) {
  const active = isActive(run);
  const now = useNow(active);
  return (
    <li>
      <button
        type="button"
        aria-current={selected || undefined}
        onClick={onSelect}
        className={cn(
          'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-600',
          selected ? 'bg-teal-50' : 'hover:bg-slate-50',
        )}
      >
        <StateIcon state={stateOf(run)} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{processName(run)}</span>
          <span className="block truncate text-xs text-slate-500">{run.display_title}</span>
        </span>
        <span className="shrink-0 text-right text-xs tabular-nums text-slate-500">
          <span className="block font-medium text-slate-700">
            {duration(run.run_started_at, active ? null : run.updated_at, now)}
          </span>
          <span className="hidden sm:block">{formatDate(run.run_started_at)}</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
      </button>
    </li>
  );
}
