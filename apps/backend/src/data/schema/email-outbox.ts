import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

/** The kinds of email we send. Each one has a template in src/email/templates/. */
export const EMAIL_TEMPLATES = ['signup_otp', 'password_reset_otp', 'password_changed', 'account_deleted'] as const;
export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number];

/**
 * Table `email_outbox`: "emails waiting to be sent".
 * A request never sends email itself. It inserts a row here (in the same transaction as its other
 * writes) and the worker process sends it, retrying if the mail server is down.
 *
 * No foreign key to users on purpose: the "your account was deleted" email must still be sent
 * after the user row is gone.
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
      sql`${t.template} in ('signup_otp', 'password_reset_otp', 'password_changed', 'account_deleted')`,
    ),
    check('email_outbox_status_check', sql`${t.status} in ('pending', 'processing', 'sent', 'failed')`),
    index('email_outbox_due_idx').on(t.status, t.nextAttemptAt),
    index('email_outbox_recipient_idx').on(t.toEmail, t.template, t.createdAt),
  ],
);
