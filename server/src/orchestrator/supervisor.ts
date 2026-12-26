import crypto from 'node:crypto';
import type {
  AgentFaultSimulation,
  AgentMetadata,
  AgentName,
  AgentRunRecord,
  AnyAgentOutput,
  AutonomyMode,
  ExecutionTraceEvent,
  LLMProviderMode,
  OnboardingCaseRecord,
  ReviewRunDetail,
  ReviewRunSummary,
  RunReviewRequest
} from '../../../shared/types.js';
import type { AppConfig } from '../config.js';
import type { OnboardingRepository } from '../db/repository.js';
import { ActionExecutor } from '../execution/actionExecutor.js';
import { LLMProviderClient, LLMTimeoutError } from '../llm/provider.js';
import type { SpecializedAgent } from '../agents/baseAgent.js';
import {
  type IdentityAgentInput,
  IdentityVerificationAgent
} from '../agents/identityVerificationAgent.js';
import {
  type EmploymentAgentInput,
  EmploymentFinancialAgent
} from '../agents/employmentFinancialAgent.js';
import {
  RiskComplianceAgent,
  type RiskComplianceAgentInput
} from '../agents/riskComplianceAgent.js';
import { evaluateConsolidatedPolicy } from './policyEngine.js';

function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new LLMTimeoutError(`${label} timed out after ${timeoutMs}ms.`));
    }, timeoutMs);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export interface OrchestratorRunOptions {
  caseRecord: OnboardingCaseRecord;
  request: RunReviewRequest;
}

export interface OrchestratorRunResult {
  reviewDetail: ReviewRunDetail;
  updatedCase: OnboardingCaseRecord;
}

/**
 * Central Supervisor / Orchestrator managing:
 * - Workflow state & strict execution order
 * - Controlled typed hand-offs between specialised agents
 * - Timeout protection, retry with backoff, schema validation, and fail-closed fallback
 * - Defined termination conditions
 * - Policy consolidation & delegation to deterministic ActionExecutor
 */
export class OnboardingSupervisor {
  readonly identityAgent = new IdentityVerificationAgent();
  readonly employmentAgent = new EmploymentFinancialAgent();
  readonly riskAgent = new RiskComplianceAgent();
  readonly llmClient: LLMProviderClient;
  readonly actionExecutor: ActionExecutor;

  constructor(
    private readonly config: AppConfig,
    private readonly repository: OnboardingRepository,
    overrides?: { llmClient?: LLMProviderClient }
  ) {
    this.llmClient = overrides?.llmClient ?? new LLMProviderClient(config);
    this.actionExecutor = new ActionExecutor(repository);
  }

  getAgentRegistry(): AgentMetadata[] {
    return [
      { ...this.identityAgent.metadata, timeoutMs: this.config.llmTimeoutMs, maxRetries: this.config.agentMaxRetries },
      { ...this.employmentAgent.metadata, timeoutMs: this.config.llmTimeoutMs, maxRetries: this.config.agentMaxRetries },
      { ...this.riskAgent.metadata, timeoutMs: this.config.llmTimeoutMs, maxRetries: this.config.agentMaxRetries }
    ];
  }

