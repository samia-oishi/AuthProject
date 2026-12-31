import { Pool } from 'pg';
import { usedEmails } from './test-data';

/**
 * Direct access to the TEST database, for two things a test can't do through the API:
 *  - look at what was stored (hashes only? row deleted?)
 *  - move time: we can't wait 10 minutes for a code to expire, so we change the dates instead
 */
const pool = new Pool({ connectionString: 'postgres://authproject:authproject@localhost:5433/authproject_test', max: 4 });

const userId = `(select id from users where email = $1)`;
const pendingIds = `(select id from pending_signups where email = $1)`;

async function rows<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool.query(sql, params)).rows as T[];
}

export const db = {
  query: rows,

  getUser: async (email: string) =>
    (await rows<{ id: string; password_hash: string }>(
      'select * from users where email = $1', [email],
    ))[0],
  countUsers: async (email: string) => Number((await rows<{ n: string }>('select count(*) n from users where email = $1', [email]))[0]?.n),
  countPending: async (email: string) => Number((await rows<{ n: string }>('select count(*) n from pending_signups where email = $1', [email]))[0]?.n),
  pending: (email: string) =>
    rows<{ signup_token_hash: string; password_hash: string; username: string; bio: string | null; attempts: number }>(
      'select * from pending_signups where email = $1', [email],
    ),
  otpCodes: (email: string) => rows<{ code_hash: string }>(`select * from otp_codes where pending_signup_id in ${pendingIds}`, [email]),

  sessions: (email: string) =>
    rows<{ id: string; expires_at: Date; last_seen_at: Date }>(`select * from sessions where user_id = ${userId} order by created_at`, [email]),
  countSessions: async (email: string) => Number((await rows<{ n: string }>(`select count(*) n from sessions where user_id = ${userId}`, [email]))[0]?.n),
  expireSessions: (email: string) => rows(`update sessions set expires_at = now() - interval '1 second' where user_id = ${userId}`, [email]),
  makeSessionsIdle: (email: string) => rows(`update sessions set last_seen_at = now() - interval '2 hours' where user_id = ${userId}`, [email]),
  /** Signs this user out everywhere. */
  deleteSessions: async (email: string) => void (await rows(`delete from sessions where user_id = ${userId}`, [email])),

  profile: async (email: string) =>
    (await rows<{ username: string; bio: string | null }>(`select * from profiles where user_id = ${userId}`, [email]))[0],

  /** Puts the profile back to these values. */
  setProfile: async (email: string, { username, bio }: { username: string; bio: string | null }) =>
    void (await rows(`update profiles set username = $2, bio = $3 where user_id = ${userId}`, [email, username, bio])),

  outboxFor: (email: string) =>
    rows<{ id: string; template: string; status: string; payload: Record<string, unknown>; attempts: number; next_attempt_at: Date }>(
      'select * from email_outbox where to_email = $1 order by created_at', [email],
    ),
  /** "It's time to retry": the worker picks the email up on its next round. */
  retryEmailsNow: (email: string) => rows(`update email_outbox set next_attempt_at = now() where to_email = $1`, [email]),
};

/**
 * AFTER ALL TESTS: deletes every row this test process made, children first.
 * It finds them by the emails that uniqueEmail() handed out.
 */
export async function deleteTestRows(): Promise<void> {
  const emails = usedEmails.splice(0); // take them all, and leave the list empty
  if (emails.length === 0) return;
  const users = 'select id from users where email = any($1)';
  await rows('delete from email_outbox where to_email = any($1)', [emails]);
  await rows('delete from otp_codes where pending_signup_id in (select id from pending_signups where email = any($1))', [emails]);
  await rows('delete from pending_signups where email = any($1)', [emails]);
  await rows(`delete from sessions where user_id in (${users})`, [emails]);
  await rows(`delete from profiles where user_id in (${users})`, [emails]);
  await rows('delete from users where email = any($1)', [emails]);
}
