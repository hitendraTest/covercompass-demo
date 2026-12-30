import { ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

type Props = { href: string; look?: 'text' | 'primary' | 'secondary'; children: ReactNode };

const LOOK = {
  text: 'text-teal-800 hover:underline',
  primary: 'rounded-md bg-teal-700 px-3 py-2 text-white hover:bg-teal-800',
  secondary:
    'rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-800 hover:bg-slate-50',
};

/** A link that opens another site in a new tab. */
export function OutLink({ href, look = 'text', children }: Props) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={cn('inline-flex items-center gap-1.5 text-sm font-medium', LOOK[look])}
    >
      {children} <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
    </a>
  );
}
