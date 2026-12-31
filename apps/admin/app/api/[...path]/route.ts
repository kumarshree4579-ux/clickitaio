import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

function getApiUrl(): string {
  const configuredApiUrl = process.env.API_URL?.trim();
  if (!configuredApiUrl) {
    throw new Error('API_URL must be configured for the admin API proxy');
  }
  return configuredApiUrl.replace(/\/+$/, '');
}

const requestHeadersToRemove = ['connection', 'content-length', 'host', 'origin', 'accept-encoding'];
const responseHeadersToRemove = ['connection', 'content-length', 'content-encoding', 'transfer-encoding'];

async function proxyRequest(request: NextRequest): Promise<NextResponse> {
  let apiUrl: string;
  try {
    apiUrl = getApiUrl();
  } catch (error) {
    console.error('Admin API proxy configuration error:', error);
    return NextResponse.json({ error: 'Admin API_URL is not configured' }, { status: 500 });
  }

  const upstreamUrl = new URL(apiUrl);
  const apiPath = request.nextUrl.pathname.slice('/api'.length);
  upstreamUrl.pathname = `${upstreamUrl.pathname.replace(/\/+$/, '')}${apiPath}`;
  upstreamUrl.search = request.nextUrl.search;

  const headers = new Headers(request.headers);
  requestHeadersToRemove.forEach(header => headers.delete(header));

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD' && request.body !== null;

  let upstreamResponse: Response;
  try {
    const fetchInit: RequestInit & { duplex?: 'half' } = {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      cache: 'no-store',
    };
    if (hasBody) {
      fetchInit.duplex = 'half';
    }
    upstreamResponse = await fetch(upstreamUrl, fetchInit);
  } catch (error) {
    console.error('Admin API proxy request failed:', error);
    return NextResponse.json({ error: 'Unable to reach backend API' }, { status: 502 });
  }

  const responseHeaders = new Headers(upstreamResponse.headers);
  responseHeadersToRemove.forEach(header => responseHeaders.delete(header));

  return new NextResponse(upstreamResponse.body, {
    status: upstreamResponse.status,
    headers: responseHeaders,
  });
}

export const GET = proxyRequest;
export const POST = proxyRequest;
export const PUT = proxyRequest;
export const PATCH = proxyRequest;
export const DELETE = proxyRequest;
export const OPTIONS = proxyRequest;
export const HEAD = proxyRequest;
