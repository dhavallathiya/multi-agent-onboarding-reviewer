import type {
  AgentRunRecord,
  AutonomyMode,
  EmploymentFinancialOutput,
  IdentityAgentOutput,
  RecommendationDecision,
  RiskComplianceOutput,
  RiskLevel
} from '../../../shared/types.js';

export interface PolicyEvaluationInput {
  autonomyMode: AutonomyMode;
  identityOutput: IdentityAgentOutput;
  employmentOutput: EmploymentFinancialOutput;
  riskOutput: RiskComplianceOutput;
  agentRuns: AgentRunRecord[];
  sanctionsHit: boolean;
}

export interface PolicyEvaluationResult {
  finalRecommendation: RecommendationDecision;
  overallRiskScore: number;
  overallRiskLevel: RiskLevel;
  confidence: number;
  hasAgentFailures: boolean;
  hasConflicts: boolean;
  exceptionTriggered: boolean;
  exceptionReasons: string[];
  requiresHumanApproval: boolean;
  explanation: string;
}

function classifyRiskLevel(score: number): RiskLevel {
  if (score >= 75) return 'CRITICAL';
  if (score >= 50) return 'HIGH';
  if (score >= 22) return 'MEDIUM';
  return 'LOW';
}

/**
 * Pure, deterministic PolicyEngine that consolidates typed multi-agent outputs
 * into an audit-friendly recommendation and evaluates autonomy gating rules.
 */
export function evaluateConsolidatedPolicy(input: PolicyEvaluationInput): PolicyEvaluationResult {
  const { autonomyMode, identityOutput, employmentOutput, riskOutput, agentRuns, sanctionsHit } = input;

  const weightedRiskScore = Math.round(
    identityOutput.riskScore * 0.3 +
      employmentOutput.riskScore * 0.25 +
      riskOutput.riskScore * 0.45
  );
  const overallRiskScore = Math.max(weightedRiskScore, sanctionsHit ? 85 : 0);
  const overallRiskLevel = classifyRiskLevel(overallRiskScore);

  const avgConfidence =
    Math.round(
      ((identityOutput.confidence + employmentOutput.confidence + riskOutput.confidence) / 3) * 100
    ) / 100;

  const degradedRuns = agentRuns.filter((r) => r.status !== 'COMPLETED');
  const hasAgentFailures = degradedRuns.length > 0;

  const recommendations = [
    identityOutput.recommendation,
    employmentOutput.recommendation,
    riskOutput.recommendation
  ];
  const uniqueRecs = new Set(recommendations);
  const hasConflicts = uniqueRecs.size > 1 || riskOutput.crossAgentConflicts.length > 0;

  // Consolidated decision precedence (conservative fail-closed banking policy)
  let finalRecommendation: RecommendationDecision;
  if (hasAgentFailures) {
    finalRecommendation = sanctionsHit ? 'REJECT' : 'REFER_MANUAL_REVIEW';
  } else if (
    sanctionsHit ||
    riskOutput.recommendation === 'REJECT' ||
    (identityOutput.recommendation === 'REJECT' && employmentOutput.recommendation === 'REJECT') ||
    overallRiskScore >= 68
  ) {
    finalRecommendation = 'REJECT';
  } else if (
    uniqueRecs.size === 1 &&
    identityOutput.recommendation === 'APPROVE' &&
    overallRiskScore < 22 &&
    avgConfidence >= 0.8
  ) {
    finalRecommendation = 'APPROVE';
  } else {
    finalRecommendation = 'REFER_MANUAL_REVIEW';
  }

  // Exception triggers for EXCEPTION_ONLY autonomy mode
  const exceptionReasons: string[] = [];
  if (hasAgentFailures) {
    exceptionReasons.push(
      `Agent degradation/fallback detected: ${degradedRuns.map((r) => r.agentName).join(', ')}`
    );
  }
  if (hasConflicts) {
    exceptionReasons.push('Conflicting recommendations across specialised agents');
  }
  if (finalRecommendation !== 'APPROVE') {
    exceptionReasons.push(`Final recommendation is ${finalRecommendation} (not clean APPROVE)`);
  }
  if (overallRiskLevel !== 'LOW') {
    exceptionReasons.push(`Risk level is ${overallRiskLevel} (score ${overallRiskScore}/100)`);
  }
  if (avgConfidence < 0.8) {
    exceptionReasons.push(`Average agent confidence (${Math.round(avgConfidence * 100)}%) is below 80% threshold`);
  }
  if (riskOutput.amlRedFlags.length > 0) {
    exceptionReasons.push(`AML/PEP indicators present: ${riskOutput.amlRedFlags.join(', ')}`);
  }

  const exceptionTriggered = exceptionReasons.length > 0;
  const requiresHumanApproval =
    autonomyMode === 'HUMAN_APPROVAL_REQUIRED' || exceptionTriggered;

  // Human-readable, audit-friendly explanation
  const bulletLines: string[] = [
    `Consolidated Decision: ${finalRecommendation.replace(/_/g, ' ')} (Risk: ${overallRiskLevel}, Score: ${overallRiskScore}/100, Confidence: ${Math.round(avgConfidence * 100)}%).`,
    `• IdentityVerificationAgent (${identityOutput.status}): ${identityOutput.recommendation} — ${identityOutput.summary}`,
    `• EmploymentFinancialAgent (${employmentOutput.status}): ${employmentOutput.recommendation} — ${employmentOutput.summary}`,
    `• RiskComplianceAgent (${riskOutput.status}): ${riskOutput.recommendation} — ${riskOutput.summary}`
  ];

  if (exceptionTriggered) {
    bulletLines.push(`• Exception Triggers: ${exceptionReasons.join('; ')}.`);
  }

  bulletLines.push(
    autonomyMode === 'EXCEPTION_ONLY' && !exceptionTriggered
      ? '• Autonomy Policy (EXCEPTION_ONLY): All checks clean and unanimous with low risk — eligible for deterministic auto-approval.'
      : `• Autonomy Policy (${autonomyMode}): Paused before final account activation; human compliance approval required.`
  );

  return {
    finalRecommendation,
    overallRiskScore,
    overallRiskLevel,
    confidence: avgConfidence,
    hasAgentFailures,
    hasConflicts,
    exceptionTriggered,
    exceptionReasons,
    requiresHumanApproval,
    explanation: bulletLines.join('\n')
  };
}
