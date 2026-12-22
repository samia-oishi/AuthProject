import { z } from 'zod';

/**
 * WHAT THIS FILE DOES
 * Node puts everything from apps/backend/.env into `process.env` (because our npm scripts use
 * `tsx --env-file=.env`). But process.env values are all plain strings and might be missing.
 *
 * Here we describe what we EXPECT with a zod schema, check it once when the server starts,
 * and export a typed `env` object. If something is wrong, the server stops immediately with
 * a clear message, instead of crashing later in a confusing way.
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // z.coerce.number() turns the string "4000" into the number 4000
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.url(),
  FRONTEND_ORIGIN: z.url(),
  // z.stringbool() turns "true"/"false" (also "1"/"0", "yes"/"no") into true/false
  COOKIE_SECURE: z.stringbool().default(true),
  // .min(32): a short secret is easy to guess, so we refuse to start with one
  CSRF_HMAC_KEY: z.string().min(32, 'must be at least 32 characters — generate one (see .env.example)'),
  OTP_PEPPER: z.string().min(32, 'must be at least 32 characters — generate one (see .env.example)'),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive(),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  MAIL_FROM: z.string().min(1),
  HIBP_ENABLED: z.stringbool().default(true),
  RATE_LIMIT_MULTIPLIER: z.coerce.number().positive().default(1),
  RUN_WORKER_IN_PROCESS: z.stringbool().default(false),
});

const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ apps/backend/.env is missing something or has a wrong value:\n');
  console.error(z.prettifyError(parsed.error));
  process.exit(1); // stop the program (1 = "ended with an error")
}

/** Use this everywhere instead of process.env. It's typed: env.PORT is a number. */
export const env = parsed.data;
