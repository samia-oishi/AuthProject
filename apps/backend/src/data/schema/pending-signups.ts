import { index, integer, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

/**
 * Table `pending_signups`: someone filled in the sign-up form but hasn't typed the email code yet.
 * Found by the hash of the `signup_token` cookie — NOT by email. So if an attacker signs up with
 * your email, they get their own separate row and can't touch yours.
 */
export const pendingSignups = pgTable(
  'pending_signups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    signupTokenHash: varchar('signup_token_hash', { length: 64 }).notNull().unique(),
    // NOT unique: several browsers may be signing up with the same email at the same time.
    email: varchar('email', { length: 254 }).notNull(),
    // Hashed BEFORE it's stored, so a plain password is never saved anywhere.
    passwordHash: text('password_hash').notNull(),
    // Wrong codes typed so far.
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('pending_signups_email_idx').on(t.email)],
);
