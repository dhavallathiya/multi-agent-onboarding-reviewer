import { Router } from 'express';
import type { OnboardingRepository } from '../db/repository.js';

export function createAuditRouter(repository: OnboardingRepository): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const caseId = typeof req.query.caseId === 'string' && req.query.caseId.trim() ? req.query.caseId.trim() : undefined;
    const limitParam = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 100;
    const limit = Number.isFinite(limitParam) ? limitParam : 100;
    const logs = repository.listAuditLogs({ caseId, limit });
    res.json({ auditLogs: logs });
  });

  return router;
}
