import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { errorHandler, notFoundHandler } from '@/middleware/error.middleware';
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
app.use(express.json({ limit: '10kb' })); // 2. read JSON bodies into req.body (max 10 kb)
app.use(cookieParser()); // 3. read cookies into req.cookies
// (step 4 adds loadSession and csrfProtection here)

app.use('/api', apiRouter); // our routes, all under /api

app.use(notFoundHandler); // nothing matched → 404
app.use(errorHandler); // LAST: turns every error into a JSON reply
