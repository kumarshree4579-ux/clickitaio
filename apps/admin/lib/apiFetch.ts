import { createApiFetch, type ApiFetchOptions } from '@ecom/shared/apiFetch';
import API from './api';
import { clearAdminSession, setAdminSessionCookies } from './auth';

function clearAdminCookies() {
  clearAdminSession();
}

function setAdminTokenCookie(token: string) {
  setAdminSessionCookies(token);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('admin:token_refreshed', { detail: { token } }));
  }
}

const _apiFetch = createApiFetch(API);

export function apiFetch(endpoint: string, options: ApiFetchOptions = {}): Promise<Response> {
  return _apiFetch(endpoint, {
    onLogout: clearAdminCookies,
    onTokenRefresh: setAdminTokenCookie,
    ...options,
  });
}
