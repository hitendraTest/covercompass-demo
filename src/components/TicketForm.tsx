import { zodResolver } from '@hookform/resolvers/zod';
import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { REPO } from '@/api/github';
import { Button } from '@/components/Button';
import { newTicketUrl, ticketSchema, type Ticket } from '@/lib/ticket';

const field =
  'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-normal focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600';

/** `onReturn` runs once, when the person comes back from GitHub. */
export function TicketForm({ onReturn }: { onReturn: () => void }) {
  const [openedUrl, setOpenedUrl] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Ticket>({
    resolver: zodResolver(ticketSchema),
    defaultValues: { title: '', details: '', doneWhen: '', startAgent: true },
  });

  const open = (ticket: Ticket) => {
    const url = newTicketUrl(ticket, REPO);
    window.open(url, '_blank', 'noopener');
    window.addEventListener('focus', onReturn, { once: true });
    setOpenedUrl(url);
  };

  if (openedUrl)
    return (
      <div role="status" className="mt-4 space-y-4 text-sm">
        <p>
          Your ticket is filled in on GitHub, in a new tab. <strong>Press Create there</strong> to
          finish. It appears in the list when you come back.
        </p>
        <a
          href={openedUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-medium text-teal-800 underline"
        >
          Open it again <ExternalLink className="h-4 w-4" aria-hidden />
        </a>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setOpenedUrl(null)}>
            Edit
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              reset();
              setOpenedUrl(null);
            }}
          >
            Write another
          </Button>
        </div>
      </div>
    );

  return (
    <form className="mt-4 space-y-4" onSubmit={handleSubmit(open)} noValidate>
      <label className="block text-sm font-medium">
        Title
        <input className={field} aria-invalid={Boolean(errors.title)} {...register('title')} />
        {errors.title && <span className="text-sm text-red-700">{errors.title.message}</span>}
      </label>
      <label className="block text-sm font-medium">
        What should change?
        <textarea
          className={field}
          rows={5}
          aria-invalid={Boolean(errors.details)}
          {...register('details')}
        />
        {errors.details && <span className="text-sm text-red-700">{errors.details.message}</span>}
      </label>
      <label className="block text-sm font-medium">
        It is done when… <span className="font-normal text-slate-500">(optional)</span>
        <textarea className={field} rows={2} {...register('doneWhen')} />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 accent-teal-700"
          {...register('startAgent')}
        />
        <span>
          Start the coding agent
          <span className="block text-slate-500">Needs write access to the repository.</span>
        </span>
      </label>
      <Button type="submit" className="w-full">
        Continue on GitHub <ExternalLink className="h-4 w-4" aria-hidden />
      </Button>
      <p className="text-xs text-slate-500">
        Tickets are public. Leave out personal and client details.
      </p>
    </form>
  );
}
