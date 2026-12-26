import type {
  AgentFinding,
  AgentMetadata,
  BasicRiskIndicators,
  CustomerProfile,
  EmploymentFinancialOutput,
  IdentityAgentOutput,
  LLMProviderMode,
  RecommendationDecision,
  RiskComplianceOutput,
  RiskLevel
} from '../../../shared/types.js';
import { riskComplianceOutputSchema } from '../validation/schemas.js';
import {
  type AgentExecutionContext,
  type SpecializedAgent,
  clampConfidence,
  clampScore
} from './baseAgent.js';

export interface RiskComplianceAgentInput {
  caseReference: string;
  customerProfile: Pick<
    CustomerProfile,
    'fullName' | 'nationality' | 'accountType' | 'expectedMonthlyDepositUsd' | 'expectedInternationalTransfers'
  >;
  basicRiskIndicators: BasicRiskIndicators;
  identityResult: Pick<
    IdentityAgentOutput,
    'status' | 'recommendation' | 'riskScore' | 'handoffContext' | 'missingEvidence'
  >;
  employmentResult: Pick<
    EmploymentFinancialOutput,
    'status' | 'recommendation' | 'riskScore' | 'handoffContext' | 'missingEvidence'
  >;
}

function toRiskLevel(score: number): RiskLevel {
  if (score >= 75) return 'CRITICAL';
  if (score >= 50) return 'HIGH';
  if (score >= 22) return 'MEDIUM';
  return 'LOW';
}

