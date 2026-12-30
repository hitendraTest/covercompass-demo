import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { TicketForm } from '@/components/TicketForm';

type Props = { open: boolean; onClose: () => void; onReturn: () => void };

/** The form stays in the page when the window closes, so half-written text is not lost. */
export function TicketDialog({ open, onClose, onReturn }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="new-task"
      className="w-[calc(100%-2rem)] max-w-lg rounded-xl p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/60 sm:p-6"
    >
      <div className="flex items-center justify-between">
        <h2 id="new-task" className="text-lg font-semibold">
          New task
        </h2>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <TicketForm onReturn={onReturn} />
    </dialog>
  );
}
