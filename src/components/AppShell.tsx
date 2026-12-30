import { Compass, FilePlus2, Gauge, LifeBuoy, Phone } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ReleaseBadge } from '@/components/ReleaseBadge';
import { cn } from '@/lib/cn';

const LINKS = [
  { to: '/', label: 'New quote', icon: FilePlus2 },
  { to: '/control-tower', label: 'Control tower', icon: Gauge },
  { to: '/help', label: 'Help center', icon: LifeBuoy },
  { to: '/support', label: 'Support', icon: Phone },
];

/** The frame around every page: a side bar on a wide screen, a top bar on a phone. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 lg:grid lg:grid-cols-[13.5rem_minmax(0,1fr)]">
      <header className="bg-slate-900 text-slate-300 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:p-3">
        <div className="flex items-center justify-between px-4 py-3 lg:px-2">
          <Link
            to="/"
            className="flex items-center gap-2 whitespace-nowrap font-semibold text-white lg:text-[0.95rem]"
          >
            <Compass className="h-5 w-5 text-teal-400" aria-hidden /> Cover Compass Go
          </Link>
          <span className="lg:hidden">
            <ReleaseBadge />
          </span>
        </div>
        <nav
          aria-label="Main"
          className="flex overflow-x-auto px-1.5 pb-2 sm:gap-1 lg:mt-4 lg:flex-col lg:px-0"
        >
          {LINKS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end
              className={({ isActive }) =>
                cn(
                  'flex shrink-0 items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-400',
                  isActive ? 'bg-slate-700 text-white' : 'hover:bg-slate-800 hover:text-white',
                )
              }
            >
              <Icon className="hidden h-4 w-4 sm:block" aria-hidden /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto hidden px-3 py-2 lg:block">
          <ReleaseBadge />
        </div>
      </header>
      <main className="min-w-0">{children}</main>
    </div>
  );
}
