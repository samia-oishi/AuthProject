import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { env } from '@/shared/env';
import * as schema from '@/shared/database/schema';

/**
 * A "pool" keeps up to 10 connections to Postgres open and lends them out to requests,
 * because opening a new connection for every request would be slow.
 */
export const pool = new Pool({ connectionString: env.DATABASE_URL, max: 10 });

// If an idle connection breaks (e.g. Postgres restarted) the pool emits 'error'.
// Without this listener Node would crash the whole server.
pool.on('error', (error) => console.error('[db] idle connection error:', error.message));

/** The Drizzle client. Every query in the app goes through `db`. */
export const db = drizzle({ client: pool, schema });

/**
 * The `tx` object you get inside db.transaction(async (tx) => { … }).
 * Helper functions accept it so their query joins the caller's transaction.
 */
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** "Either the normal db or a transaction" — lets one helper work both ways. */
export type DbOrTx = typeof db | Tx;
