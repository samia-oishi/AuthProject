import { integer, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

/**
 * Table `pending_signups`: someone filled in the sign-up form but hasn't typed the email code yet.
 * It holds everything the form sent, so the account AND its profile can be created at verify.
 * Found by the hash of the `signup_token` cookie. One row per email: a newer sign-up for the
 * same email, from any browser, replaces the older one (and its code).
 */
export const pendingSignups = pgTable(
  'pending_signups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    signupTokenHash: varchar('signup_token_hash', { length: 64 }).notNull().unique(),
    // Unique: one waiting sign-up per email. A newer sign-up overwrites it (see insertPending).
    email: varchar('email', { length: 254 }).notNull().unique(), // constraint: pending_signups_email_unique
    // Hashed BEFORE it's stored, so a plain password is never saved anywhere.
    passwordHash: text('password_hash').notNull(),
    // The profile typed at sign-up, already cleaned. Copied to `profiles` when the code is right.
    // The username is NOT unique here: it is checked again at verify, when the profile is really created.
    username: varchar('username', { length: 30 }).notNull(),
    bio: varchar('bio', { length: 280 }), // NULL = no bio
    // Wrong codes typed so far.
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
);
