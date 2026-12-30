import { Pool } from 'pg';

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

  /** The newest sign-up code stops working (as if 10 minutes had passed). */
  expireLatestOtp: (email: string) =>
    rows(`update otp_codes set expires_at = now() - interval '1 second' where pending_signup_id in ${pendingIds}`, [email]),
  /** The whole pending sign-up is over (as if 30 minutes had passed). */
  expirePendingSignup: (email: string) => rows(`update pending_signups set expires_at = now() - interval '1 second' where email = $1`, [email]),

  sessions: (email: string) =>
    rows<{ id: string; expires_at: Date; last_seen_at: Date }>(`select * from sessions where user_id = ${userId} order by created_at`, [email]),
  countSessions: async (email: string) => Number((await rows<{ n: string }>(`select count(*) n from sessions where user_id = ${userId}`, [email]))[0]?.n),
  expireSessions: (email: string) => rows(`update sessions set expires_at = now() - interval '1 second' where user_id = ${userId}`, [email]),
  makeSessionsIdle: (email: string) => rows(`update sessions set last_seen_at = now() - interval '2 hours' where user_id = ${userId}`, [email]),

  profile: async (email: string) =>
    (await rows<{ username: string; bio: string | null }>(`select * from profiles where user_id = ${userId}`, [email]))[0],

  outboxFor: (email: string) =>
    rows<{ id: string; template: string; status: string; payload: Record<string, unknown>; attempts: number; next_attempt_at: Date }>(
      'select * from email_outbox where to_email = $1 order by created_at', [email],
    ),
  /** "It's time to retry": the worker picks the email up on its next round. */
  retryEmailsNow: (email: string) => rows(`update email_outbox set next_attempt_at = now() where to_email = $1`, [email]),
  /** Puts an email straight into the outbox, like a request would. */
  queueEmail: (email: string, template: string, payload: Record<string, unknown>) =>
    rows<{ id: string }>('insert into email_outbox (to_email, template, payload) values ($1, $2, $3) returning id', [email, template, payload]),
};
