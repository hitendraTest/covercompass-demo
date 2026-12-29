import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Compass, LifeBuoy } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { Button } from '@/components/Button';
import { ReleaseBadge } from '@/components/ReleaseBadge';
import { helpSchema, type HelpRequest } from '@/lib/help';

const field = 'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm';

export function HelpCenterPage() {
  const [submitted, setSubmitted] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<HelpRequest>({
    resolver: zodResolver(helpSchema),
    defaultValues: { contact: '', details: '' },
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
        <Link to="/" className="flex items-center gap-2 font-semibold text-slate-900">
          <Compass className="h-5 w-5 text-teal-700" aria-hidden /> Cover Compass Go
        </Link>
        <ReleaseBadge />
      </header>
      <main className="mx-auto max-w-lg px-6 py-10">
        <Link
          to="/"
          className="inline-flex items-center gap-1 text-sm font-medium text-teal-800 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden /> Back to quotes
        </Link>
        <div className="mt-4 flex items-center gap-2">
          <LifeBuoy className="h-6 w-6 text-teal-700" aria-hidden />
          <h1 className="text-2xl font-semibold">Help center</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">
          Tell us how we can help and how to reach you. We will get back to you.
        </p>
        <form
          className="mt-6 space-y-4 rounded-lg border border-slate-200 bg-white p-6"
          onSubmit={handleSubmit(() => {
            setSubmitted(true);
            reset();
          })}
          noValidate
        >
          <label className="block text-sm font-medium">
            Email or phone number
            <input
              className={field}
              type="text"
              autoComplete="email"
              aria-invalid={Boolean(errors.contact)}
              {...register('contact')}
            />
            {errors.contact && (
              <span className="text-sm text-red-700">{errors.contact.message}</span>
            )}
          </label>
          <label className="block text-sm font-medium">
            How can we help?
            <textarea
              className={field}
              rows={5}
              aria-invalid={Boolean(errors.details)}
              {...register('details')}
            />
            {errors.details && (
              <span className="text-sm text-red-700">{errors.details.message}</span>
            )}
          </label>
          <Button type="submit">Send help request</Button>
          <div role="status" className="text-sm">
            {submitted && (
              <span className="text-teal-800">
                Thanks, your help request was submitted. We will get back to you.
              </span>
            )}
          </div>
        </form>
      </main>
    </div>
  );
}
