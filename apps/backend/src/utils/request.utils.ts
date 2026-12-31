import type { Request } from 'express';

/** The visitor's IP address (correct even behind the Next.js proxy, thanks to 'trust proxy' in app.ts). */
export function getClientIp(req: Request): string | null {
  return req.ip?.slice(0, 45) ?? null;
}

/** What the browser says about itself, e.g. "Mozilla/5.0 (X11; Linux x86_64) … Firefox/140.0". */
export function getUserAgent(req: Request): string | null {
  return req.get('user-agent')?.slice(0, 512) ?? null;
}

/** Reads one cookie as a string (or undefined if it's missing or not a string). */
export function getCookie(req: Request, name: string): string | undefined {
  const value: unknown = req.cookies?.[name];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
