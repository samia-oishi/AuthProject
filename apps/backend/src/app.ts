import cookieParser from 'cookie-parser';
import cors from 'cors';
import { sql } from 'drizzle-orm';
import express from 'express';
import helmet from 'helmet';
import { env } from '@/config/env';
import { db } from '@/data/db';
import { csrfProtection } from '@/middleware/csrf.middleware';
import { errorHandler, notFoundHandler } from '@/middleware/error.middleware';
import { loadSession } from '@/middleware/session.middleware';
import { apiRouter } from '@/routes';

/**
 * Builds the Express app. Every request passes through these app.use(...) lines
 * from top to bottom, so THE ORDER MATTERS.
 */
export const app = express();

// Don't advertise "X-Powered-By: Express" (it helps attackers pick exploits).
app.disable('x-powered-by');

// Requests reach us through the Next.js server on the same machine (127.0.0.1), which adds an
// X-Forwarded-For header with the real browser IP. 'loopback' = trust that header only when
// the request comes from this machine. Result: req.ip is the real visitor's IP.
app.set('trust proxy', 'loopback');

app.use(helmet()); // 1. safe default security headers
app.use(cors({ origin: env.FRONTEND_ORIGIN, credentials: true })); // 2. only our own website may call us from a browser, with cookies
app.use(express.json({ limit: '10kb' })); // 3. read JSON bodies into req.body (max 10 kb)
app.use(cookieParser()); // 4. read cookies into req.cookies
app.use(loadSession); // 5. who is this? → res.locals.session / res.locals.user
app.use(csrfProtection); // 6. POST/PATCH/DELETE: foreign Origin → 403; with a session, a valid X-CSRF-Token too

app.use('/api', apiRouter); // 7. our addresses: see routes.ts

// GET /api/health → is the API up, and can it reach the database?
// If the database is down, the query throws and errorHandler answers 503.
app.get('/api/health', async (_req, res) => {
  await db.execute(sql`select 1`); // the smallest possible query: "are you there?"
  res.json({ status: 'ok' });
});

app.use(notFoundHandler); // 8. nothing matched → 404
app.use(errorHandler); // 9. LAST: turns every error into a JSON reply
