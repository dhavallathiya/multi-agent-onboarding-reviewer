import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp, type AppContext } from '../app.js';
import type { AppConfig } from '../config.js';

function createTestConfig(overrides?: Partial<AppConfig>): AppConfig {
  return {
    port: 0,
    nodeEnv: 'test',
    corsOrigin: 'http://localhost:5173',
    databasePath: ':memory:',
    defaultAutonomyMode: 'HUMAN_APPROVAL_REQUIRED',
    llmMode: 'mock',
    llmTimeoutMs: 5000,
    agentMaxRetries: 2,
    agentRetryBaseDelayMs: 10,
    openaiApiKey: '',
    openaiBaseUrl: 'https://api.openai.com/v1',
    openaiModel: 'gpt-4o-mini',
    geminiApiKey: '',
    geminiModel: 'gemini-2.0-flash',
    repoRoot: process.cwd(),
    ...overrides
  };
}

describe('Multi-Agent Onboarding Case Reviewer', () => {
  const contexts: AppContext[] = [];

  async function boot(overrides?: Partial<AppConfig>): Promise<AppContext> {
    const ctx = await createApp(createTestConfig(overrides), { seed: true });
    contexts.push(ctx);
    return ctx;
  }

  afterEach(() => {
    while (contexts.length > 0) {
      const ctx = contexts.pop();
      ctx?.db.close();
    }
  });

  it('orchestrates all 3 agents cleanly across Approve, Reject, and Manual Review scenarios', async () => {
    const { repository, supervisor } = await boot();

    const cleanCase = repository.getCaseById('case-1001')!;
    const highRiskCase = repository.getCaseById('case-1002')!;
    const ambiguousCase = repository.getCaseById('case-1003')!;

    const cleanResult = await supervisor.reviewCase({
      caseRecord: cleanCase,
      request: { autonomyMode: 'HUMAN_APPROVAL_REQUIRED' }
    });
    expect(cleanResult.reviewDetail.agentRuns).toHaveLength(3);
    expect(cleanResult.reviewDetail.finalRecommendation).toBe('APPROVE');
    expect(cleanResult.reviewDetail.overallRiskLevel).toBe('LOW');
    expect(cleanResult.reviewDetail.requiresHumanApproval).toBe(true);
    expect(cleanResult.updatedCase.status).toBe('AWAITING_HUMAN_APPROVAL');
    expect(cleanResult.reviewDetail.traceEvents.some((e) => e.eventType === 'AGENT_HANDOFF')).toBe(true);

    const rejectResult = await supervisor.reviewCase({
      caseRecord: highRiskCase,
      request: { autonomyMode: 'EXCEPTION_ONLY' }
    });
    expect(rejectResult.reviewDetail.finalRecommendation).toBe('REJECT');
    expect(rejectResult.reviewDetail.overallRiskLevel).toBe('CRITICAL');
    expect(rejectResult.reviewDetail.exceptionTriggered).toBe(true);
    expect(rejectResult.reviewDetail.autoExecuted).toBe(false);
    expect(rejectResult.updatedCase.status).toBe('MANUAL_REVIEW_REQUIRED');

    const manualResult = await supervisor.reviewCase({
      caseRecord: ambiguousCase,
      request: { autonomyMode: 'EXCEPTION_ONLY' }
    });
    expect(manualResult.reviewDetail.finalRecommendation).toBe('REFER_MANUAL_REVIEW');
    expect(manualResult.reviewDetail.exceptionTriggered).toBe(true);
    expect(manualResult.updatedCase.status).toBe('MANUAL_REVIEW_REQUIRED');
  });

  it('auto-approves a clean low-risk case under EXCEPTION_ONLY autonomy mode', async () => {
    const { repository, supervisor } = await boot();
    const cleanCase = repository.getCaseById('case-1001')!;

    const res = await supervisor.reviewCase({
      caseRecord: cleanCase,
      request: { autonomyMode: 'EXCEPTION_ONLY' }
    });

    expect(res.reviewDetail.finalRecommendation).toBe('APPROVE');
    expect(res.reviewDetail.exceptionTriggered).toBe(false);
    expect(res.reviewDetail.requiresHumanApproval).toBe(false);
    expect(res.reviewDetail.autoExecuted).toBe(true);
    expect(res.updatedCase.status).toBe('AUTO_APPROVED');
    expect(res.reviewDetail.executionActions[0]?.actionType).toBe('AUTO_APPROVE_CASE');
  });

  it('retries transient agent failures and recovers on subsequent attempt', async () => {
    const { repository, supervisor } = await boot();
    const cleanCase = repository.getCaseById('case-1001')!;

    const res = await supervisor.reviewCase({
      caseRecord: cleanCase,
      request: {
        autonomyMode: 'EXCEPTION_ONLY',
        faultSimulations: [
          {
            agentName: 'IdentityVerificationAgent',
            faultType: 'RUNTIME_ERROR',
            failAttempts: 1
          }
        ]
      }
    });

    const idRun = res.reviewDetail.agentRuns.find((a) => a.agentName === 'IdentityVerificationAgent')!;
    expect(idRun.status).toBe('COMPLETED');
    expect(idRun.attempts).toBe(2);
    expect(idRun.retried).toBe(true);
    expect(idRun.fallbackUsed).toBe(false);
    expect(res.reviewDetail.traceEvents.some((e) => e.eventType === 'AGENT_RETRY')).toBe(true);
    expect(res.reviewDetail.traceEvents.some((e) => e.eventType === 'AGENT_FAILED')).toBe(true);
    expect(res.updatedCase.status).toBe('AUTO_APPROVED');
  });

  it('activates fail-closed fallback when retries exhaust on malformed output and blocks auto-approval', async () => {
    const { repository, supervisor } = await boot();
    const cleanCase = repository.getCaseById('case-1001')!;

    const res = await supervisor.reviewCase({
      caseRecord: cleanCase,
      request: {
        autonomyMode: 'EXCEPTION_ONLY',
        faultSimulations: [
          {
            agentName: 'EmploymentFinancialAgent',
            faultType: 'MALFORMED_OUTPUT',
            failAttempts: 3
          }
        ]
      }
    });

    const empRun = res.reviewDetail.agentRuns.find((a) => a.agentName === 'EmploymentFinancialAgent')!;
    expect(empRun.status).toBe('DEGRADED_FALLBACK');
    expect(empRun.attempts).toBe(3);
    expect(empRun.fallbackUsed).toBe(true);
    expect(res.reviewDetail.hasAgentFailures).toBe(true);
    expect(res.reviewDetail.autoExecuted).toBe(false);
    expect(res.reviewDetail.finalRecommendation).toBe('REFER_MANUAL_REVIEW');
    expect(res.updatedCase.status).toBe('MANUAL_REVIEW_REQUIRED');
    expect(res.reviewDetail.traceEvents.some((e) => e.eventType === 'AGENT_FALLBACK')).toBe(true);
  });

  it('handles HTTP API lifecycle: upload JSON, validate errors, review, and human override audit trail', async () => {
    const { app, repository } = await boot();

    const listRes = await request(app).get('/api/cases');
    expect(listRes.status).toBe(200);
    expect(listRes.body.cases.length).toBe(4);

    // Invalid upload returns 400 with structured validation issues
    const badUpload = await request(app).post('/api/cases/upload').send({
      payload: { customerProfile: { fullName: 'Incomplete' } }
    });
    expect(badUpload.status).toBe(400);
    expect(Array.isArray(badUpload.body.issues)).toBe(true);

    // Run review on case-1001 via HTTP
    const reviewRes = await request(app)
      .post('/api/cases/case-1001/review')
      .send({ autonomyMode: 'HUMAN_APPROVAL_REQUIRED' });
    expect(reviewRes.status).toBe(200);
    const reviewId = reviewRes.body.reviewDetail.id as string;
    expect(reviewRes.body.caseRecord.status).toBe('AWAITING_HUMAN_APPROVAL');

    // Override AI recommendation via deterministic human decision endpoint
    const overrideRes = await request(app)
      .post('/api/cases/case-1001/decision')
      .send({
        reviewId,
        decision: 'REFER_MANUAL_REVIEW',
        reviewerName: 'Compliance Lead QA',
        rationale: 'Double-checking tax return PDF watermark before activation.'
      });
    expect(overrideRes.status).toBe(200);
    expect(overrideRes.body.caseRecord.status).toBe('MANUAL_REVIEW_REQUIRED');
    expect(overrideRes.body.action.metadata.isOverride).toBe(true);

    const logs = repository.listAuditLogs({ caseId: 'case-1001' });
    expect(logs.some((l) => l.eventType === 'HUMAN_OVERRIDE_EXECUTED')).toBe(true);
    expect(logs.some((l) => l.eventType === 'MULTI_AGENT_REVIEW_COMPLETED')).toBe(true);
  });
});
