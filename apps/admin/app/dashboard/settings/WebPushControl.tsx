'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '../../../lib/apiFetch';
import { enableWebPushForCurrentDevice, isNativeAdminShell, isWebPushSupported } from '../../../lib/webPush';

type PushStatus = 'checking' | 'enabled' | 'disabled' | 'unsupported';

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Could not update background notifications.';
}

export default function WebPushControl() {
  const [status, setStatus] = useState<PushStatus>('checking');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const onEnabled = () => {
      setStatus('enabled');
      setError('');
    };
    window.addEventListener('admin:webpush-enabled', onEnabled);

    void Promise.resolve().then(async () => {
      if (!isWebPushSupported()) {
        if (!cancelled) setStatus('unsupported');
        return;
      }

      try {
        if (isNativeAdminShell()) {
          if (!cancelled) setStatus(Notification.permission === 'granted' ? 'enabled' : 'disabled');
          return;
        }
        const registration = await navigator.serviceWorker.getRegistration('/');
        const subscription = await registration?.pushManager.getSubscription();
        if (subscription && Notification.permission === 'granted') {
          await enableWebPushForCurrentDevice();
        }
        if (!cancelled) setStatus(subscription && Notification.permission === 'granted' ? 'enabled' : 'disabled');
      } catch (checkError) {
        if (!cancelled) {
          setStatus('disabled');
          setError(getErrorMessage(checkError));
        }
      }
    });
    return () => {
      cancelled = true;
      window.removeEventListener('admin:webpush-enabled', onEnabled);
    };
  }, []);

  async function enable() {
    setBusy(true);
    setError('');
    try {
      const enabled = await enableWebPushForCurrentDevice();
      if (!enabled) throw new Error('Allow notifications in your browser to enable order alerts.');
      setStatus('enabled');
    } catch (enableError) {
      setError(getErrorMessage(enableError));
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setError('');
    try {
      if (isNativeAdminShell()) {
        setError('Disable notifications from your Android app settings.');
        setBusy(false);
        return;
      }
      const registration = await navigator.serviceWorker.getRegistration('/');
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        const response = await apiFetch('/notifications/web-push-subscription', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        if (!response.ok) throw new Error('Could not remove this device from order alerts.');
        await subscription.unsubscribe();
      }
      setStatus('disabled');
    } catch (disableError) {
      setError(getErrorMessage(disableError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-gray-800">
            {status === 'enabled' ? 'This device is enabled' : status === 'unsupported' ? 'Push is not supported here' : 'Enable alerts on this device'}
          </p>
          <p className="mt-1 text-xs leading-5 text-gray-500">
            If the browser blocks setup on page load, use the button below. On Android, enable sound for Chrome and this site under Android Settings &gt; Notifications; silent notifications, Do Not Disturb, or muted notification volume can suppress it. Background alerts use Android&apos;s notification sound, not the custom in-dashboard ringtone. For the custom ringtone, keep this dashboard open and tap Enable ringtone once. Also check Settings &gt; Order Alert Settings is not set to None.
          </p>
        </div>
        <button
          type="button"
          onClick={status === 'enabled' ? disable : enable}
          disabled={busy || status === 'checking' || status === 'unsupported'}
          className={`shrink-0 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            status === 'enabled'
              ? 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
              : 'bg-indigo-600 text-white hover:bg-indigo-700'
          }`}
        >
          {busy ? 'Updating...' : status === 'enabled' ? 'Disable on this device' : status === 'checking' ? 'Checking...' : status === 'unsupported' ? 'Unsupported' : 'Enable on this device'}
        </button>
      </div>
      {status === 'unsupported' && (
        <p className="text-xs text-amber-700">Use a supported browser over HTTPS. On iPhone or iPad, add Clickit Admin to your Home Screen first.</p>
      )}
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
    </div>
  );
}
