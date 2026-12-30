import {
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CirclePause,
  CircleSlash,
  CircleX,
  LoaderCircle,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import type { RunState } from '@/lib/runs';

const STATE = {
  queued: { icon: CircleDashed, label: 'Pending', color: 'text-slate-500' },
  running: {
    icon: LoaderCircle,
    label: 'Running',
    color: 'text-sky-600 motion-safe:animate-spin',
  },
  approval: { icon: CirclePause, label: 'Needs approval', color: 'text-amber-600' },
  passed: { icon: CircleCheck, label: null, color: 'text-teal-600' },
  failed: { icon: CircleX, label: 'Failed', color: 'text-red-600' },
  cancelled: { icon: CircleSlash, label: 'Cancelled', color: 'text-slate-500' },
  skipped: { icon: CircleMinus, label: 'Skipped', color: 'text-slate-400' },
};

type Props = { state: RunState; withLabel?: boolean; passed?: string; className?: string };

export function StateIcon({ state, withLabel = false, passed = 'Passed', className }: Props) {
  const { icon: Icon, label, color } = STATE[state];
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      <Icon className={cn('h-4 w-4', color, className)} aria-hidden />
      <span className={withLabel ? 'text-xs font-medium text-slate-700' : 'sr-only'}>
        {label ?? passed}
      </span>
    </span>
  );
}
