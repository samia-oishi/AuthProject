import { Router } from 'express';
import healthRoutes from '@/modules/health/health.routes';

/**
 * Every feature has its own router. This file plugs them in under /api (see app.ts).
 * Example: healthRoutes has router.get('/') and is mounted at '/health'
 *          → the full URL is GET /api/health
 */
export const apiRouter = Router();

apiRouter.use('/health', healthRoutes); // step 2
