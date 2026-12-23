import { index, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { pendingSignups } from './pending-signups';

/**
 * Table `otp_codes`: the 6-digit codes emailed during sign-up. A "resend" adds a new row;
 * only the NEWEST row for a pending sign-up is accepted.
 */
export const otpCodes = pgTable(
  'otp_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    pendingSignupId: uuid('pending_signup_id')
      .notNull()
      .references(() => pendingSignups.id, { onDelete: 'cascade' }),
    // HMAC of the code (see crypto.utils.ts) — never the code itself.
    codeHash: varchar('code_hash', { length: 64 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('otp_codes_pending_signup_id_idx').on(t.pendingSignupId)],
);
