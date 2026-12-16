'use client';

import { useEffect } from 'react';
import { enableWebPushForCurrentDevice, isWebPushSupported } from '../../lib/webPush';

export default function WebPushEnrollmentOnLoad() {
  useEffect(() => {
    if (!localStorage.getItem('token') || !isWebPushSupported()) return;

    const attemptKey = 'clickit:web-push-onload-attempted';
    if (sessionStorage.getItem(attemptKey)) return;
    sessionStorage.setItem(attemptKey, 'true');

    void enableWebPushForCurrentDevice()
      .then(enabled => {
        if (enabled) window.dispatchEvent(new Event('admin:webpush-enabled'));
      })
      .catch(error => {
        console.error('Automatic background order alert setup failed:', error);
      });
  }, []);

  return null;
}
