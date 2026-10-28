import { createApiFetch, type ApiFetchOptions } from '@ecom/shared/apiFetch';
import API from './api';

function clearAdminCookies() {
  document.cookie = 'token=; path=/; max-age=0';
  document.cookie = 'refreshToken=; path=/; max-age=0';
}

function setAdminTokenCookie(token: string) {
  document.cookie = `token=${token}; path=/; SameSite=Strict; max-age=604800`;
}

const _apiFetch = createApiFetch(API);

export function apiFetch(endpoint: string, options: ApiFetchOptions = {}): Promise<Response> {
  return _apiFetch(endpoint, {
    onLogout: clearAdminCookies,
    onTokenRefresh: setAdminTokenCookie,
    ...options,
  });
}