export class RiskComplianceAgent
  implements SpecializedAgent<RiskComplianceAgentInput, RiskComplianceOutput>
{
  readonly metadata: AgentMetadata = {
    name: 'RiskComplianceAgent',
    displayName: 'Risk, AML & Compliance Agent',
    version: '1.3.0',
    goal: 'Screen sanctions, PEP exposure, adverse media, jurisdictional risk, and synthesize cross-agent conflicts into a compliance risk posture.',
    responsibility:
      'Consume structured hand-offs from IdentityVerificationAgent and EmploymentFinancialAgent, evaluate AML/CFT typologies, detect inter-agent recommendation conflicts, and emit compliance-grade risk classification.',
    inputContract: [
      'customerProfile (nationality, cross-border expectations)',
      'basicRiskIndicators (PEP, sanctions, adverse media, velocity, closures)',
      'identityResult hand-off (status, recommendation, riskScore, handoffContext)',
      'employmentResult hand-off (status, recommendation, riskScore, handoffContext)'
    ],
    outputFields: [
      'overallRiskLevel',
      'sanctionsScreeningPassed',
      'pepScreeningPassed',
      'crossAgentConflicts[]',
      'amlRedFlags[]',
      'findings[]',
      'missingEvidence[]'
    ],
    timeoutMs: 12000,
    maxRetries: 2
  };

  readonly outputSchema = riskComplianceOutputSchema;

  buildSystemPrompt(): string {
    return [
      'You are RiskComplianceAgent, a senior banking AML/CFT and regulatory compliance reviewer.',
      'Your task is strictly read-only risk synthesis using upstream agent hand-offs and screening indicators.',
      'Return ONLY a valid JSON object matching the exact RiskComplianceOutput contract:',
      '{ agentName: "RiskComplianceAgent", status: "COMPLETED", recommendation: "APPROVE"|"REJECT"|"REFER_MANUAL_REVIEW", riskScore: 0-100, confidence: 0-1, overallRiskLevel: "LOW"|"MEDIUM"|"HIGH"|"CRITICAL", sanctionsScreeningPassed: boolean, pepScreeningPassed: boolean, crossAgentConflicts: string[], amlRedFlags: string[], findings: [{ code, title, detail, severity: "INFO"|"WARNING"|"CRITICAL", fieldPath? }], missingEvidence: string[], summary: string, providerMode: "openai"|"gemini" }.',
      'Sanctions hits or direct PEP combined with tampering/high-risk jurisdictions require REJECT. Indirect PEP or upstream agent conflicts require REFER_MANUAL_REVIEW.'
    ].join(' ');
  }

  buildUserPrompt(input: RiskComplianceAgentInput): string {
    return `Synthesize AML/compliance risk using this case and upstream agent hand-offs:\n${JSON.stringify(input, null, 2)}`;
  }

  async execute(
    input: RiskComplianceAgentInput,
    context: AgentExecutionContext
  ): Promise<RiskComplianceOutput> {
    const activeMode = context.llmClient.getActiveMode(context.llmModeOverride);
    if (activeMode !== 'mock') {
      const llmRes = await context.llmClient.generateStructuredJson(
        {
          systemPrompt: this.buildSystemPrompt(),
          userPrompt: this.buildUserPrompt(input),
          timeoutMs: context.timeoutMs
        },
        context.llmModeOverride
      );
      return this.outputSchema.parse({
        ...(llmRes.rawJson as Record<string, unknown>),
        agentName: 'RiskComplianceAgent',
        status: 'COMPLETED',
        providerMode: llmRes.providerMode
      });
    }

    return this.evaluateDeterministicMock(input, 'mock');
  }

  private evaluateDeterministicMock(
    input: RiskComplianceAgentInput,
    providerMode: LLMProviderMode
  ): RiskComplianceOutput {
    const findings: AgentFinding[] = [];
    const amlRedFlags: string[] = [];
    const crossAgentConflicts: string[] = [];
    const missingEvidence: string[] = [];
    let riskScore = 4;
    let confidence = 0.96;

    const { basicRiskIndicators: risk, identityResult, employmentResult, customerProfile } = input;

    // 1. Sanctions screening (hard regulatory stop)
    const sanctionsScreeningPassed = !risk.sanctionsHit;
    if (risk.sanctionsHit) {
      riskScore += 65;
      const listName = risk.sanctionsListMatched || 'SANCTIONS_WATCHLIST';
      amlRedFlags.push(`Sanctions watchlist hit (${listName})`);
      findings.push({
        code: 'SANCTIONS_HIT',
        title: 'Sanctions Watchlist Match',
        detail: `Matched synthetic watchlist "${listName}". Onboarding must be blocked under AML/sanctions policy.`,
        severity: 'CRITICAL',
        fieldPath: 'basicRiskIndicators.sanctionsHit'
      });
    } else {
      findings.push({
        code: 'SANCTIONS_CLEAR',
        title: 'Sanctions Screening Clear',
        detail: 'No hits found across synthetic global sanctions screening lists.',
        severity: 'INFO',
        fieldPath: 'basicRiskIndicators.sanctionsHit'
      });
    }

    // 2. PEP screening
    const pepScreeningPassed = !risk.pepMatch;
    if (risk.pepMatch) {
      if (risk.pepRelationship === 'DIRECT_PEP') {
        riskScore += 28;
        amlRedFlags.push('Direct Politically Exposed Person (PEP)');
        findings.push({
          code: 'PEP_DIRECT',
          title: 'Direct PEP Match',
          detail: 'Applicant is identified as a Direct PEP; senior compliance sign-off & EDD mandatory.',
          severity: 'CRITICAL',
          fieldPath: 'basicRiskIndicators.pepRelationship'
        });
      } else {
        riskScore += 18;
        confidence -= 0.05;
        amlRedFlags.push(`Indirect PEP relationship (${risk.pepRelationship})`);
        missingEvidence.push('Enhanced Due Diligence (EDD) clearance for PEP associate/family relationship');
        findings.push({
          code: 'PEP_INDIRECT',
          title: `Indirect PEP Hit (${risk.pepRelationship})`,
          detail: 'Applicant flagged as close associate/family member of a PEP. Requires manual EDD confirmation.',
          severity: 'WARNING',
          fieldPath: 'basicRiskIndicators.pepRelationship'
        });
      }
    }

    // 3. Adverse media, jurisdiction, prior closures, velocity, device mismatch
    if (risk.adverseMediaFlag) {
      riskScore += 18;
      amlRedFlags.push('Adverse media indicator present');
      findings.push({
        code: 'ADVERSE_MEDIA',
        title: 'Adverse Media Alert',
        detail: 'Synthetic negative news screening flagged potential financial crime/regulatory coverage.',
        severity: 'CRITICAL',
        fieldPath: 'basicRiskIndicators.adverseMediaFlag'
      });
    }

    if (risk.highRiskJurisdiction) {
      riskScore += 20;
      amlRedFlags.push('High-risk jurisdiction exposure');
      findings.push({
        code: 'HIGH_RISK_JURISDICTION',
        title: 'High-Risk Jurisdiction',
        detail: 'Applicant nationality, address, or document issuing country maps to an elevated-risk jurisdiction.',
        severity: 'CRITICAL',
        fieldPath: 'basicRiskIndicators.highRiskJurisdiction'
      });
    }

    if (risk.previousAccountClosures) {
      riskScore += 18;
      amlRedFlags.push('Previous forced/risk-based account closure');
      findings.push({
        code: 'PRIOR_ACCOUNT_CLOSURE',
        title: 'Prior Account Closure History',
        detail: 'Applicant has a record of prior banking relationship closure.',
        severity: 'CRITICAL',
        fieldPath: 'basicRiskIndicators.previousAccountClosures'
      });
    }

    if (risk.velocityAlertTriggered) {
      riskScore += 12;
      amlRedFlags.push('Application velocity anomaly');
      findings.push({
        code: 'VELOCITY_ALERT',
        title: 'Onboarding Velocity Alert',
        detail: 'Multiple onboarding attempts detected within a short window.',
        severity: 'WARNING',
        fieldPath: 'basicRiskIndicators.velocityAlertTriggered'
      });
    }

    if (risk.deviceMismatchFlag) {
      riskScore += 10;
      amlRedFlags.push('Device fingerprint mismatch');
      findings.push({
        code: 'DEVICE_MISMATCH',
        title: 'Device Fingerprint Anomaly',
        detail: 'Session device/proxy profile diverges from declared residential location.',
        severity: 'WARNING',
        fieldPath: 'basicRiskIndicators.deviceMismatchFlag'
      });
    }

    // 4. Cross-agent hand-off synthesis & conflict detection
    const upstreamRecs = new Set([identityResult.recommendation, employmentResult.recommendation]);
    if (upstreamRecs.size > 1) {
      crossAgentConflicts.push(
        `Divergent upstream recommendations: Identity=${identityResult.recommendation}, Employment=${employmentResult.recommendation}`
      );
      findings.push({
        code: 'CROSS_AGENT_CONFLICT',
        title: 'Cross-Agent Recommendation Divergence',
        detail: `IdentityVerificationAgent recommended ${identityResult.recommendation} while EmploymentFinancialAgent recommended ${employmentResult.recommendation}.`,
        severity: 'WARNING'
      });
    }

    if (identityResult.status !== 'COMPLETED' || employmentResult.status !== 'COMPLETED') {
      riskScore += 12;
      confidence -= 0.12;
      crossAgentConflicts.push('One or more upstream agents executed in degraded fallback mode.');
      findings.push({
        code: 'UPSTREAM_AGENT_DEGRADED',
        title: 'Upstream Agent Degraded Mode',
        detail: `Upstream statuses: Identity=${identityResult.status}, Employment=${employmentResult.status}. Automated approval blocked.`,
        severity: 'WARNING'
      });
    }

    if (
      customerProfile.expectedInternationalTransfers &&
      (employmentResult.handoffContext.highRiskSourceOfFunds || risk.highRiskJurisdiction)
    ) {
      riskScore += 14;
      amlRedFlags.push('Cross-border transfers paired with high-risk funds/jurisdiction');
      findings.push({
        code: 'CROSS_BORDER_AML_COMPOUND',
        title: 'Compounded Cross-Border AML Risk',
        detail: 'Expected international wire activity combined with elevated source-of-funds or jurisdiction risk.',
        severity: 'CRITICAL'
      });
    }

    // Incorporate weighted upstream risk pressure
    const avgUpstreamRisk = (identityResult.riskScore + employmentResult.riskScore) / 2;
    const blendedRiskScore = clampScore(Math.max(riskScore, riskScore * 0.65 + avgUpstreamRisk * 0.45));
    const overallRiskLevel = toRiskLevel(blendedRiskScore);

    let recommendation: RecommendationDecision = 'APPROVE';
    if (
      risk.sanctionsHit ||
      blendedRiskScore >= 68 ||
      (risk.pepMatch && risk.pepRelationship === 'DIRECT_PEP' && risk.highRiskJurisdiction)
    ) {
      recommendation = 'REJECT';
    } else if (
      blendedRiskScore >= 22 ||
      risk.pepMatch ||
      crossAgentConflicts.length > 0 ||
      identityResult.recommendation !== 'APPROVE' ||
      employmentResult.recommendation !== 'APPROVE'
    ) {
      recommendation = 'REFER_MANUAL_REVIEW';
    }

    const summary =
      recommendation === 'APPROVE'
        ? `Compliance screening clear (${overallRiskLevel} risk, ${blendedRiskScore}/100). No sanctions, PEP, or AML alerts detected across upstream agent hand-offs.`
        : recommendation === 'REJECT'
          ? `Critical compliance risk (${overallRiskLevel}, ${blendedRiskScore}/100): ${amlRedFlags.slice(0, 3).join('; ')}.`
          : `Compliance requires human review (${overallRiskLevel}, ${blendedRiskScore}/100) due to ${
              amlRedFlags.length > 0 ? amlRedFlags.join(', ') : 'cross-agent findings/incomplete evidence'
            }.`;

    return {
      agentName: 'RiskComplianceAgent',
      status: 'COMPLETED',
      recommendation,
      riskScore: blendedRiskScore,
      confidence: clampConfidence(confidence),
      overallRiskLevel,
      sanctionsScreeningPassed,
      pepScreeningPassed,
      crossAgentConflicts,
      amlRedFlags,
      findings,
      missingEvidence,
      summary,
      providerMode
    };
  }

  buildFallbackOutput(
    input: RiskComplianceAgentInput,
    reason: string,
    providerMode: LLMProviderMode
  ): RiskComplianceOutput {
    const sanctionsHit = input.basicRiskIndicators.sanctionsHit;
    return {
      agentName: 'RiskComplianceAgent',
      status: 'DEGRADED_FALLBACK',
      recommendation: sanctionsHit ? 'REJECT' : 'REFER_MANUAL_REVIEW',
      riskScore: sanctionsHit ? 90 : 60,
      confidence: 0.2,
      overallRiskLevel: sanctionsHit ? 'CRITICAL' : 'HIGH',
      sanctionsScreeningPassed: !sanctionsHit,
      pepScreeningPassed: !input.basicRiskIndicators.pepMatch,
      crossAgentConflicts: ['RiskComplianceAgent executed fallback due to runtime failure/timeout'],
      amlRedFlags: sanctionsHit ? ['Sanctions hit flagged during fail-safe fallback'] : [],
      findings: [
        {
          code: 'AGENT_FALLBACK_RISK',
          title: 'Risk Compliance Agent Degraded Fallback Activated',
          detail: `Automated compliance evaluation could not complete after retries (${reason}). Fail-closed escalation triggered.`,
          severity: 'CRITICAL'
        }
      ],
      missingEvidence: ['Manual AML/compliance sign-off required due to agent outage'],
      summary: 'RiskComplianceAgent failed after retries; fail-closed compliance policy blocks auto-approval.',
      providerMode,
      fallbackReason: reason
    };
  }
}