  async reviewCase(options: OrchestratorRunOptions): Promise<OrchestratorRunResult> {
    const { caseRecord, request } = options;
    const autonomyMode: AutonomyMode = request.autonomyMode;
    const llmModeOverride = request.llmModeOverride;
    const activeProvider = this.llmClient.getActiveMode(llmModeOverride);
    const faultMap = new Map<AgentName, AgentFaultSimulation>();
    for (const sim of request.faultSimulations ?? []) {
      faultMap.set(sim.agentName, sim);
    }

    const reviewId = newId('rev');
    const startedAtMs = Date.now();
    const startedAt = new Date(startedAtMs).toISOString();
    const traceEvents: ExecutionTraceEvent[] = [];
    const agentRuns: AgentRunRecord[] = [];
    let seq = 1;

    const pushTrace = (
      partial: Omit<ExecutionTraceEvent, 'id' | 'reviewId' | 'caseId' | 'sequence' | 'timestamp'>
    ) => {
      traceEvents.push({
        id: newId('trc'),
        reviewId,
        caseId: caseRecord.id,
        sequence: seq++,
        timestamp: new Date().toISOString(),
        ...partial
      });
    };

    pushTrace({
      eventType: 'WORKFLOW_STARTED',
      agentName: 'SupervisorOrchestrator',
      status: 'INFO',
      attempt: 1,
      durationMs: 0,
      message: `Supervisor started onboarding review for ${caseRecord.caseReference} (${caseRecord.customerProfile.fullName}) in ${autonomyMode} mode using "${activeProvider}" provider.`,
      inputSnapshot: {
        caseReference: caseRecord.caseReference,
        autonomyMode,
        providerMode: activeProvider,
        faultSimulations: request.faultSimulations ?? []
      },
      outputSnapshot: null,
      errorMessage: null
    });

    // Stage 1: IdentityVerificationAgent
    const identityInput: IdentityAgentInput = {
      caseReference: caseRecord.caseReference,
      customerProfile: {
        fullName: caseRecord.customerProfile.fullName,
        dateOfBirth: caseRecord.customerProfile.dateOfBirth,
        nationality: caseRecord.customerProfile.nationality
      },
      identityDetails: caseRecord.identityDetails,
      addressDetails: caseRecord.addressDetails,
      supportingDocuments: caseRecord.supportingDocuments.filter(
        (d) => d.category === 'IDENTITY' || d.category === 'ADDRESS_PROOF'
      ),
      referenceDateIso: new Date().toISOString()
    };

    const identityRun = await this.executeAgentWithRetry({
      agent: this.identityAgent,
      input: identityInput,
      reviewId,
      caseId: caseRecord.id,
      activeProvider,
      llmModeOverride,
      fault: faultMap.get('IdentityVerificationAgent'),
      pushTrace
    });
    agentRuns.push(identityRun);
    const identityOutput = identityRun.outputPayload as Awaited<
      ReturnType<IdentityVerificationAgent['execute']>
    >;

    // Controlled hand-off 1 -> 2
    pushTrace({
      eventType: 'AGENT_HANDOFF',
      agentName: 'SupervisorOrchestrator',
      status: identityOutput.handoffContext.hasIdentityConflict ? 'WARNING' : 'INFO',
      attempt: 1,
      durationMs: 0,
      message: `Hand-off from IdentityVerificationAgent → EmploymentFinancialAgent (verifiedName="${identityOutput.handoffContext.verifiedFullName}", conflict=${identityOutput.handoffContext.hasIdentityConflict}).`,
      inputSnapshot: identityOutput.handoffContext,
      outputSnapshot: { nextAgent: 'EmploymentFinancialAgent' },
      errorMessage: null
    });

    // Stage 2: EmploymentFinancialAgent
    const employmentInput: EmploymentAgentInput = {
      caseReference: caseRecord.caseReference,
      customerProfile: {
        fullName: caseRecord.customerProfile.fullName,
        accountType: caseRecord.customerProfile.accountType,
        customerSegment: caseRecord.customerProfile.customerSegment,
        expectedMonthlyDepositUsd: caseRecord.customerProfile.expectedMonthlyDepositUsd,
        expectedInternationalTransfers: caseRecord.customerProfile.expectedInternationalTransfers
      },
      employmentFinancialInfo: caseRecord.employmentFinancialInfo,
      supportingDocuments: caseRecord.supportingDocuments.filter(
        (d) => d.category === 'INCOME_PROOF' || d.category === 'TAX_RECORD' || d.category === 'BUSINESS_REG'
      ),
      identityHandoff: {
        verifiedFullName: identityOutput.handoffContext.verifiedFullName,
        hasIdentityConflict: identityOutput.handoffContext.hasIdentityConflict,
        issuingCountry: identityOutput.handoffContext.issuingCountry
      }
    };

    const employmentRun = await this.executeAgentWithRetry({
      agent: this.employmentAgent,
      input: employmentInput,
      reviewId,
      caseId: caseRecord.id,
      activeProvider,
      llmModeOverride,
      fault: faultMap.get('EmploymentFinancialAgent'),
      pushTrace
    });
    agentRuns.push(employmentRun);
    const employmentOutput = employmentRun.outputPayload as Awaited<
      ReturnType<EmploymentFinancialAgent['execute']>
    >;

    // Controlled hand-off 1 + 2 -> 3
    pushTrace({
      eventType: 'AGENT_HANDOFF',
      agentName: 'SupervisorOrchestrator',
      status:
        identityOutput.status !== 'COMPLETED' || employmentOutput.status !== 'COMPLETED'
          ? 'WARNING'
          : 'INFO',
      attempt: 1,
      durationMs: 0,
      message: `Hand-off from Identity + Employment agents → RiskComplianceAgent (identity=${identityOutput.recommendation}, employment=${employmentOutput.recommendation}).`,
      inputSnapshot: {
        identity: {
          status: identityOutput.status,
          recommendation: identityOutput.recommendation,
          riskScore: identityOutput.riskScore
        },
        employment: {
          status: employmentOutput.status,
          recommendation: employmentOutput.recommendation,
          riskScore: employmentOutput.riskScore
        }
      },
      outputSnapshot: { nextAgent: 'RiskComplianceAgent' },
      errorMessage: null
    });

    // Stage 3: RiskComplianceAgent
    const riskInput: RiskComplianceAgentInput = {
      caseReference: caseRecord.caseReference,
      customerProfile: {
        fullName: caseRecord.customerProfile.fullName,
        nationality: caseRecord.customerProfile.nationality,
        accountType: caseRecord.customerProfile.accountType,
        expectedMonthlyDepositUsd: caseRecord.customerProfile.expectedMonthlyDepositUsd,
        expectedInternationalTransfers: caseRecord.customerProfile.expectedInternationalTransfers
      },
      basicRiskIndicators: caseRecord.basicRiskIndicators,
      identityResult: {
        status: identityOutput.status,
        recommendation: identityOutput.recommendation,
        riskScore: identityOutput.riskScore,
        handoffContext: identityOutput.handoffContext,
        missingEvidence: identityOutput.missingEvidence
      },
      employmentResult: {
        status: employmentOutput.status,
        recommendation: employmentOutput.recommendation,
        riskScore: employmentOutput.riskScore,
        handoffContext: employmentOutput.handoffContext,
        missingEvidence: employmentOutput.missingEvidence
      }
    };

    const riskRun = await this.executeAgentWithRetry({
      agent: this.riskAgent,
      input: riskInput,
      reviewId,
      caseId: caseRecord.id,
      activeProvider,
      llmModeOverride,
      fault: faultMap.get('RiskComplianceAgent'),
      pushTrace
    });
    agentRuns.push(riskRun);
    const riskOutput = riskRun.outputPayload as Awaited<
      ReturnType<RiskComplianceAgent['execute']>
    >;

    // Stage 4: Consolidation & Policy Engine (pure evaluation)
    const policy = evaluateConsolidatedPolicy({
      autonomyMode,
      identityOutput,
      employmentOutput,
      riskOutput,
      agentRuns,
      sanctionsHit: caseRecord.basicRiskIndicators.sanctionsHit
    });

    pushTrace({
      eventType: 'POLICY_EVALUATED',
      agentName: 'PolicyEngine',
      status: policy.exceptionTriggered ? 'WARNING' : 'SUCCESS',
      attempt: 1,
      durationMs: 0,
      message: `Consolidated recommendation: ${policy.finalRecommendation} (risk=${policy.overallRiskLevel}, score=${policy.overallRiskScore}, confidence=${Math.round(policy.confidence * 100)}%, exceptions=${policy.exceptionReasons.length}).`,
      inputSnapshot: {
        identityRec: identityOutput.recommendation,
        employmentRec: employmentOutput.recommendation,
        riskRec: riskOutput.recommendation,
        autonomyMode
      },
      outputSnapshot: {
        finalRecommendation: policy.finalRecommendation,
        overallRiskScore: policy.overallRiskScore,
        overallRiskLevel: policy.overallRiskLevel,
        exceptionTriggered: policy.exceptionTriggered,
        exceptionReasons: policy.exceptionReasons,
        requiresHumanApproval: policy.requiresHumanApproval
      },
      errorMessage: null
    });

    const terminationReason = policy.hasAgentFailures
      ? 'TERMINATED_WITH_DEGRADED_AGENT_FALLBACK'
      : 'ALL_REQUIRED_AGENTS_COMPLETED';

    const autoWillExecute =
      !policy.requiresHumanApproval &&
      policy.finalRecommendation === 'APPROVE' &&
      !policy.exceptionTriggered;

    const provisionalStatus = autoWillExecute
      ? 'AUTO_APPROVED'
      : policy.exceptionTriggered && autonomyMode === 'EXCEPTION_ONLY'
        ? 'MANUAL_REVIEW_REQUIRED'
        : 'AWAITING_HUMAN_APPROVAL';

    const totalDurationMs = Date.now() - startedAtMs;
    const completedAt = new Date().toISOString();

    pushTrace({
      eventType: 'EXECUTION_GATED',
      agentName: 'SupervisorOrchestrator',
      status: autoWillExecute ? 'SUCCESS' : 'WARNING',
      attempt: 1,
      durationMs: 0,
      message: autoWillExecute
        ? 'Clean low-risk case under EXCEPTION_ONLY mode cleared for deterministic auto-approval.'
        : `Execution gated before final state change. Routing to deterministic executor for ${provisionalStatus}.`,
      inputSnapshot: { autonomyMode, requiresHumanApproval: policy.requiresHumanApproval },
      outputSnapshot: { targetStatus: provisionalStatus, autoWillExecute },
      errorMessage: null
    });

    pushTrace({
      eventType: 'WORKFLOW_COMPLETED',
      agentName: 'SupervisorOrchestrator',
      status: 'SUCCESS',
      attempt: 1,
      durationMs: totalDurationMs,
      message: `Supervisor finished orchestration in ${totalDurationMs}ms (${terminationReason}).`,
      inputSnapshot: null,
      outputSnapshot: {
        reviewId,
        finalRecommendation: policy.finalRecommendation,
        resultingCaseStatus: provisionalStatus
      },
      errorMessage: null
    });

    const summary: ReviewRunSummary = {
      id: reviewId,
      caseId: caseRecord.id,
      autonomyMode,
      providerModeUsed: activeProvider,
      finalRecommendation: policy.finalRecommendation,
      overallRiskScore: policy.overallRiskScore,
      overallRiskLevel: policy.overallRiskLevel,
      confidence: policy.confidence,
      hasAgentFailures: policy.hasAgentFailures,
      hasConflicts: policy.hasConflicts,
      exceptionTriggered: policy.exceptionTriggered,
      exceptionReasons: policy.exceptionReasons,
      requiresHumanApproval: policy.requiresHumanApproval,
      autoExecuted: autoWillExecute,
      resultingCaseStatus: provisionalStatus,
      explanation: policy.explanation,
      terminationReason,
      totalDurationMs,
      startedAt,
      completedAt
    };

    // Persist review, agent runs, and trace events first (strictly before ActionExecutor mutates case status)
    this.repository.saveReviewRun(summary, agentRuns, traceEvents);

    this.repository.appendAuditLog({
      caseId: caseRecord.id,
      reviewId,
      eventType: 'MULTI_AGENT_REVIEW_COMPLETED',
      actorType: 'ORCHESTRATOR',
      actorId: 'supervisor-orchestrator',
      summary: `Review ${reviewId} recommended ${policy.finalRecommendation} (${policy.overallRiskLevel}, score ${policy.overallRiskScore}/100) for ${caseRecord.caseReference}.`,
      details: {
        autonomyMode,
        providerModeUsed: activeProvider,
        hasAgentFailures: policy.hasAgentFailures,
        hasConflicts: policy.hasConflicts,
        exceptionReasons: policy.exceptionReasons,
        terminationReason
      }
    });

    // Stage 5: Deterministic Execution Layer (ONLY place that changes case status)
    const outcome = this.actionExecutor.executePostReviewAction({
      caseRecord,
      reviewId,
      policy,
      autonomyMode
    });

    this.repository.appendTraceEvent({
      id: newId('trc'),
      reviewId,
      caseId: caseRecord.id,
      sequence: this.repository.getNextTraceSequence(reviewId),
      eventType: 'DETERMINISTIC_ACTION_EXECUTED',
      agentName: 'ActionExecutor',
      status: outcome.autoExecuted ? 'SUCCESS' : 'INFO',
      attempt: 1,
      durationMs: 0,
      message: outcome.action.rationale,
      inputSnapshot: { previousStatus: outcome.action.previousStatus, recommendation: policy.finalRecommendation },
      outputSnapshot: {
        actionType: outcome.action.actionType,
        newStatus: outcome.action.newStatus,
        autoExecuted: outcome.autoExecuted
      },
      errorMessage: null,
      timestamp: new Date().toISOString()
    });

    const reviewDetail = this.repository.getReviewDetail(reviewId);
    if (!reviewDetail) throw new Error(`Failed to reload persisted review detail: ${reviewId}`);
    return {
      reviewDetail,
      updatedCase: outcome.updatedCase
    };
  }

