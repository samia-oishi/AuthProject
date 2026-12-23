import { sql } from 'drizzle-orm';
import { Router } from 'express';
import { db } from '@/data/db';

/**
 * GET /api/health → is the API up, and can it reach the database?
 *   200 { status: 'ok' }                    everything fine
 *   503 { error: { code: 'SERVICE_UNAVAILABLE' … } }   database down (the errorHandler does this)
 */
const router = Router();

router.get('/', async (_req, res) => {
  await db.execute(sql`select 1`); // the smallest possible query: "are you there?"
  res.json({ status: 'ok' });
});

export default router;
