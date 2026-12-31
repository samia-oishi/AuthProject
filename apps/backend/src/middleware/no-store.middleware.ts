import type { RequestHandler } from 'express';

/**
 * Tells the browser (and any proxy) never to save this response.
 * Without it, pressing "Back" after signing out could show a signed-in page from the cache.
 * Used on every auth and profile router.
 */
export const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};
