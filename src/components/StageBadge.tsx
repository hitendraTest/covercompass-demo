import { cn } from '@/lib/cn';
import type { Stage } from '@/lib/tasks';

const STAGE: Record<Stage, { label: string; style: string }> = {
  waiting: { label: 'Pending', style: 'bg-slate-200 text-slate-800' },
  working: { label: 'Agent running', style: 'bg-sky-100 text-sky-900' },
  stopped: { label: 'Agent failed', style: 'bg-red-100 text-red-900' },
  review: { label: 'To review', style: 'bg-amber-100 text-amber-900' },
  done: { label: 'Done', style: 'bg-teal-100 text-teal-900' },
  closed: { label: 'Not merged', style: 'bg-slate-100 text-slate-600' },
};

export function StageBadge({ stage }: { stage: Stage }) {
  const { label, style } = STAGE[stage];
  return (
    <span className={cn('whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium', style)}>
      {label}
    </span>
  );
}
