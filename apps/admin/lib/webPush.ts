import { createWebPushClient, hasActiveWebPushSubscription, isWebPushSupported } from '@ecom/shared/webPush';
import { apiFetch } from './apiFetch';

export { hasActiveWebPushSubscription, isWebPushSupported };
export const enableWebPushForCurrentDevice = createWebPushClient(apiFetch);
