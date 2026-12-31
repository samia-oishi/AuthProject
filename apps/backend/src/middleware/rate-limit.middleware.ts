import type { Request, Response } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { env } from '@/config/env';
import { ERROR_CODES } from '@repo/schema-types/constants/error-codes';
import { MESSAGES } from '@repo/schema-types/constants/messages';

/**
 * Makes a rate limiter: "at most `limit` requests per `windowMs` for the same key".
 * Over the limit → 429 { error: { code: 'RATE_LIMITED', message, retryAfter } } + a Retry-After header.
 *
 *   name   – a label, so two limiters never share counters
 *   key    – WHAT to count per. Default: the IP address. You can count per email, per token, per user…
 *
 * The counters live in memory: fine for one server on your laptop. They reset when the server
 * restarts. (With several servers in production you'd keep them in Redis or Postgres instead.)
 */
export function createLimiter(opts: {
  name: string;
  windowMs: number;
  limit: number;
  key?: (req: Request, res: Response) => string | undefined;
}) {
  return rateLimit({
    windowMs: opts.windowMs,
    limit: Math.ceil(opts.limit * env.RATE_LIMIT_MULTIPLIER),
    standardHeaders: 'draft-8', // adds a RateLimit header that tells the client how many tries are left
    legacyHeaders: false,
    // ipKeyGenerator groups IPv6 addresses by network, so one person can't dodge the limit by
    // switching between the billions of IPv6 addresses they own.
    keyGenerator: (req, res) => `${opts.name}:${opts.key?.(req, res) ?? ipKeyGenerator(req.ip ?? 'unknown')}`,
    handler: (req, res) => {
      // express-rate-limit stores its counters on req.rateLimit (TypeScript doesn't know about it, hence the cast).
      const resetTime = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit?.resetTime;
      const retryAfter = resetTime
        ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
        : Math.ceil(opts.windowMs / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({ error: { code: ERROR_CODES.RATE_LIMITED, message: MESSAGES.RATE_LIMITED, retryAfter } });
    },
  });
}
