import { fileURLToPath } from 'node:url';
import { and, inArray, lt } from 'drizzle-orm';
import { CLEANUP, OUTBOX } from '@repo/contracts/constants/variables';
import { db, pool } from '@/shared/database/db';
import { emailOutbox, pendingSignups, sessions } from '@/shared/database/schema';
import { OTP_TEMPLATES, sendMail, TEMPLATES } from '@/modules/signup/email';
import {
  claimDueEmails,
  markFailed,
  markForRetry,
  markSent,
  releaseStuckEmails,
} from '@/modules/signup/email-outbox.queries';

/**
 * THE WORKER: a second program next to the API (`npm run worker -w backend`).
 * It runs separately, so a slow mail server can never slow down a request. Two jobs:
 *   1. processOutboxOnce  send the emails waiting in `email_outbox`
 *   2. cleanupOnce        delete expired rows
 * startWorkers repeats both, and the last lines of this file start it.
 */

/**
 * One round of the email worker. Returns how many emails it handled
 * (0 = nothing to do, so the loop can wait a bit before asking again).
 */
export async function processOutboxOnce(): Promise<number> {
  await releaseStuckEmails(OUTBOX.STUCK_AFTER_MS);
  const rows = await claimDueEmails(OUTBOX.BATCH_SIZE);

  for (const row of rows) {
    // A code that already expired is useless — don't send it.
    const expiresAt = typeof row.payload.expiresAt === 'string' ? new Date(row.payload.expiresAt) : undefined;
    if (OTP_TEMPLATES.has(row.template) && expiresAt && expiresAt.getTime() < Date.now()) {
      await markFailed(row.id, 'code expired before it could be sent');
      continue;
    }

    try {
      await sendMail(row.to_email, TEMPLATES[row.template](row.payload));
      await markSent(row.id);
      // Log the template and the row id — NEVER the payload (it holds the code).
      console.log(`[outbox] sent ${row.template} (${row.id})`);
    } catch (error) {
      // "Connection refused" errors have an empty message but a code like ECONNREFUSED.
      const e = error as { message?: string; code?: string };
      const message = e.message || e.code || String(error);
      console.warn(`[outbox] attempt ${row.attempts} failed for ${row.id}: ${message}`);
      await markForRetry(row.id, row.attempts, message);
    }
  }
  return rows.length;
}

/**
 * Deletes rows nobody can use any more, so the tables don't grow forever.
 * (Expired rows are already ignored by the code — this is just housekeeping.)
 */
export async function cleanupOnce(): Promise<void> {
  const now = new Date();
  const oldEmails = new Date(now.getTime() - CLEANUP.KEEP_SENT_EMAILS_MS);

  const deletedSessions = await db.delete(sessions).where(lt(sessions.expiresAt, now)).returning({ id: sessions.id });
  // otp_codes rows are deleted with their pending sign-up (ON DELETE CASCADE).
  const deletedSignups = await db
    .delete(pendingSignups)
    .where(lt(pendingSignups.expiresAt, now))
    .returning({ id: pendingSignups.id });
  const deletedEmails = await db
    .delete(emailOutbox)
    .where(and(inArray(emailOutbox.status, ['sent', 'failed']), lt(emailOutbox.createdAt, oldEmails)))
    .returning({ id: emailOutbox.id });

  console.log(
    `[cleanup] removed ${deletedSessions.length} sessions, ${deletedSignups.length} pending sign-ups, ` +
      `${deletedEmails.length} old emails`,
  );
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Starts both background jobs and returns a function that stops them.
 *  - the email loop: send due emails; when there are none, wait 2 s and look again
 *  - cleanup: once now, then every 10 minutes
 */
export function startWorkers(): () => Promise<void> {
  let stopping = false;

  const emailLoop = (async () => {
    while (!stopping) {
      try {
        const handled = await processOutboxOnce();
        if (handled === 0) await sleep(OUTBOX.POLL_INTERVAL_MS);
      } catch (error) {
        // e.g. the database is down. Don't crash: wait and try again.
        console.error('[outbox] round failed:', (error as Error).message);
        await sleep(5000);
      }
    }
  })();

  const runCleanup = () => cleanupOnce().catch((error) => console.error('[cleanup] failed:', (error as Error).message));
  void runCleanup();
  const cleanupTimer = setInterval(runCleanup, CLEANUP.INTERVAL_MS);

  console.log('✅ Workers started (email outbox + cleanup)');

  return async () => {
    stopping = true;
    clearInterval(cleanupTimer);
    await emailLoop; // let the current round finish
  };
}

/**
 * Start now, but only when this file is the program being run. The tests import startWorkers
 * into the API process instead (RUN_WORKER_IN_PROCESS, see server.ts).
 */
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const stop = startWorkers();

  const shutdown = async () => {
    console.log('\nStopping workers…');
    await stop();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}
