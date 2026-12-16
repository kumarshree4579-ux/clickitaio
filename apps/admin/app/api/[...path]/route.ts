import { NextRequest, NextResponse } from 'next/server';

function getApiUrl(): string {
  const configuredApiUrl = process.env.API_URL?.trim();
  if (!configuredApiUrl) {
    throw new Error('API_URL must be configured for the admin API proxy');
  }
  return configuredApiUrl.replace(/\/+$/, '');
}

const apiUrl = getApiUrl();
const requestHeadersToRemove = ['connection', 'content-length', 'host', 'origin', 'accept-encoding'];
const responseHeadersToRemove = ['connection', 'content-length', 'content-encoding', 'transfer-encoding'];

async function proxyRequest(request: NextRequest): Promise<NextResponse> {
  const upstreamUrl = new URL(apiUrl);
  const apiPath = request.nextUrl.pathname.slice('/api'.length);
  upstreamUrl.pathname = `${upstreamUrl.pathname.replace(/\/+$/, '')}${apiPath}`;
  upstreamUrl.search = request.nextUrl.search;

  const headers = new Headers(request.headers);
  requestHeadersToRemove.forEach(header => headers.delete(header));

  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetch(upstreamUrl, {
      method: request.method,
      headers,
      body: request.method === 'GET' || request.method === 'HEAD'
        ? undefined
        : await request.arrayBuffer(),
      cache: 'no-store',
    });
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
