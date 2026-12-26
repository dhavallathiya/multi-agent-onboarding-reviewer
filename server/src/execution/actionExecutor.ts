import type {
  CaseStatus,
  ExecutionActionRecord,
  ExecutionTraceEvent,
  HumanDecisionRequest,
  OnboardingCaseRecord,
  RecommendationDecision
} from '../../../shared/types.js';
import type { OnboardingRepository } from '../db/repository.js';
import type { PolicyEvaluationResult } from '../orchestrator/policyEngine.js';
import crypto from 'node:crypto';

export interface DeterministicOutcome {
  action: ExecutionActionRecord;
  updatedCase: OnboardingCaseRecord;
  autoExecuted: boolean;
  resultingCaseStatus: CaseStatus;
}

function decisionToStatus(decision: RecommendationDecision): CaseStatus {
  if (decision === 'APPROVE') return 'APPROVED';
  if (decision === 'REJECT') return 'REJECTED';
  return 'MANUAL_REVIEW_REQUIRED';
}

function decisionToActionType(decision: RecommendationDecision): ExecutionActionRecord['actionType'] {
  if (decision === 'APPROVE') return 'HUMAN_APPROVE_CASE';
  if (decision === 'REJECT') return 'HUMAN_REJECT_CASE';
  return 'HUMAN_REFER_MANUAL_REVIEW';
}

/**
 * Deterministic Execution Layer (Separation of Concerns).
 * AI Agents and the Orchestrator NEVER update onboarding case lifecycle status directly.
 * Only this layer executes state transitions, records execution_actions, and appends audit logs.
 */
export class ActionExecutor {
  constructor(private readonly repository: OnboardingRepository) {}

  executePostReviewAction(params: {
    caseRecord: OnboardingCaseRecord;
    reviewId: string;
    policy: PolicyEvaluationResult;
    autonomyMode: OnboardingCaseRecord['autonomyModeUsed'];
  }): DeterministicOutcome {
    const { caseRecord, reviewId, policy, autonomyMode } = params;
    const previousStatus = caseRecord.status;

    let actionType: ExecutionActionRecord['actionType'];
    let resultingCaseStatus: CaseStatus;
    let autoExecuted = false;
    let rationale: string;

    if (!policy.requiresHumanApproval && policy.finalRecommendation === 'APPROVE' && !policy.exceptionTriggered) {
      actionType = 'AUTO_APPROVE_CASE';
      resultingCaseStatus = 'AUTO_APPROVED';
      autoExecuted = true;
      rationale = `Deterministic auto-approval executed under EXCEPTION_ONLY autonomy mode (risk ${policy.overallRiskLevel}, score ${policy.overallRiskScore}/100, zero exceptions).`;
    } else if (policy.exceptionTriggered && autonomyMode === 'EXCEPTION_ONLY') {
      actionType = 'ESCALATE_MANUAL_REVIEW';
      resultingCaseStatus = 'MANUAL_REVIEW_REQUIRED';
      rationale = `Exception-based gate halted auto-execution and routed case for human review: ${policy.exceptionReasons.join('; ')}.`;
    } else {
      actionType = 'PAUSE_FOR_HUMAN_APPROVAL';
      resultingCaseStatus = 'AWAITING_HUMAN_APPROVAL';
      rationale = `Mandatory human approval gate active (${autonomyMode}). AI recommendation "${policy.finalRecommendation}" awaits compliance sign-off.`;
    }

    const action = this.repository.saveExecutionAction({
      caseId: caseRecord.id,
      reviewId,
      actionType,
      actorType: 'SYSTEM_DETERMINISTIC',
      actorId: 'deterministic-action-executor',
      previousStatus,
      newStatus: resultingCaseStatus,
      rationale,
      metadata: {
        autonomyMode,
        finalRecommendation: policy.finalRecommendation,
        overallRiskScore: policy.overallRiskScore,
        overallRiskLevel: policy.overallRiskLevel,
        exceptionTriggered: policy.exceptionTriggered,
        exceptionReasons: policy.exceptionReasons,
        autoExecuted
      }
    });

    const updatedCase = this.repository.updateCaseStatus(caseRecord.id, resultingCaseStatus, {
      latestRecommendation: policy.finalRecommendation,
      latestRiskLevel: policy.overallRiskLevel,
      latestReviewId: reviewId,
      autonomyModeUsed: autonomyMode
    });

    this.repository.appendAuditLog({
      caseId: caseRecord.id,
      reviewId,
      eventType: `EXECUTION_${actionType}`,
      actorType: 'EXECUTOR',
      actorId: 'deterministic-action-executor',
      summary: `${caseRecord.caseReference} transitioned ${previousStatus} → ${resultingCaseStatus} (${actionType}).`,
      details: {
        actionId: action.id,
        actionType,
        previousStatus,
        newStatus: resultingCaseStatus,
        autoExecuted,
        finalRecommendation: policy.finalRecommendation,
        exceptionReasons: policy.exceptionReasons
      }
    });

    return { action, updatedCase, autoExecuted, resultingCaseStatus };
  }

