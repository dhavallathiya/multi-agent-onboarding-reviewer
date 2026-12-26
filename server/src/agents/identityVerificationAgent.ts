import type {
  AddressDetails,
  AgentFinding,
  AgentMetadata,
  CustomerProfile,
  IdentityAgentOutput,
  IdentityDetails,
  LLMProviderMode,
  RecommendationDecision,
  SupportingDocument
} from '../../../shared/types.js';
import { identityAgentOutputSchema } from '../validation/schemas.js';
import {
  type AgentExecutionContext,
  type SpecializedAgent,
  clampConfidence,
  clampScore,
  computeNameSimilarity,
  daysBetween
} from './baseAgent.js';

export interface IdentityAgentInput {
  caseReference: string;
  customerProfile: Pick<CustomerProfile, 'fullName' | 'dateOfBirth' | 'nationality'>;
  identityDetails: IdentityDetails;
  addressDetails: AddressDetails;
  supportingDocuments: SupportingDocument[];
  referenceDateIso: string;
}

export class IdentityVerificationAgent
  implements SpecializedAgent<IdentityAgentInput, IdentityAgentOutput>
{
  readonly metadata: AgentMetadata = {
    name: 'IdentityVerificationAgent',
    displayName: 'Identity & Address Verification Agent',
    version: '1.2.0',
    goal: 'Validate government ID authenticity, expiry, biometric/liveness match, profile consistency, and residential address evidence.',
    responsibility:
      'Cross-check customer profile against identity document metadata, detect tampering or name/DOB discrepancies, verify proof-of-address freshness, and emit structured hand-off context for Risk & Compliance review.',
    inputContract: [
      'customerProfile (fullName, dateOfBirth, nationality)',
      'identityDetails (document, OCR, biometric, liveness, tampering)',
      'addressDetails (address proof type, freshness, geo-IP match)',
      'supportingDocuments (IDENTITY & ADDRESS_PROOF items)'
    ],
    outputFields: [
      'identityVerified',
      'documentValid',
      'nameMatchScore',
      'addressConsistencyPassed',
      'findings[]',
      'missingEvidence[]',
      'handoffContext'
    ],
    timeoutMs: 12000,
    maxRetries: 2
  };

  readonly outputSchema = identityAgentOutputSchema;

  buildSystemPrompt(): string {
    return [
      'You are IdentityVerificationAgent, a strict banking KYC identity verification specialist.',
      'Your task is strictly read-only analysis of synthetic onboarding data.',
      'Return ONLY a valid JSON object matching the exact IdentityAgentOutput contract:',
      '{ agentName: "IdentityVerificationAgent", status: "COMPLETED", recommendation: "APPROVE"|"REJECT"|"REFER_MANUAL_REVIEW", riskScore: 0-100, confidence: 0-1, identityVerified: boolean, documentValid: boolean, nameMatchScore: 0-100, addressConsistencyPassed: boolean, findings: [{ code, title, detail, severity: "INFO"|"WARNING"|"CRITICAL", fieldPath? }], missingEvidence: string[], summary: string, handoffContext: { verifiedFullName, documentExpired, hasIdentityConflict, hasAddressGap, issuingCountry }, providerMode: "openai"|"gemini" }.',
      'Flag expired documents, tampering signals, failed liveness checks, name/DOB mismatches, and missing address proof explicitly.'
    ].join(' ');
  }

  buildUserPrompt(input: IdentityAgentInput): string {
    return `Analyze this synthetic KYC identity package and produce the structured JSON evaluation:\n${JSON.stringify(input, null, 2)}`;
  }

  async execute(
    input: IdentityAgentInput,
    context: AgentExecutionContext
  ): Promise<IdentityAgentOutput> {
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
      const parsed = this.outputSchema.parse({
        ...(llmRes.rawJson as Record<string, unknown>),
        agentName: 'IdentityVerificationAgent',
        status: 'COMPLETED',
        providerMode: llmRes.providerMode
      });
      return parsed;
    }

    return this.evaluateDeterministicMock(input, 'mock');
  }

  private evaluateDeterministicMock(
    input: IdentityAgentInput,
    providerMode: LLMProviderMode
  ): IdentityAgentOutput {
    const findings: AgentFinding[] = [];
    const missingEvidence: string[] = [];
    let riskScore = 6;
    let confidence = 0.96;

    const { customerProfile, identityDetails, addressDetails, supportingDocuments } = input;
    const refDate = input.referenceDateIso.slice(0, 10);

    // 1. Document expiry check
    const daysToExpiry = daysBetween(refDate, identityDetails.expiryDate);
    const documentExpired = daysToExpiry < 0;
    if (documentExpired) {
      riskScore += 38;
      findings.push({
        code: 'ID_EXPIRED',
        title: 'Identity Document Expired',
        detail: `${identityDetails.documentType} (${identityDetails.documentNumber}) expired on ${identityDetails.expiryDate} (${Math.abs(daysToExpiry)} days ago).`,
        severity: 'CRITICAL',
        fieldPath: 'identityDetails.expiryDate'
      });
    } else if (daysToExpiry < 90) {
      riskScore += 10;
      findings.push({
        code: 'ID_EXPIRING_SOON',
        title: 'Document Expiring Within 90 Days',
        detail: `Document expires on ${identityDetails.expiryDate} (${daysToExpiry} days remaining).`,
        severity: 'WARNING',
        fieldPath: 'identityDetails.expiryDate'
      });
    } else {
      findings.push({
        code: 'ID_VALID_EXPIRY',
        title: 'Document Expiry Valid',
        detail: `${identityDetails.documentType} is valid through ${identityDetails.expiryDate}.`,
        severity: 'INFO',
        fieldPath: 'identityDetails.expiryDate'
      });
    }

    // 2. Tampering & Liveness checks
    if (identityDetails.tamperingSignalsDetected) {
      riskScore += 42;
      findings.push({
        code: 'ID_TAMPERING_DETECTED',
        title: 'Potential Document Tampering Detected',
        detail: 'Forensic check flagged visual/metadata alteration anomalies on the identity document.',
        severity: 'CRITICAL',
        fieldPath: 'identityDetails.tamperingSignalsDetected'
      });
    }

    if (!identityDetails.livenessCheckPassed) {
      riskScore += 30;
      findings.push({
        code: 'BIOMETRIC_LIVENESS_FAILED',
        title: 'Liveness Check Failed',
        detail: 'Applicant selfie failed passive/active liveness verification.',
        severity: 'CRITICAL',
        fieldPath: 'identityDetails.livenessCheckPassed'
      });
    }

    if (identityDetails.biometricMatchScore < 70) {
      riskScore += 22;
      confidence -= 0.08;
      findings.push({
        code: 'BIOMETRIC_SCORE_LOW',
        title: 'Low Biometric Match Score',
        detail: `Biometric facial match score is ${identityDetails.biometricMatchScore}% (threshold: 80%).`,
        severity: 'CRITICAL',
        fieldPath: 'identityDetails.biometricMatchScore'
      });
    } else if (identityDetails.biometricMatchScore < 85) {
      riskScore += 10;
      confidence -= 0.04;
      findings.push({
        code: 'BIOMETRIC_SCORE_BORDERLINE',
        title: 'Borderline Biometric Match',
        detail: `Biometric match score is ${identityDetails.biometricMatchScore}% (recommended manual confirmation below 85%).`,
        severity: 'WARNING',
        fieldPath: 'identityDetails.biometricMatchScore'
      });
    }

    if (identityDetails.ocrConfidenceScore < 75) {
      riskScore += 12;
      confidence -= 0.07;
      findings.push({
        code: 'OCR_CONFIDENCE_LOW',
        title: 'Low OCR Extraction Confidence',
        detail: `OCR confidence is ${identityDetails.ocrConfidenceScore}%, reducing automated field reliability.`,
        severity: 'WARNING',
        fieldPath: 'identityDetails.ocrConfidenceScore'
      });
    }

    // 3. Name & DOB consistency
    const nameMatchScore = computeNameSimilarity(
      customerProfile.fullName,
      identityDetails.nameOnDocument
    );
    const dobMismatch = customerProfile.dateOfBirth !== identityDetails.dateOfBirthOnDocument;
    let hasIdentityConflict = false;

    if (nameMatchScore < 70) {
      riskScore += 25;
      hasIdentityConflict = true;
      findings.push({
        code: 'NAME_MISMATCH_SEVERE',
        title: 'Significant Legal Name Mismatch',
        detail: `Profile name "${customerProfile.fullName}" diverges from document name "${identityDetails.nameOnDocument}" (similarity ${nameMatchScore}%).`,
        severity: 'CRITICAL',
        fieldPath: 'identityDetails.nameOnDocument'
      });
    } else if (nameMatchScore < 98) {
      riskScore += 14;
      confidence -= 0.06;
      hasIdentityConflict = true;
      findings.push({
        code: 'NAME_PARTIAL_VARIANCE',
        title: 'Partial Name Discrepancy (Middle Name / Transliteration)',
        detail: `Profile name "${customerProfile.fullName}" differs slightly from document name "${identityDetails.nameOnDocument}" (similarity ${nameMatchScore}%).`,
        severity: 'WARNING',
        fieldPath: 'identityDetails.nameOnDocument'
      });
    } else {
      findings.push({
        code: 'NAME_MATCH_EXACT',
        title: 'Legal Name Verified',
        detail: `Document name exactly matches application profile (${nameMatchScore}%).`,
        severity: 'INFO',
        fieldPath: 'identityDetails.nameOnDocument'
      });
    }

    if (dobMismatch) {
      riskScore += 26;
      hasIdentityConflict = true;
      findings.push({
        code: 'DOB_MISMATCH',
        title: 'Date of Birth Mismatch',
        detail: `Profile DOB (${customerProfile.dateOfBirth}) does not match document DOB (${identityDetails.dateOfBirthOnDocument}).`,
        severity: 'CRITICAL',
        fieldPath: 'identityDetails.dateOfBirthOnDocument'
      });
    }

    // 4. Address & Proof of Address checks
    let hasAddressGap = false;
    const addressDocs = supportingDocuments.filter((d) => d.category === 'ADDRESS_PROOF');
    const flaggedDocs = supportingDocuments.filter(
      (d) => (d.category === 'IDENTITY' || d.category === 'ADDRESS_PROOF') && d.verificationState === 'FLAGGED'
    );

    if (addressDetails.addressProofType === 'NONE' || addressDocs.every((d) => d.verificationState === 'MISSING')) {
      riskScore += 18;
      confidence -= 0.07;
      hasAddressGap = true;
      missingEvidence.push('Valid residential proof of address (utility bill or bank statement < 90 days old)');
      findings.push({
        code: 'ADDRESS_PROOF_MISSING',
        title: 'Residential Address Proof Missing',
        detail: 'No verified residential address proof is attached for the declared address.',
        severity: 'WARNING',
        fieldPath: 'addressDetails.addressProofType'
      });
    } else if (addressDetails.addressProofIssueDate) {
      const ageDays = daysBetween(addressDetails.addressProofIssueDate, refDate);
      if (ageDays > 120) {
        riskScore += 10;
        hasAddressGap = true;
        missingEvidence.push('Recent proof of address issued within the last 90 days');
        findings.push({
          code: 'ADDRESS_PROOF_STALE',
          title: 'Address Proof Older Than 90 Days',
          detail: `Uploaded ${addressDetails.addressProofType} was issued on ${addressDetails.addressProofIssueDate} (${ageDays} days old).`,
          severity: 'WARNING',
          fieldPath: 'addressDetails.addressProofIssueDate'
        });
      }
    }

    if (!addressDetails.addressMatchesGeoIp) {
      riskScore += 14;
      findings.push({
        code: 'GEO_IP_MISMATCH',
        title: 'Geo-IP Location Mismatch',
        detail: 'Onboarding session IP geolocation does not match declared residential country/city.',
        severity: 'WARNING',
        fieldPath: 'addressDetails.addressMatchesGeoIp'
      });
    }

    if (addressDetails.recentAddressChangesLast12Months >= 3) {
      riskScore += 15;
      findings.push({
        code: 'ADDRESS_VELOCITY_HIGH',
        title: 'Frequent Address Changes',
        detail: `${addressDetails.recentAddressChangesLast12Months} residential address changes recorded in the last 12 months.`,
        severity: 'WARNING',
        fieldPath: 'addressDetails.recentAddressChangesLast12Months'
      });
    }

    if (addressDetails.residencyStatus === 'TEMPORARY') {
      riskScore += 8;
      hasAddressGap = true;
      findings.push({
        code: 'TEMPORARY_RESIDENCY',
        title: 'Temporary / Virtual Address Signal',
        detail: 'Declared address is marked as temporary occupancy; permanent residency confirmation recommended.',
        severity: 'WARNING',
        fieldPath: 'addressDetails.residencyStatus'
      });
    }

    if (flaggedDocs.length > 0) {
      riskScore += 14;
      findings.push({
        code: 'ID_DOCS_FLAGGED',
        title: 'Flagged Identity/Address Attachment',
        detail: `${flaggedDocs.length} supporting document(s) flagged during intake review: ${flaggedDocs.map((d) => d.fileName).join(', ')}.`,
        severity: 'CRITICAL',
        fieldPath: 'supportingDocuments'
      });
    }

    const normalizedRisk = clampScore(riskScore);
    const normalizedConfidence = clampConfidence(confidence);
    const documentValid =
      !documentExpired &&
      !identityDetails.tamperingSignalsDetected &&
      identityDetails.livenessCheckPassed &&
      !dobMismatch;
    const identityVerified = documentValid && nameMatchScore >= 95 && flaggedDocs.length === 0;
    const addressConsistencyPassed = !hasAddressGap && addressDetails.addressMatchesGeoIp;

    let recommendation: RecommendationDecision = 'APPROVE';
    if (normalizedRisk >= 60 || identityDetails.tamperingSignalsDetected || (documentExpired && dobMismatch)) {
      recommendation = 'REJECT';
    } else if (normalizedRisk >= 22 || hasIdentityConflict || hasAddressGap || !identityVerified) {
      recommendation = 'REFER_MANUAL_REVIEW';
    }

    const summary =
      recommendation === 'APPROVE'
        ? `Identity and address verified cleanly (${identityDetails.documentType}, name match ${nameMatchScore}%, biometric ${identityDetails.biometricMatchScore}%).`
        : recommendation === 'REJECT'
          ? `Critical identity failures detected (risk ${normalizedRisk}/100): ${findings
              .filter((f) => f.severity === 'CRITICAL')
              .map((f) => f.title)
              .join('; ')}.`
          : `Identity check surfaced items requiring manual verification (name match ${nameMatchScore}%, ${missingEvidence.length} missing item(s)).`;

    return {
      agentName: 'IdentityVerificationAgent',
      status: 'COMPLETED',
      recommendation,
      riskScore: normalizedRisk,
      confidence: normalizedConfidence,
      identityVerified,
      documentValid,
      nameMatchScore,
      addressConsistencyPassed,
      findings,
      missingEvidence,
      summary,
      handoffContext: {
        verifiedFullName: identityDetails.nameOnDocument,
        documentExpired,
        hasIdentityConflict,
        hasAddressGap,
        issuingCountry: identityDetails.issuingCountry
      },
      providerMode
    };
  }

  buildFallbackOutput(
    input: IdentityAgentInput,
    reason: string,
    providerMode: LLMProviderMode
  ): IdentityAgentOutput {
    return {
      agentName: 'IdentityVerificationAgent',
      status: 'DEGRADED_FALLBACK',
      recommendation: 'REFER_MANUAL_REVIEW',
      riskScore: 55,
      confidence: 0.25,
      identityVerified: false,
      documentValid: false,
      nameMatchScore: 0,
      addressConsistencyPassed: false,
      findings: [
        {
          code: 'AGENT_FALLBACK_IDENTITY',
          title: 'Identity Agent Degraded Fallback Activated',
          detail: `Automated identity verification could not complete after retries (${reason}). Safe fail-closed policy routes case to manual review.`,
          severity: 'WARNING'
        }
      ],
      missingEvidence: ['Manual KYC identity & address verification required due to agent outage'],
      summary: 'IdentityVerificationAgent failed after retries; conservative fallback recommends manual review.',
      handoffContext: {
        verifiedFullName: input.customerProfile.fullName,
        documentExpired: false,
        hasIdentityConflict: true,
        hasAddressGap: true,
        issuingCountry: input.identityDetails.issuingCountry
      },
      providerMode,
      fallbackReason: reason
    };
  }
}
