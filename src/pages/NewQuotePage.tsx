import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Compass } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { createQuote } from '@/api/quotes';
import { Button } from '@/components/Button';
import { ReleaseBadge } from '@/components/ReleaseBadge';
import { DEFAULT_FLAGS, fetchFlags } from '@/lib/flags';
import { estimatePremium } from '@/lib/premium';

const schema = z.object({
  clientName: z.string().trim().min(2, 'Enter the client name'),
  coverType: z.enum(['property', 'liability', 'motor', 'cyber']),
  sumInsured: z
    .number({ invalid_type_error: 'Enter a sum insured' })
    .min(1000, 'The minimum is 1,000'),
});
type FormValues = z.infer<typeof schema>;

const field =
  'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600';

export function NewQuotePage() {
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { clientName: '', coverType: 'property', sumInsured: 250000 },
  });
  const quote = useMutation({ mutationFn: createQuote });
  const { data: flags = DEFAULT_FLAGS } = useQuery({
    queryKey: ['flags'],
    queryFn: fetchFlags,
    refetchInterval: 30_000,
  });
  const premium = estimatePremium(watch('coverType'), watch('sumInsured'));

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-200 bg-white px-6 py-4">
        <div className="flex items-center gap-2 font-semibold">
          <Compass className="h-5 w-5 text-teal-700" aria-hidden /> Cover Compass Go
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link to="/control-tower" className="text-sm text-teal-700 hover:underline">
            Control tower
          </Link>
          <Link to="/help" className="text-sm text-teal-700 hover:underline">
            Help center
          </Link>
          <Link to="/support" className="text-sm text-teal-700 hover:underline">
            Support
          </Link>
          <ReleaseBadge />
        </div>
      </header>
      <main className="mx-auto max-w-lg px-4 py-8 sm:px-6 sm:py-10">
        <h1 className="text-2xl font-semibold">New quote</h1>
        <p className="mt-2 text-slate-600">Get an indicative yearly premium in under a minute.</p>
        <form
          className="mt-6 space-y-4 rounded-lg border border-slate-200 bg-white p-4 sm:p-6"
          onSubmit={handleSubmit((values) => quote.mutate(values))}
          noValidate
        >
          <label className="block text-sm font-medium">
            Client name
            <input className={field} {...register('clientName')} />
            {errors.clientName && (
              <span className="text-sm text-red-700">{errors.clientName.message}</span>
            )}
          </label>
          <label className="block text-sm font-medium">
            Cover type
            <select className={field} {...register('coverType')}>
              <option value="property">Property</option>
              <option value="liability">Liability</option>
              <option value="motor">Motor</option>
              <option value="cyber">Cyber</option>
            </select>
          </label>
          <label className="block text-sm font-medium">
            Sum insured
            <input
              className={field}
              type="number"
              {...register('sumInsured', { valueAsNumber: true })}
            />
            {errors.sumInsured && (
              <span className="text-sm text-red-700">{errors.sumInsured.message}</span>
            )}
          </label>
          <div className="rounded-lg border border-teal-200 bg-teal-50 p-4">
            <p className="text-sm text-teal-800">Indicative yearly premium</p>
            <p className="mt-1 text-3xl font-bold text-teal-900">{premium.toLocaleString('en')}</p>
          </div>
          <Button
            type="submit"
            className="w-full"
            disabled={quote.isPending || !flags.quoteSubmission}
          >
            Request quote
          </Button>
          <div role="status" className="text-sm">
            {!flags.quoteSubmission && (
              <p className="text-amber-800">New quotes are paused. Please try again later.</p>
            )}
            {quote.isSuccess && (
              <span className="text-teal-800">Quote {quote.data.reference} received.</span>
            )}
            {quote.isError && (
              <span className="text-red-700">The quote was not sent. Try again.</span>
            )}
          </div>
        </form>
      </main>
    </div>
  );
}
