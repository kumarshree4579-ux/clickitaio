import { createWebPushClient, hasActiveWebPushSubscription, isNativeAdminShell, isWebPushSupported } from '@ecom/shared/webPush';
import { apiFetch } from './apiFetch';

export { hasActiveWebPushSubscription, isNativeAdminShell, isWebPushSupported };
export const enableWebPushForCurrentDevice = createWebPushClient(apiFetch);
