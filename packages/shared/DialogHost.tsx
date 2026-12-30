'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { AppDialogRequest } from './dialog';

export default function DialogHost({ children }: { children: ReactNode }) {
  const [dialogs, setDialogs] = useState<AppDialogRequest[]>([]);
  const dialog = dialogs[0] ?? null;

  useEffect(() => {
    function onDialog(event: Event) {
      const request = (event as CustomEvent<AppDialogRequest>).detail;
      setDialogs(queue => [...queue, request]);
    }
    window.addEventListener('app:dialog', onDialog);
    return () => window.removeEventListener('app:dialog', onDialog);
  }, []);

  function close(confirmed: boolean) {
    dialog?.resolve(confirmed);
    setDialogs(queue => queue.slice(1));
  }

  const dialogOverlay = dialog
    ? (
        <div
          className="fixed inset-0 flex items-center justify-center bg-gray-950/45 p-4 backdrop-blur-sm"
          style={{ zIndex: 2147483647 }}
          onMouseDown={event => {
            if (event.target === event.currentTarget && dialog.kind === 'confirm') close(false);
          }}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="app-dialog-title"
            aria-describedby="app-dialog-message"
            className="w-full max-w-sm rounded-3xl border border-white/70 bg-white p-5 shadow-2xl sm:p-6"
          >
            <div className="mb-4 flex items-start gap-3">
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-lg ${
                dialog.kind === 'confirm' ? 'bg-amber-50 text-amber-600' : 'bg-primary-light text-primary'
              }`}>
                {dialog.kind === 'confirm' ? '!' : 'i'}
              </div>
              <div className="pt-0.5">
                <h2 id="app-dialog-title" className="text-base font-bold text-gray-900">{dialog.title}</h2>
                <p id="app-dialog-message" className="mt-1.5 whitespace-pre-line text-sm leading-6 text-gray-600">{dialog.message}</p>
              </div>
            </div>
            <div className="flex gap-2">
              {dialog.kind === 'confirm' && (
                <button
                  type="button"
                  onClick={() => close(false)}
                  className="flex-1 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                autoFocus
                onClick={() => close(true)}
                className={`flex-1 rounded-xl px-4 py-3 text-sm font-bold text-white shadow-sm ${
                  dialog.title?.toLowerCase().includes('delete')
                    ? 'bg-red-500 hover:bg-red-600'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {dialog.kind === 'confirm' ? 'Continue' : 'Got it'}
              </button>
            </div>
          </section>
        </div>
      )
    : null;

  return (
    <>
      {children}
      {dialogOverlay && typeof document !== 'undefined'
        ? createPortal(dialogOverlay, document.body)
        : null}
    </>
  );
}
