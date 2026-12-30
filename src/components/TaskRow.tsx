import { ChevronRight } from 'lucide-react';
import { StageBadge } from '@/components/StageBadge';
import { StateIcon } from '@/components/StateIcon';
import { cn } from '@/lib/cn';
import { journeyOf, type Kind, type Task } from '@/lib/tasks';
import { formatDate } from '@/lib/time';

const KIND: Record<Kind, string> = {
  ticket: 'Ticket',
  dependency: 'Package update',
  change: 'Team change',
};

type Props = { task: Task; selected: boolean; onSelect: () => void };

export function TaskRow({ task, selected, onSelect }: Props) {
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
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-medium">{task.title}</span>
          <span className="mt-0.5 block text-xs text-slate-500">
            {KIND[task.kind]} #{task.ticket?.number ?? task.pull?.number}, updated{' '}
            {formatDate(task.updatedAt)}
          </span>
        </span>
        <span className="hidden gap-1 xl:flex" aria-hidden>
          {journeyOf(task).map((step) => (
            <span key={step.label} title={step.label}>
              <StateIcon state={step.state} />
            </span>
          ))}
        </span>
        <StageBadge stage={task.stage} />
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
      </button>
    </li>
  );
}
