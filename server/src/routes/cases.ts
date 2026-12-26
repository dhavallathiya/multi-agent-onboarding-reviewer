import { Router } from 'express';
import { ZodError } from 'zod';
import type { CaseDetailResponse, OnboardingCaseInput } from '../../../shared/types.js';
import type { OnboardingRepository } from '../db/repository.js';
import { onboardingCaseInputSchema } from '../validation/schemas.js';

export function createCasesRouter(repository: OnboardingRepository): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const cases = repository.listCases();
    res.json({ cases });
  });

  router.get('/:id', (req, res) => {
    const caseRecord = repository.getCaseById(req.params.id);
    if (!caseRecord) {
      res.status(404).json({ error: `Onboarding case "${req.params.id}" not found.` });
      return;
    }

    const reviews = repository.listReviewsForCase(caseRecord.id);
    const latestReviewDetail = reviews[0] ? repository.getReviewDetail(reviews[0].id) : null;
    const auditLogs = repository.listAuditLogs({ caseId: caseRecord.id, limit: 100 });

    const payload: CaseDetailResponse = {
      caseRecord,
      reviews,
      latestReviewDetail,
      auditLogs
    };
    res.json(payload);
  });

  router.post('/', (req, res) => {
    try {
      const parsed = onboardingCaseInputSchema.parse(req.body) as OnboardingCaseInput;
      const created = repository.createCase(parsed, 'MANUAL_FORM', 'dashboard-user');
      res.status(201).json({ caseRecord: created });
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(400).json({
          error: 'Invalid onboarding case payload.',
          issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
        });
        return;
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create case.' });
    }
  });

  router.post('/upload', (req, res) => {
    try {
      const rawBody =
        req.body && typeof req.body === 'object' && 'payload' in req.body
          ? (req.body as { payload: unknown }).payload
          : req.body;

      const parsedJson = typeof rawBody === 'string' ? JSON.parse(rawBody) : rawBody;
      const parsed = onboardingCaseInputSchema.parse(parsedJson) as OnboardingCaseInput;
      const created = repository.createCase(parsed, 'JSON_UPLOAD', 'dashboard-user');
      res.status(201).json({ caseRecord: created });
    } catch (err) {
      if (err instanceof SyntaxError) {
        res.status(400).json({ error: 'Uploaded content is not valid JSON.' });
        return;
      }
      if (err instanceof ZodError) {
        res.status(400).json({
          error: 'Uploaded JSON does not match the required onboarding case schema.',
          issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
        });
        return;
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to upload case JSON.' });
    }
  });

  router.delete('/:id', (req, res) => {
    const deleted = repository.deleteCase(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: `Onboarding case "${req.params.id}" not found.` });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  });

  return router;
}