  executeHumanDecision(
    caseRecord: OnboardingCaseRecord,
    request: HumanDecisionRequest
  ): DeterministicOutcome {
    const previousStatus = caseRecord.status;
    const newStatus = decisionToStatus(request.decision);
    const actionType = decisionToActionType(request.decision);
    const isOverride =
      caseRecord.latestRecommendation !== null &&
      caseRecord.latestRecommendation !== request.decision;

    const rationale = isOverride
      ? `Human override (${caseRecord.latestRecommendation} → ${request.decision}) by ${request.reviewerName}: ${request.rationale}`
      : `Human confirmation (${request.decision}) by ${request.reviewerName}: ${request.rationale}`;

    const action = this.repository.saveExecutionAction({
      caseId: caseRecord.id,
      reviewId: request.reviewId,
      actionType,
      actorType: 'HUMAN_REVIEWER',
      actorId: request.reviewerName,
      previousStatus,
      newStatus,
      rationale,
      metadata: {
        decision: request.decision,
        aiRecommendation: caseRecord.latestRecommendation,
        isOverride
      }
    });

    const updatedCase = this.repository.updateCaseStatus(caseRecord.id, newStatus);
    this.repository.updateReviewResultingStatus(request.reviewId, newStatus, false);

    const traceEvent: ExecutionTraceEvent = {
      id: `trc-${crypto.randomUUID().slice(0, 12)}`,
      reviewId: request.reviewId,
      caseId: caseRecord.id,
      sequence: this.repository.getNextTraceSequence(request.reviewId),
      eventType: 'HUMAN_DECISION_RECORDED',
      agentName: 'HumanReviewer',
      status: isOverride ? 'WARNING' : 'SUCCESS',
      attempt: 1,
      durationMs: 0,
      message: rationale,
      inputSnapshot: {
        previousStatus,
        aiRecommendation: caseRecord.latestRecommendation
      },
      outputSnapshot: {
        decision: request.decision,
        newStatus,
        isOverride,
        reviewerName: request.reviewerName
      },
      errorMessage: null,
      timestamp: new Date().toISOString()
    };
    this.repository.appendTraceEvent(traceEvent);

    this.repository.appendAuditLog({
      caseId: caseRecord.id,
      reviewId: request.reviewId,
      eventType: isOverride ? 'HUMAN_OVERRIDE_EXECUTED' : 'HUMAN_APPROVAL_EXECUTED',
      actorType: 'USER',
      actorId: request.reviewerName,
      summary: `${caseRecord.caseReference} ${isOverride ? 'overridden' : 'confirmed'} to ${newStatus} by ${request.reviewerName}.`,
      details: {
        actionId: action.id,
        previousStatus,
        newStatus,
        aiRecommendation: caseRecord.latestRecommendation,
        humanDecision: request.decision,
        isOverride,
        rationale: request.rationale
      }
    });

    return { action, updatedCase, autoExecuted: false, resultingCaseStatus: newStatus };
  }
}
