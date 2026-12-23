export type AppDialogRequest = {
  kind: 'alert' | 'confirm';
  message: string;
  title?: string;
  resolve: (confirmed: boolean) => void;
};

export function showAlert(message: string, title = 'Notice'): Promise<void> {
  return requestDialog({ kind: 'alert', message, title }).then(() => undefined);
}

export function showConfirm(message: string, title = 'Please confirm'): Promise<boolean> {
  return requestDialog({ kind: 'confirm', message, title });
}

function requestDialog(request: Omit<AppDialogRequest, 'resolve'>): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);

  return new Promise(resolve => {
    window.dispatchEvent(new CustomEvent<AppDialogRequest>('app:dialog', {
      detail: { ...request, resolve },
    }));
  });
}
