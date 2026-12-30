import { Mail, Phone } from 'lucide-react';
import { AppShell } from '@/components/AppShell';

export function SupportPage() {
  return (
    <AppShell>
      <div className="mx-auto max-w-lg px-6 py-10">
        <h1 className="text-2xl font-semibold">Support</h1>
        <p className="mt-2 text-sm text-slate-600">
          Need help with a quote? Contact the Cover Compass Go support team.
        </p>
        <section className="mt-6 space-y-4 rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold">Contact us</h2>
          <ul className="space-y-3 text-sm">
            <li className="flex items-center gap-3">
              <Mail className="h-5 w-5 text-teal-700" aria-hidden />
              <span>
                Email:{' '}
                <a className="text-teal-700 underline" href="mailto:hitenratnm@gmail.com">
                  hitenratnm@gmail.com
                </a>
              </span>
            </li>
            <li className="flex items-center gap-3">
              <Phone className="h-5 w-5 text-teal-700" aria-hidden />
              <span>
                Phone:{' '}
                <a className="text-teal-700 underline" href="tel:0123456789">
                  0123456789
                </a>
              </span>
            </li>
          </ul>
        </section>
      </div>
    </AppShell>
  );
}