  private async executeAgentWithRetry<TInput, TOutput extends AnyAgentOutput>(params: {
    agent: SpecializedAgent<TInput, TOutput>;
    input: TInput;
    reviewId: string;
    caseId: string;
    activeProvider: LLMProviderMode;
    llmModeOverride?: 'auto' | 'mock' | 'live';
    fault?: AgentFaultSimulation;
    pushTrace: (
      partial: Omit<ExecutionTraceEvent, 'id' | 'reviewId' | 'caseId' | 'sequence' | 'timestamp'>
    ) => void;
  }): Promise<AgentRunRecord> {
    const { agent, input, reviewId, caseId, activeProvider, llmModeOverride, fault, pushTrace } = params;
    const maxRetries = this.config.agentMaxRetries;
    const totalMaxAttempts = 1 + maxRetries;
    const startedAtMs = Date.now();
    const startedAt = new Date(startedAtMs).toISOString();

    let lastError = 'Unknown error';
    let attempts = 0;

    for (let attempt = 1; attempt <= totalMaxAttempts; attempt++) {
      attempts = attempt;
      const attemptStartMs = Date.now();

      pushTrace({
        eventType: 'AGENT_STARTED',
        agentName: agent.metadata.name,
        status: 'INFO',
        attempt,
        durationMs: 0,
        message: `${agent.metadata.name} attempt ${attempt}/${totalMaxAttempts} started.`,
        inputSnapshot: input,
        outputSnapshot: null,
        errorMessage: null
      });

      try {
        let rawOutput: unknown;
        if (fault && attempt <= fault.failAttempts) {
          if (fault.faultType === 'TIMEOUT') {
            await withTimeout(sleep(200), 30, `${agent.metadata.name} (simulated timeout)`);
          } else if (fault.faultType === 'RUNTIME_ERROR') {
            throw new Error(`Simulated transient failure inside ${agent.metadata.name} (attempt ${attempt}).`);
          } else if (fault.faultType === 'MALFORMED_OUTPUT') {
            rawOutput = { unexpectedField: true, missingRequiredFields: 'invalid_schema_simulation' };
            // Validate strictly via Zod to trigger schema rejection & retry
            agent.outputSchema.parse(rawOutput);
          }
        }

        const result = await withTimeout(
          agent.execute(input, {
            llmClient: this.llmClient,
            llmModeOverride,
            attempt,
            timeoutMs: this.config.llmTimeoutMs
          }),
          this.config.llmTimeoutMs + 500,
          agent.metadata.name
        );

        // Strict output schema check even for mock/live responses
        const validated = agent.outputSchema.parse(result) as TOutput;
        const attemptDuration = Date.now() - attemptStartMs;

        pushTrace({
          eventType: 'AGENT_COMPLETED',
          agentName: agent.metadata.name,
          status: 'SUCCESS',
          attempt,
          durationMs: attemptDuration,
          message: `${agent.metadata.name} completed on attempt ${attempt}: ${validated.recommendation} (risk=${validated.riskScore}/100, confidence=${Math.round(validated.confidence * 100)}%).`,
          inputSnapshot: null,
          outputSnapshot: validated,
          errorMessage: null
        });

        const totalDuration = Date.now() - startedAtMs;
        return {
          id: newId('agr'),
          reviewId,
          caseId,
          agentName: agent.metadata.name,
          agentVersion: agent.metadata.version,
          goal: agent.metadata.goal,
          status: validated.status,
          recommendation: validated.recommendation,
          riskScore: validated.riskScore,
          confidence: validated.confidence,
          attempts,
          retried: attempts > 1,
          durationMs: totalDuration,
          providerMode: validated.providerMode,
          fallbackUsed: false,
          fallbackReason: null,
          inputPayload: input as Record<string, unknown>,
          outputPayload: validated,
          startedAt,
          completedAt: new Date().toISOString()
        };
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        const attemptDuration = Date.now() - attemptStartMs;

        pushTrace({
          eventType: 'AGENT_FAILED',
          agentName: agent.metadata.name,
          status: 'ERROR',
          attempt,
          durationMs: attemptDuration,
          message: `${agent.metadata.name} failed on attempt ${attempt}/${totalMaxAttempts}: ${lastError}`,
          inputSnapshot: null,
          outputSnapshot: null,
          errorMessage: lastError
        });

        if (attempt < totalMaxAttempts) {
          const backoffMs = Math.min(this.config.agentRetryBaseDelayMs * Math.pow(2, attempt - 1), 1500);
          pushTrace({
            eventType: 'AGENT_RETRY',
            agentName: agent.metadata.name,
            status: 'WARNING',
            attempt: attempt + 1,
            durationMs: backoffMs,
            message: `Scheduling retry ${attempt + 1}/${totalMaxAttempts} for ${agent.metadata.name} after ${backoffMs}ms backoff.`,
            inputSnapshot: null,
            outputSnapshot: null,
            errorMessage: lastError
          });
          await sleep(backoffMs);
        }
      }
    }

    // All retries exhausted -> Fail-closed degraded fallback output
    const fallbackOutput = agent.buildFallbackOutput(input, lastError, activeProvider);
    pushTrace({
      eventType: 'AGENT_FALLBACK',
      agentName: agent.metadata.name,
      status: 'WARNING',
      attempt: attempts,
      durationMs: Date.now() - startedAtMs,
      message: `${agent.metadata.name} exhausted ${attempts} attempt(s). Activated fail-closed fallback (recommendation=${fallbackOutput.recommendation}).`,
      inputSnapshot: null,
      outputSnapshot: fallbackOutput,
      errorMessage: lastError
    });

    this.repository.appendAuditLog({
      caseId,
      reviewId,
      eventType: 'AGENT_FALLBACK_ACTIVATED',
      actorType: 'AGENT',
      actorId: agent.metadata.name,
      summary: `${agent.metadata.name} fell back to manual review after ${attempts} failed attempts.`,
      details: { reason: lastError, attempts, providerMode: activeProvider }
    });

    return {
      id: newId('agr'),
      reviewId,
      caseId,
      agentName: agent.metadata.name,
      agentVersion: agent.metadata.version,
      goal: agent.metadata.goal,
      status: fallbackOutput.status,
      recommendation: fallbackOutput.recommendation,
      riskScore: fallbackOutput.riskScore,
      confidence: fallbackOutput.confidence,
      attempts,
      retried: attempts > 1,
      durationMs: Date.now() - startedAtMs,
      providerMode: activeProvider,
      fallbackUsed: true,
      fallbackReason: lastError,
      inputPayload: input as Record<string, unknown>,
      outputPayload: fallbackOutput,
      startedAt,
      completedAt: new Date().toISOString()
    };
  }
}
