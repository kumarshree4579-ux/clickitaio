'use client';

import { useEffect } from 'react';
import { enableWebPushForCurrentDevice, isWebPushSupported } from '../../lib/webPush';
import { getStoredAdminUser } from '../../lib/auth';

export default function WebPushEnrollmentOnLoad() {
  useEffect(() => {
    const user = getStoredAdminUser();
    if (!localStorage.getItem('token') || !user || !['super_admin', 'order_manager'].includes(user.role)) return;
    if (!isWebPushSupported()) return;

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
