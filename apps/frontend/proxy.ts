import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE_NAMES } from '@repo/contracts/constants/variables';
import type { SessionInfoResponse } from '@repo/contracts/signin/session-info.types';
import { GUEST_ONLY_ROUTES, PROTECTED_ROUTES, ROUTES } from '@/shared/routes';

const BACKEND_URL = process.env.BACKEND_URL ?? 'http://localhost:4000';

/**
 * The page guard. Next.js runs this on the server BEFORE it renders the pages listed in
 * `config.matcher` below (it was called "middleware" before Next.js 16).
 *
 *   visitor  opens /profile                → /signin?returnTo=%2Fprofile
 *   expired  session opens /profile        → /signin?expired=1&returnTo=%2Fprofile
 *   signed-in user opens /signin, /signup… → /
 *   backend down while opening /profile   → the "try again" page, status 503
 *
 * This only decides which PAGE to show. It is not the real lock: the API checks the session on
 * every request (requireAuth), so even if this were skipped, no private data would leak.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isProtected = PROTECTED_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
  const isGuestOnly = GUEST_ONLY_ROUTES.includes(pathname);
  const hasSessionCookie = request.cookies.has(COOKIE_NAMES.SESSION);

  // No sid cookie at all: certainly a visitor. No need to ask the backend.
  if (!hasSessionCookie) {
    return isProtected ? redirectToSignIn(request, false) : NextResponse.next();
  }

  // There is a sid cookie, but it may be expired or revoked: ask the backend.
  const session = await fetchSession(request);

  if (session === 'unavailable') {
    // Private page: show "try again" (the URL stays /profile, so Try again reloads it).
    // Guest page: let it load; its form will show the error if the API is still down.
    return isProtected ? serviceUnavailablePage(request) : NextResponse.next();
  }

  if (isProtected && session === 'guest') {
    // The cookie is there but the session is over: say so, and throw the dead cookie away.
    const response = redirectToSignIn(request, true);
    response.cookies.delete(COOKIE_NAMES.SESSION);
    return response;
  }

  if (isGuestOnly && session !== 'guest') {
    return NextResponse.redirect(new URL(ROUTES.HOME, request.url));
  }

  return NextResponse.next();
}

/** Asks Express "who is this?", passing the browser's cookies along. 401 = the session is over. */
async function fetchSession(request: NextRequest): Promise<SessionInfoResponse | 'guest' | 'unavailable'> {
  try {
    const response = await fetch(`${BACKEND_URL}/api/auth/session`, {
      headers: { cookie: request.headers.get('cookie') ?? '' },
      cache: 'no-store',
      signal: AbortSignal.timeout(3000), // don't hang the page if the API is stuck
    });
    if (response.status === 401) return 'guest';
    if (!response.ok) return 'unavailable';
    return (await response.json()) as SessionInfoResponse;
  } catch {
    return 'unavailable'; // the API isn't running
  }
}

/**
 * The "try again" page, sent with status 503. We fetch it and send it ourselves, because
 * NextResponse.rewrite() loses the 503 on the production site: Next.js serves its ready-made
 * copy of the page with status 200.
 */
async function serviceUnavailablePage(request: NextRequest) {
  const page = await fetch(new URL(ROUTES.SERVICE_UNAVAILABLE, request.url));
  return new NextResponse(page.body, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/** /signin?returnTo=<the page they wanted>, plus &expired=1 when their session ended. */
function redirectToSignIn(request: NextRequest, expired: boolean) {
  const url = new URL(ROUTES.SIGN_IN, request.url);
  if (expired) url.searchParams.set('expired', '1');
  url.searchParams.set('returnTo', request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(url);
}

/** Run the guard only on these pages: never on /api, images or Next.js's own files. */
export const config = {
  matcher: ['/profile/:path*', '/signin', '/signup'],
};
