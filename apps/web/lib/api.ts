function getApiBaseUrl(): string {
  if (typeof window !== 'undefined') return '/api';

  const apiUrl = process.env.API_URL?.trim();
  if (!apiUrl) {
    throw new Error('API_URL must be configured for server-side storefront API requests');
  }
  return apiUrl.replace(/\/+$/, '');
}

const API = getApiBaseUrl();

export default API;
