import cors from 'cors';
import express, { type Express } from 'express';
import type { AppConfig } from './config.js';
import { createDatabase, type AppDatabase } from './db/database.js';
import { OnboardingRepository } from './db/repository.js';
import { seedDatabaseIfEmpty } from './db/seed.js';
import { OnboardingSupervisor } from './orchestrator/supervisor.js';
import { createAuditRouter } from './routes/audit.js';
import { createCasesRouter } from './routes/cases.js';
import { createReviewsRouter } from './routes/reviews.js';
import { createSystemRouter } from './routes/system.js';

export interface AppContext {
  app: Express;
  db: AppDatabase;
  repository: OnboardingRepository;
  supervisor: OnboardingSupervisor;
}

export async function createApp(config: AppConfig, options?: { seed?: boolean }): Promise<AppContext> {
  const db = await createDatabase(config.databasePath);
  const repository = new OnboardingRepository(db);
  if (options?.seed !== false) {
    seedDatabaseIfEmpty(repository);
  }
  const supervisor = new OnboardingSupervisor(config, repository);

  const app = express();
  const allowedOrigins = new Set([config.corsOrigin]);
  app.use(
    cors({
      origin: (origin, cb) => {
        if (
          !origin ||
          allowedOrigins.has(origin) ||
          (config.nodeEnv !== 'production' &&
            (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')))
        ) {
          cb(null, true);
          return;
        }
        cb(new Error(`Origin ${origin} is not allowed by CORS policy.`));
      }
    })
  );
  app.use(express.json({ limit: '2mb' }));

  app.use('/api/system', createSystemRouter(config, supervisor));
  app.use('/api/cases', createCasesRouter(repository));
  app.use('/api', createReviewsRouter(repository, supervisor));
  app.use('/api/audit', createAuditRouter(repository));

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[server] Unhandled error:', err);
    res.status(500).json({ error: err.message || 'Internal server error.' });
  });

  return { app, db, repository, supervisor };
}
