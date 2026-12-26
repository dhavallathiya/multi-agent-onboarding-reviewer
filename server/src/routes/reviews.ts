import { Router } from 'express';
import { ZodError } from 'zod';
import type { OnboardingRepository } from '../db/repository.js';
import type { OnboardingSupervisor } from '../orchestrator/supervisor.js';
import { humanDecisionRequestSchema, runReviewRequestSchema } from '../validation/schemas.js';

export function createReviewsRouter(
  repository: OnboardingRepository,
  supervisor: OnboardingSupervisor
): Router {
  const router = Router();

  router.post('/cases/:id/review', async (req, res) => {
    const caseRecord = repository.getCaseById(req.params.id);
    if (!caseRecord) {
      res.status(404).json({ error: `Onboarding case "${req.params.id}" not found.` });
      return;
    }

    try {
      const request = runReviewRequestSchema.parse(req.body);
      const result = await supervisor.reviewCase({ caseRecord, request });
      const auditLogs = repository.listAuditLogs({ caseId: caseRecord.id, limit: 100 });
      res.json({
        caseRecord: result.updatedCase,
        reviewDetail: result.reviewDetail,
        auditLogs
      });
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(400).json({
          error: 'Invalid review request payload.',
          issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
        });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to run multi-agent review.'
      });
    }
  });

  router.get('/reviews/:reviewId', (req, res) => {
    const detail = repository.getReviewDetail(req.params.reviewId);
    if (!detail) {
      res.status(404).json({ error: `Review run "${req.params.reviewId}" not found.` });
      return;
    }
    res.json({ reviewDetail: detail });
  });

  router.post('/cases/:id/decision', (req, res) => {
    const caseRecord = repository.getCaseById(req.params.id);
    if (!caseRecord) {
      res.status(404).json({ error: `Onboarding case "${req.params.id}" not found.` });
      return;
    }

    try {
      const decisionReq = humanDecisionRequestSchema.parse(req.body);
      const reviewDetail = repository.getReviewDetail(decisionReq.reviewId);
      if (!reviewDetail || reviewDetail.caseId !== caseRecord.id) {
        res.status(404).json({ error: `Review run "${decisionReq.reviewId}" not found for this case.` });
        return;
      }

      const outcome = supervisor.actionExecutor.executeHumanDecision(caseRecord, decisionReq);
      const updatedReview = repository.getReviewDetail(decisionReq.reviewId);
      const auditLogs = repository.listAuditLogs({ caseId: caseRecord.id, limit: 100 });

      res.json({
        caseRecord: outcome.updatedCase,
        action: outcome.action,
        reviewDetail: updatedReview,
        auditLogs
      });
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(400).json({
          error: 'Invalid human decision payload.',
          issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
        });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to record human decision.'
      });
    }
  });

  return router;
}
