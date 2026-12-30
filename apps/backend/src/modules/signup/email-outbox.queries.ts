import { and, count, eq, gt, sql } from 'drizzle-orm';
import { OUTBOX } from '@repo/contracts/constants/variables';
import { db, type DbOrTx } from '@/shared/database/db';
import { emailOutbox, type EmailTemplate } from '@/shared/database/schema';

/**
 * Queue an email. ALWAYS pass the `tx` of the transaction that caused it: then the email exists
 * only if everything else was saved too (and is gone if the transaction rolled back).
 */
export async function enqueueEmail(
  tx: DbOrTx,
  input: { to: string; template: EmailTemplate; payload?: Record<string, unknown> },
): Promise<void> {
  await tx.insert(emailOutbox).values({ toEmail: input.to, template: input.template, payload: input.payload ?? {} });
}

/** Board: "max 3 code emails per hour". Counts queued rows, so an email still waiting counts too. */
export async function countRecentEmails(to: string, template: EmailTemplate, withinMs: number): Promise<number> {
  const since = new Date(Date.now() - withinMs);
  const [row] = await db
    .select({ value: count() })
    .from(emailOutbox)
    .where(and(eq(emailOutbox.toEmail, to), eq(emailOutbox.template, template), gt(emailOutbox.createdAt, since)));
  return row?.value ?? 0;
}

/** The oldest of those recent emails (to tell the user how long to wait). */
export async function oldestRecentEmailAt(to: string, template: EmailTemplate, withinMs: number): Promise<Date | undefined> {
  const since = new Date(Date.now() - withinMs);
  const [row] = await db
    .select({ createdAt: emailOutbox.createdAt })
    .from(emailOutbox)
    .where(and(eq(emailOutbox.toEmail, to), eq(emailOutbox.template, template), gt(emailOutbox.createdAt, since)))
    .orderBy(emailOutbox.createdAt)
    .limit(1);
  return row?.createdAt;
}

// ───────────────────────── used by the worker ─────────────────────────

export type OutboxRow = {
  id: string;
  to_email: string;
  template: EmailTemplate;
  payload: Record<string, unknown>;
  attempts: number;
};

/**
 * Takes up to `batchSize` emails that are due and marks them 'processing', in ONE statement.
 *
 * FOR UPDATE SKIP LOCKED: if two workers run this at the same moment, each one skips the rows
 * the other one is taking — so no email is ever sent twice.
 * attempts goes up HERE, so a worker that crashes in the middle of sending still counts the try.
 */
export async function claimDueEmails(batchSize: number): Promise<OutboxRow[]> {
  const result = await db.execute<OutboxRow>(sql`
    UPDATE email_outbox
       SET status = 'processing', locked_at = now(), attempts = attempts + 1
     WHERE id IN (
       SELECT id FROM email_outbox
        WHERE status = 'pending' AND next_attempt_at <= now()
        ORDER BY created_at
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
     )
 RETURNING id, to_email, template, payload, attempts
  `);
  return result.rows;
}

/** A worker that crashed mid-send leaves rows in 'processing' forever. Give them back after a while. */
export async function releaseStuckEmails(stuckAfterMs: number): Promise<number> {
  const result = await db.execute(sql`
    UPDATE email_outbox
       SET status = 'pending', locked_at = NULL
     WHERE status = 'processing'
       AND locked_at < now() - make_interval(secs => ${stuckAfterMs / 1000})
  `);
  return result.rowCount ?? 0;
}

/** Sent! Also wipe the payload, so the code doesn't stay in the database. */
export async function markSent(id: string): Promise<void> {
  await db
    .update(emailOutbox)
    .set({ status: 'sent', sentAt: new Date(), lockedAt: null, payload: {}, lastError: null })
    .where(eq(emailOutbox.id, id));
}

/** Give up on this email for good (too many tries, or its code already expired). */
export async function markFailed(id: string, error: string): Promise<void> {
  await db
    .update(emailOutbox)
    .set({ status: 'failed', lockedAt: null, payload: {}, lastError: error.slice(0, 500) })
    .where(eq(emailOutbox.id, id));
}

/**
 * Sending failed. Try again later, waiting longer each time ("exponential backoff"):
 * attempt 1 failed → wait 30 s, 2 → 1 min, 3 → 2 min, 4 → 4 min, 5 → give up.
 */
export async function markForRetry(id: string, attempts: number, error: string): Promise<void> {
  if (attempts >= OUTBOX.MAX_ATTEMPTS) return markFailed(id, error);
  const delayMs = OUTBOX.BASE_RETRY_MS * 2 ** (attempts - 1);
  await db
    .update(emailOutbox)
    .set({ status: 'pending', lockedAt: null, lastError: error.slice(0, 500), nextAttemptAt: new Date(Date.now() + delayMs) })
    .where(eq(emailOutbox.id, id));
}
