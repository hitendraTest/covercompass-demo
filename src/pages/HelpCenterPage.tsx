import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { LifeBuoy } from 'lucide-react';
import { useRef } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { sendHelpRequest } from '@/api/help';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { helpSchema, type HelpRequest } from '@/lib/help';

const field =
  'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600';

export function HelpCenterPage() {
  const website = useRef<HTMLInputElement>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<HelpRequest>({
    resolver: zodResolver(helpSchema),
    defaultValues: { contact: '', details: '' },
  });
  const help = useMutation({
    mutationFn: (values: HelpRequest) => sendHelpRequest(values, website.current?.value ?? ''),
    onSuccess: () => reset(),
  });

  return (
    <AppShell>
      <div className="mx-auto max-w-lg px-6 py-10">
        <div className="flex items-center gap-2">
          <LifeBuoy className="h-6 w-6 text-teal-700" aria-hidden />
          <h1 className="text-2xl font-semibold">Help center</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">
          Tell us how we can help and how to reach you. We will get back to you.
        </p>
        <form
          className="mt-6 space-y-4 rounded-xl border border-slate-200 bg-white p-6"
          onSubmit={handleSubmit((values) => help.mutate(values))}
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
          <div className="hidden" aria-hidden>
            <label>
              Leave this empty
              <input ref={website} type="text" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
          <Button type="submit" className="w-full" disabled={help.isPending}>
            Send help request
          </Button>
          <div role="status" className="text-sm">
            {help.isSuccess && (
              <span className="text-teal-800">
                Thanks, your help request was submitted. We will get back to you.
              </span>
            )}
            {help.isError && (
              <span className="text-red-700">
                Your help request was not sent. Try again, or{' '}
                <Link to="/support" className="underline">
                  contact support
                </Link>
                .
              </span>
            )}
          </div>
        </form>
      </div>
    </AppShell>
  );
}
