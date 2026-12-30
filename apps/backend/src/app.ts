import cookieParser from 'cookie-parser';
import { sql } from 'drizzle-orm';
import express from 'express';
import helmet from 'helmet';
import { db } from '@/shared/database/db';
import profileRoutes from '@/modules/profile/profile.routes';
import signinRoutes from '@/modules/signin/signin.routes';
import signupRoutes from '@/modules/signup/signup.routes';
import { csrfProtection } from '@/modules/signin/csrf.middleware';
import { errorHandler, notFoundHandler } from '@/shared/middleware/error.middleware';
import { loadSession } from '@/modules/signin/session.middleware';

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
app.use(express.json({ limit: '10kb' })); // 2. read JSON bodies into req.body (max 10 kb)
app.use(cookieParser()); // 3. read cookies into req.cookies
app.use(loadSession); // 4. who is this? → res.locals.session / res.locals.user
app.use(csrfProtection); // 5. POST/PATCH/DELETE: foreign Origin → 403; with a session, a valid X-CSRF-Token too

// 6. Our addresses. The first part is here, the rest is in the feature's routes file:
//    '/api/auth' here + router.post('/signup') there = POST /api/auth/signup
app.use('/api/auth', signinRoutes); // GET /session · POST /signin · POST /signout
app.use('/api/auth', signupRoutes); // POST /signup · POST /verify-email
app.use('/api/profile', profileRoutes); // GET / · PATCH /

// GET /api/health → is the API up, and can it reach the database?
// If the database is down, the query throws and errorHandler answers 503.
app.get('/api/health', async (_req, res) => {
  await db.execute(sql`select 1`); // the smallest possible query: "are you there?"
  res.json({ status: 'ok' });
});

app.use(notFoundHandler); // 7. nothing matched → 404
app.use(errorHandler); // 8. LAST: turns every error into a JSON reply
