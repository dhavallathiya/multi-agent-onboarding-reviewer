import type {
  AgentFinding,
  AgentMetadata,
  CustomerProfile,
  EmploymentFinancialInfo,
  EmploymentFinancialOutput,
  LLMProviderMode,
  RecommendationDecision,
  SupportingDocument
} from '../../../shared/types.js';
import { employmentFinancialOutputSchema } from '../validation/schemas.js';
import {
  type AgentExecutionContext,
  type SpecializedAgent,
  clampConfidence,
  clampScore
} from './baseAgent.js';

export interface EmploymentAgentInput {
  caseReference: string;
  customerProfile: Pick<
    CustomerProfile,
    'fullName' | 'accountType' | 'customerSegment' | 'expectedMonthlyDepositUsd' | 'expectedInternationalTransfers'
  >;
  employmentFinancialInfo: EmploymentFinancialInfo;
  supportingDocuments: SupportingDocument[];
  identityHandoff: {
    verifiedFullName: string;
    hasIdentityConflict: boolean;
    issuingCountry: string;
  };
}

export class EmploymentFinancialAgent
  implements SpecializedAgent<EmploymentAgentInput, EmploymentFinancialOutput>
{
  readonly metadata: AgentMetadata = {
    name: 'EmploymentFinancialAgent',
    displayName: 'Employment & Financial Profile Agent',
    version: '1.1.0',
    goal: 'Validate employer authenticity, income plausibility, deposit-to-income ratio, tax compliance, and source-of-funds legitimacy.',
    responsibility:
      'Compare declared vs verified income, evaluate tenure and industry risk, verify supporting income/tax documents, detect implausible cash flow expectations, and pass financial risk signals downstream.',
    inputContract: [
      'customerProfile (accountType, segment, expectedMonthlyDepositUsd)',
      'employmentFinancialInfo (employer, income, sourceOfFunds, taxStatus)',
      'supportingDocuments (INCOME_PROOF, TAX_RECORD, BUSINESS_REG)',
      'identityHandoff (verifiedFullName, hasIdentityConflict)'
    ],
    outputFields: [
      'employmentVerified',
      'incomeConsistencyPassed',
      'incomeVariancePct',
      'sourceOfFundsPlausible',
      'findings[]',
      'missingEvidence[]',
      'handoffContext'
    ],
    timeoutMs: 12000,
    maxRetries: 2
  };

  readonly outputSchema = employmentFinancialOutputSchema;

  buildSystemPrompt(): string {
    return [
      'You are EmploymentFinancialAgent, a banking financial due diligence specialist.',
      'Your task is strictly read-only analysis of synthetic onboarding data.',
      'Return ONLY a valid JSON object matching the exact EmploymentFinancialOutput contract:',
      '{ agentName: "EmploymentFinancialAgent", status: "COMPLETED", recommendation: "APPROVE"|"REJECT"|"REFER_MANUAL_REVIEW", riskScore: 0-100, confidence: 0-1, employmentVerified: boolean, incomeConsistencyPassed: boolean, incomeVariancePct: number|null, sourceOfFundsPlausible: boolean, findings: [{ code, title, detail, severity: "INFO"|"WARNING"|"CRITICAL", fieldPath? }], missingEvidence: string[], summary: string, handoffContext: { annualDeclaredIncomeUsd, verifiedIncomeUsd, expectedAnnualDepositRatio, highRiskSourceOfFunds, employmentRiskSignal }, providerMode: "openai"|"gemini" }.',
      'Evaluate income variance, unverified employers, cash-intensive source of funds, missing tax records, and deposit-to-income anomalies.'
    ].join(' ');
  }

  buildUserPrompt(input: EmploymentAgentInput): string {
    return `Analyze this synthetic employment & financial profile and return the structured JSON evaluation:\n${JSON.stringify(input, null, 2)}`;
  }

  async execute(
    input: EmploymentAgentInput,
    context: AgentExecutionContext
  ): Promise<EmploymentFinancialOutput> {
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
        agentName: 'EmploymentFinancialAgent',
        status: 'COMPLETED',
        providerMode: llmRes.providerMode
      });
    }

    return this.evaluateDeterministicMock(input, 'mock');
  }

  private evaluateDeterministicMock(
    input: EmploymentAgentInput,
    providerMode: LLMProviderMode
  ): EmploymentFinancialOutput {
    const findings: AgentFinding[] = [];
    const missingEvidence: string[] = [];
    let riskScore = 5;
    let confidence = 0.95;

    const { employmentFinancialInfo: fin, customerProfile, supportingDocuments } = input;

    // 1. Employer verification
    const employmentVerified = fin.employerVerificationStatus === 'VERIFIED';
    let employmentRiskSignal = false;
    if (fin.employerVerificationStatus === 'UNVERIFIABLE' || fin.employerVerificationStatus === 'MISMATCH') {
      riskScore += 32;
      employmentRiskSignal = true;
      findings.push({
        code: 'EMPLOYER_UNVERIFIABLE',
        title: `Employer Verification ${fin.employerVerificationStatus}`,
        detail: `Could not confirm active registration/employment with "${fin.employerOrCompanyName}".`,
        severity: 'CRITICAL',
        fieldPath: 'employmentFinancialInfo.employerVerificationStatus'
      });
    } else if (fin.employerVerificationStatus === 'PENDING') {
      riskScore += 14;
      confidence -= 0.08;
      employmentRiskSignal = true;
      missingEvidence.push('Independent employer/business registration confirmation');
      findings.push({
        code: 'EMPLOYER_PENDING',
        title: 'Employer Verification Pending',
        detail: `Employment confirmation for "${fin.employerOrCompanyName}" is still awaiting verification.`,
        severity: 'WARNING',
        fieldPath: 'employmentFinancialInfo.employerVerificationStatus'
      });
    } else {
      findings.push({
        code: 'EMPLOYER_VERIFIED',
        title: 'Employer Confirmed',
        detail: `Verified active relationship with "${fin.employerOrCompanyName}" (${fin.tenureMonths} months tenure).`,
        severity: 'INFO',
        fieldPath: 'employmentFinancialInfo.employerOrCompanyName'
      });
    }

    // 2. Tenure check
    if (fin.tenureMonths < 3 && fin.employmentStatus !== 'RETIRED') {
      riskScore += 10;
      confidence -= 0.04;
      findings.push({
        code: 'SHORT_TENURE',
        title: 'Very Short Employment Tenure',
        detail: `Applicant has only ${fin.tenureMonths} month(s) with current employer/business.`,
        severity: 'WARNING',
        fieldPath: 'employmentFinancialInfo.tenureMonths'
      });
    }

    // 3. Declared vs verified income
    let incomeVariancePct: number | null = null;
    let incomeConsistencyPassed = true;

    if (fin.verifiedIncomeUsd === null) {
      riskScore += 15;
      confidence -= 0.1;
      incomeConsistencyPassed = false;
      missingEvidence.push('Verified payroll slips, bank statements, or tax return income proof');
      findings.push({
        code: 'INCOME_UNVERIFIED',
        title: 'Income Proof Incomplete',
        detail: `Declared annual income of $${fin.annualDeclaredIncomeUsd.toLocaleString()} has no finalized verified figure yet.`,
        severity: 'WARNING',
        fieldPath: 'employmentFinancialInfo.verifiedIncomeUsd'
      });
    } else if (fin.annualDeclaredIncomeUsd > 0) {
      incomeVariancePct =
        Math.round(
          ((fin.annualDeclaredIncomeUsd - fin.verifiedIncomeUsd) / fin.annualDeclaredIncomeUsd) * 1000
        ) / 10;

      if (incomeVariancePct > 50) {
        riskScore += 28;
        incomeConsistencyPassed = false;
        employmentRiskSignal = true;
        findings.push({
          code: 'INCOME_DISCREPANCY_SEVERE',
          title: 'Severe Income Variance',
          detail: `Declared income ($${fin.annualDeclaredIncomeUsd.toLocaleString()}) exceeds verified income ($${fin.verifiedIncomeUsd.toLocaleString()}) by ${incomeVariancePct}%.`,
          severity: 'CRITICAL',
          fieldPath: 'employmentFinancialInfo.verifiedIncomeUsd'
        });
      } else if (incomeVariancePct > 20) {
        riskScore += 16;
        confidence -= 0.06;
        incomeConsistencyPassed = false;
        missingEvidence.push('Explanation/audited statements for gap between declared and verified income');
        findings.push({
          code: 'INCOME_VARIANCE_MATERIAL',
          title: 'Material Income Variance',
          detail: `Declared income exceeds verified figure by ${incomeVariancePct}% ($${fin.annualDeclaredIncomeUsd.toLocaleString()} vs $${fin.verifiedIncomeUsd.toLocaleString()}).`,
          severity: 'WARNING',
          fieldPath: 'employmentFinancialInfo.verifiedIncomeUsd'
        });
      } else {
        findings.push({
          code: 'INCOME_CONSISTENT',
          title: 'Declared Income Matches Evidence',
          detail: `Variance between declared ($${fin.annualDeclaredIncomeUsd.toLocaleString()}) and verified ($${fin.verifiedIncomeUsd.toLocaleString()}) income is ${incomeVariancePct}%.`,
          severity: 'INFO',
          fieldPath: 'employmentFinancialInfo.verifiedIncomeUsd'
        });
      }
    }

    // 4. Expected annual deposit-to-income ratio
    const annualExpectedDeposits = customerProfile.expectedMonthlyDepositUsd * 12;
    const baseIncome = Math.max(fin.verifiedIncomeUsd ?? fin.annualDeclaredIncomeUsd, 1);
    const expectedAnnualDepositRatio = Math.round((annualExpectedDeposits / baseIncome) * 100) / 100;

    if (expectedAnnualDepositRatio > 1.5) {
      riskScore += 22;
      employmentRiskSignal = true;
      findings.push({
        code: 'DEPOSIT_RATIO_ANOMALY',
        title: 'Deposits Disproportionate to Income',
        detail: `Expected annual deposits ($${annualExpectedDeposits.toLocaleString()}) are ${expectedAnnualDepositRatio}x verified/declared annual income.`,
        severity: 'CRITICAL',
        fieldPath: 'customerProfile.expectedMonthlyDepositUsd'
      });
    } else if (expectedAnnualDepositRatio > 1.0) {
      riskScore += 10;
      findings.push({
        code: 'DEPOSIT_RATIO_ELEVATED',
        title: 'Elevated Deposit-to-Income Ratio',
        detail: `Expected annual deposits are ${expectedAnnualDepositRatio}x annual income.`,
        severity: 'WARNING',
        fieldPath: 'customerProfile.expectedMonthlyDepositUsd'
      });
    }

    // 5. Source of funds & industry check
    const highRiskSourceOfFunds = fin.sourceOfFunds === 'CASH_INTENSIVE';
    const suspiciousIndustry = /unregulated|cash exchange|shell|anonymous/i.test(
      `${fin.industrySector} ${fin.employerOrCompanyName}`
    );

    if (highRiskSourceOfFunds) {
      riskScore += 24;
      employmentRiskSignal = true;
      findings.push({
        code: 'SOF_CASH_INTENSIVE',
        title: 'High-Risk Cash-Intensive Source of Funds',
        detail: 'Applicant declared cash-intensive source of funds requiring Enhanced Due Diligence (EDD).',
        severity: 'CRITICAL',
        fieldPath: 'employmentFinancialInfo.sourceOfFunds'
      });
    }

    if (suspiciousIndustry) {
      riskScore += 22;
      employmentRiskSignal = true;
      findings.push({
        code: 'HIGH_RISK_INDUSTRY',
        title: 'Elevated Industry / Entity Risk',
        detail: `Business sector/entity "${fin.industrySector}" exhibits elevated financial crime typology indicators.`,
        severity: 'CRITICAL',
        fieldPath: 'employmentFinancialInfo.industrySector'
      });
    }

    // 6. Tax filing status & flagged docs
    if (fin.taxFilingStatus === 'NOT_PROVIDED') {
      riskScore += 14;
      missingEvidence.push('Recent tax return or official tax acknowledgement');
      findings.push({
        code: 'TAX_RECORD_MISSING',
        title: 'Tax Filing Record Missing',
        detail: 'No tax filing record supplied to substantiate ongoing income.',
        severity: 'WARNING',
        fieldPath: 'employmentFinancialInfo.taxFilingStatus'
      });
    } else if (fin.taxFilingStatus === 'DELAYED') {
      riskScore += 8;
      findings.push({
        code: 'TAX_FILING_DELAYED',
        title: 'Delayed Tax Filing Status',
        detail: 'Applicant reported delayed tax filing; request latest filed acknowledgement.',
        severity: 'WARNING',
        fieldPath: 'employmentFinancialInfo.taxFilingStatus'
      });
    }

    const flaggedBusinessDocs = supportingDocuments.filter(
      (d) => (d.category === 'BUSINESS_REG' || d.category === 'INCOME_PROOF' || d.category === 'TAX_RECORD') && d.verificationState === 'FLAGGED'
    );
    if (flaggedBusinessDocs.length > 0) {
      riskScore += 16;
      findings.push({
        code: 'FIN_DOCS_FLAGGED',
        title: 'Flagged Financial/Business Document',
        detail: `Document(s) flagged: ${flaggedBusinessDocs.map((d) => d.fileName).join(', ')}.`,
        severity: 'CRITICAL',
        fieldPath: 'supportingDocuments'
      });
    }

    const normalizedRisk = clampScore(riskScore);
    const normalizedConfidence = clampConfidence(confidence);
    const sourceOfFundsPlausible = !highRiskSourceOfFunds && !suspiciousIndustry && expectedAnnualDepositRatio <= 1.5;

    let recommendation: RecommendationDecision = 'APPROVE';
    if (normalizedRisk >= 60 || (highRiskSourceOfFunds && fin.employerVerificationStatus === 'UNVERIFIABLE')) {
      recommendation = 'REJECT';
    } else if (normalizedRisk >= 22 || !employmentVerified || !incomeConsistencyPassed || !sourceOfFundsPlausible) {
      recommendation = 'REFER_MANUAL_REVIEW';
    }

    const summary =
      recommendation === 'APPROVE'
        ? `Employment verified with "${fin.employerOrCompanyName}" and income matches supporting evidence (deposit ratio ${expectedAnnualDepositRatio}x).`
        : recommendation === 'REJECT'
          ? `Severe employment/financial anomalies (risk ${normalizedRisk}/100): ${findings
              .filter((f) => f.severity === 'CRITICAL')
              .map((f) => f.title)
              .join('; ')}.`
          : `Financial profile requires additional verification (${missingEvidence.length} missing document(s), variance ${incomeVariancePct ?? 'N/A'}%).`;

    return {
      agentName: 'EmploymentFinancialAgent',
      status: 'COMPLETED',
      recommendation,
      riskScore: normalizedRisk,
      confidence: normalizedConfidence,
      employmentVerified,
      incomeConsistencyPassed,
      incomeVariancePct,
      sourceOfFundsPlausible,
      findings,
      missingEvidence,
      summary,
      handoffContext: {
        annualDeclaredIncomeUsd: fin.annualDeclaredIncomeUsd,
        verifiedIncomeUsd: fin.verifiedIncomeUsd,
        expectedAnnualDepositRatio,
        highRiskSourceOfFunds,
        employmentRiskSignal
      },
      providerMode
    };
  }

  buildFallbackOutput(
    input: EmploymentAgentInput,
    reason: string,
    providerMode: LLMProviderMode
  ): EmploymentFinancialOutput {
    return {
      agentName: 'EmploymentFinancialAgent',
      status: 'DEGRADED_FALLBACK',
      recommendation: 'REFER_MANUAL_REVIEW',
      riskScore: 50,
      confidence: 0.25,
      employmentVerified: false,
      incomeConsistencyPassed: false,
      incomeVariancePct: null,
      sourceOfFundsPlausible: false,
      findings: [
        {
          code: 'AGENT_FALLBACK_EMPLOYMENT',
          title: 'Employment Agent Degraded Fallback Activated',
          detail: `Automated financial verification could not complete after retries (${reason}). Routing case to human review.`,
          severity: 'WARNING'
        }
      ],
      missingEvidence: ['Manual employment & income verification required due to agent outage'],
      summary: 'EmploymentFinancialAgent failed after retries; conservative fallback recommends manual review.',
      handoffContext: {
        annualDeclaredIncomeUsd: input.employmentFinancialInfo.annualDeclaredIncomeUsd,
        verifiedIncomeUsd: input.employmentFinancialInfo.verifiedIncomeUsd,
        expectedAnnualDepositRatio: 0,
        highRiskSourceOfFunds: input.employmentFinancialInfo.sourceOfFunds === 'CASH_INTENSIVE',
        employmentRiskSignal: true
      },
      providerMode,
      fallbackReason: reason
    };
  }
}
