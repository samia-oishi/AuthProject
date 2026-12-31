import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

/**
 * Every table of the database, in one place:
 *   users · sessions · pending_signups · otp_codes · profiles · email_outbox
 * After changing a table, run `npm run db:generate -w backend` to make the SQL migration.
 */

/**
 * Table `users`: one row per VERIFIED account.
 * (A row only appears here after the email code was confirmed — until then it's a pending_signups row.)
 *
 * Left side  = the name we use in TypeScript (camelCase).
 * In quotes  = the real column name in Postgres (snake_case).
 */
export const users = pgTable(
  'users',
  {
    // uuid = a random ID like "3f0c2b9e-…". defaultRandom() lets Postgres create it.
    id: uuid('id').primaryKey().defaultRandom(),
    // 254 = the longest valid email address. .unique() creates the constraint "users_email_unique".
    email: varchar('email', { length: 254 }).notNull().unique(),
    // The argon2id hash of the password — NEVER the password itself.
    passwordHash: text('password_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    // $onUpdate: Drizzle sets this to "now" whenever it updates the row.
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  // Table-level rules. This CHECK makes Postgres itself refuse an email with capital letters,
  // so "Alice@x.com" and "alice@x.com" can never become two accounts.
  (t) => [check('users_email_lowercase', sql`${t.email} = lower(${t.email})`)],
);

/**
 * Table `sessions`: one row per signed-in browser.
 * The browser keeps a random ID in the `sid` cookie. We store only its SHA-256 hash, so someone
 * who reads this table still can't use the sessions. Deleting a row = signing that browser out.
 */
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // SHA-256 written in hex is always 64 characters.
    sessionIdHash: varchar('session_id_hash', { length: 64 }).notNull().unique(),
    // references(...) = foreign key. onDelete 'cascade': deleting a user deletes their sessions too.
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // Secret used to make this session's CSRF token. A new one on every sign-in.
    csrfSecret: text('csrf_secret').notNull(),
    // Absolute end (12 h after sign-in): after this the session is dead no matter what.
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    // Last time this browser made a request. Too long ago → idle timeout.
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    // 45 characters = the longest way to write an IPv6 address.
    ip: varchar('ip', { length: 45 }),
    // The browser's description of itself. We cut it to 512 characters.
    userAgent: varchar('user_agent', { length: 512 }),
  },
  // Indexes make lookups by these columns fast ("all sessions of user X", "all expired sessions").
  (t) => [index('sessions_user_id_idx').on(t.userId), index('sessions_expires_at_idx').on(t.expiresAt)],
);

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
    // Unique: one waiting sign-up per email. A newer sign-up overwrites it (see sign-up.service.ts).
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

/**
 * Table `otp_codes`: the 6-digit code emailed during sign-up. One per pending sign-up (the UNIQUE rule):
 * signing up again replaces the pending sign-up, and its old code is deleted before the new one is saved.
 */
export const otpCodes = pgTable('otp_codes', {
  id: uuid('id').primaryKey().defaultRandom(),
  pendingSignupId: uuid('pending_signup_id')
    .notNull()
    .unique()
    .references(() => pendingSignups.id, { onDelete: 'cascade' }),
  // HMAC of the code (see security.utils.ts) — never the code itself.
  codeHash: varchar('code_hash', { length: 64 }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Table `profiles`: the public face of a user (username, bio).
 * One profile per user: user_id is the PRIMARY KEY, so a second one is impossible.
 * It is created together with the account, at verify, from the fields typed at sign-up.
 */
export const profiles = pgTable(
  'profiles',
  {
    userId: uuid('user_id')
      .primaryKey() // constraint name: profiles_pkey
      .references(() => users.id, { onDelete: 'cascade' }),
    username: varchar('username', { length: 30 }).notNull().unique(), // constraint: profiles_username_unique
    bio: varchar('bio', { length: 280 }), // NULL = no bio
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  // ~ is Postgres "matches this pattern": only a-z, 0-9 and _, 3 to 30 characters.
  (t) => [check('profiles_username_format', sql`${t.username} ~ '^[a-z0-9_]{3,30}$'`)],
);

/** The kinds of email we send. Each one has a template in src/utils/email.utils.ts. */
export const EMAIL_TEMPLATES = ['signup_otp'] as const;
export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number];

/**
 * Table `email_outbox`: "emails waiting to be sent".
 * A request never sends email itself. It inserts a row here (in the same transaction as its other
 * writes) and the worker process sends it, retrying if the mail server is down.
 *
 * No foreign key to users on purpose: a sign-up code goes to an email address that has no
 * account yet.
 */
export const emailOutbox = pgTable(
  'email_outbox',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    toEmail: varchar('to_email', { length: 254 }).notNull(),
    template: varchar('template', { length: 40 }).$type<EmailTemplate>().notNull(),
    // jsonb = a JSON object stored in Postgres, e.g. { "code": "123456", "expiresAt": "…" }.
    // Wiped to {} after sending, so the code doesn't stay in the database.
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    status: varchar('status', { length: 20 })
      .$type<'pending' | 'processing' | 'sent' | 'failed'>()
      .notNull()
      .default('pending'),
    attempts: integer('attempts').notNull().default(0),
    // The worker only picks rows whose time has come (used for "retry later").
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    // When a worker took this row. Used to spot a worker that crashed mid-send.
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    lastError: text('last_error'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'email_outbox_template_check',
      sql`${t.template} in ('signup_otp')`,
    ),
    check('email_outbox_status_check', sql`${t.status} in ('pending', 'processing', 'sent', 'failed')`),
    index('email_outbox_due_idx').on(t.status, t.nextAttemptAt),
    index('email_outbox_recipient_idx').on(t.toEmail, t.template, t.createdAt),
  ],
);
