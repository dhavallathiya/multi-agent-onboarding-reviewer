import { z } from 'zod';

const findingSchema = z.object({
  code: z.string().min(1),
  title: z.string().min(1),
  detail: z.string().min(1),
  severity: z.enum(['INFO', 'WARNING', 'CRITICAL']),
  fieldPath: z.string().optional()
});

export const customerProfileSchema = z.object({
  fullName: z.string().min(2).max(120),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  nationality: z.string().min(2).max(40),
  email: z.string().email(),
  phone: z.string().min(5).max(32),
  accountType: z.enum(['PERSONAL_CHECKING', 'PREMIUM_SAVINGS', 'BUSINESS_STARTER']),
  customerSegment: z.enum(['RETAIL', 'MASS_AFFLUENT', 'SELF_EMPLOYED', 'EXPAT']),
  onboardingChannel: z.enum(['MOBILE_APP', 'WEB_PORTAL', 'BRANCH_ASSISTED']),
  expectedMonthlyDepositUsd: z.number().nonnegative(),
  expectedInternationalTransfers: z.boolean()
});

export const identityDetailsSchema = z.object({
  documentType: z.enum(['PASSPORT', 'NATIONAL_ID', 'DRIVERS_LICENSE']),
  documentNumber: z.string().min(3).max(64),
  issuingCountry: z.string().min(2).max(40),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  nameOnDocument: z.string().min(2).max(120),
  dateOfBirthOnDocument: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  biometricMatchScore: z.number().min(0).max(100),
  ocrConfidenceScore: z.number().min(0).max(100),
  livenessCheckPassed: z.boolean(),
  tamperingSignalsDetected: z.boolean()
});

export const addressDetailsSchema = z.object({
  residentialAddress: z.string().min(4).max(200),
  city: z.string().min(1).max(80),
  stateOrProvince: z.string().min(1).max(80),
  postalCode: z.string().min(1).max(24),
  country: z.string().min(2).max(40),
  residencyStatus: z.enum(['OWNER', 'TENANT', 'COMPANY_PROVIDED', 'TEMPORARY']),
  monthsAtCurrentAddress: z.number().int().nonnegative(),
  addressProofType: z.enum(['UTILITY_BILL', 'BANK_STATEMENT', 'LEASE_AGREEMENT', 'NONE']),
  addressProofIssueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  addressMatchesGeoIp: z.boolean(),
  recentAddressChangesLast12Months: z.number().int().nonnegative()
});

export const employmentFinancialSchema = z.object({
  employmentStatus: z.enum(['FULL_TIME', 'PART_TIME', 'SELF_EMPLOYED', 'UNEMPLOYED', 'RETIRED']),
  employerOrCompanyName: z.string().min(1).max(160),
  industrySector: z.string().min(1).max(120),
  jobTitle: z.string().min(1).max(120),
  tenureMonths: z.number().int().nonnegative(),
  annualDeclaredIncomeUsd: z.number().nonnegative(),
  verifiedIncomeUsd: z.number().nonnegative().nullable(),
  sourceOfFunds: z.enum(['SALARY', 'BUSINESS_REVENUE', 'SAVINGS', 'INVESTMENTS', 'CASH_INTENSIVE', 'INHERITANCE']),
  employerVerificationStatus: z.enum(['VERIFIED', 'PENDING', 'UNVERIFIABLE', 'MISMATCH']),
  taxFilingStatus: z.enum(['CURRENT', 'DELAYED', 'NOT_PROVIDED']),
  countryOfIncome: z.string().min(2).max(40)
});

export const supportingDocumentSchema = z.object({
  id: z.string().min(1),
  category: z.enum(['IDENTITY', 'ADDRESS_PROOF', 'INCOME_PROOF', 'TAX_RECORD', 'BUSINESS_REG', 'OTHER']),
  fileName: z.string().min(1).max(180),
  mimeType: z.string().min(1).max(120),
  uploadedAt: z.string().min(1),
  verificationState: z.enum(['VERIFIED', 'PENDING_REVIEW', 'FLAGGED', 'MISSING']),
  extractedSummary: z.string().max(1000),
  qualityScore: z.number().min(0).max(100)
});

export const basicRiskIndicatorsSchema = z.object({
  pepMatch: z.boolean(),
  pepRelationship: z.enum(['NONE', 'DIRECT_PEP', 'CLOSE_ASSOCIATE', 'FAMILY_MEMBER']),
  sanctionsHit: z.boolean(),
  sanctionsListMatched: z.string().nullable(),
  adverseMediaFlag: z.boolean(),
  highRiskJurisdiction: z.boolean(),
  previousAccountClosures: z.boolean(),
  velocityAlertTriggered: z.boolean(),
  deviceMismatchFlag: z.boolean(),
  declaredRiskNotes: z.string().max(1000)
});

export const onboardingCaseInputSchema = z.object({
  id: z.string().min(1).max(80).optional(),
  caseReference: z.string().min(1).max(60).optional(),
  title: z.string().min(3).max(180).optional(),
  customerProfile: customerProfileSchema,
  identityDetails: identityDetailsSchema,
  addressDetails: addressDetailsSchema,
  employmentFinancialInfo: employmentFinancialSchema,
  supportingDocuments: z.array(supportingDocumentSchema).default([]),
  basicRiskIndicators: basicRiskIndicatorsSchema,
  isSyntheticData: z.literal(true).default(true)
});

export const runReviewRequestSchema = z.object({
  autonomyMode: z.enum(['HUMAN_APPROVAL_REQUIRED', 'EXCEPTION_ONLY']),
  llmModeOverride: z.enum(['auto', 'mock', 'live']).optional(),
  faultSimulations: z
    .array(
      z.object({
        agentName: z.enum([
          'IdentityVerificationAgent',
          'EmploymentFinancialAgent',
          'RiskComplianceAgent'
        ]),
        faultType: z.enum(['TIMEOUT', 'RUNTIME_ERROR', 'MALFORMED_OUTPUT']),
        failAttempts: z.number().int().min(1).max(5)
      })
    )
    .optional()
});

export const humanDecisionRequestSchema = z.object({
  reviewId: z.string().min(1),
  decision: z.enum(['APPROVE', 'REJECT', 'REFER_MANUAL_REVIEW']),
  reviewerName: z.string().min(2).max(100),
  rationale: z.string().min(5).max(1200)
});

// Strict runtime validators for Agent outputs (ensures malformed LLM outputs trigger retry/fallback)
export const identityAgentOutputSchema = z.object({
  agentName: z.literal('IdentityVerificationAgent'),
  status: z.enum(['COMPLETED', 'DEGRADED_FALLBACK', 'FAILED']),
  recommendation: z.enum(['APPROVE', 'REJECT', 'REFER_MANUAL_REVIEW']),
  riskScore: z.number().min(0).max(100),
  confidence: z.number().min(0).max(1),
  identityVerified: z.boolean(),
  documentValid: z.boolean(),
  nameMatchScore: z.number().min(0).max(100),
  addressConsistencyPassed: z.boolean(),
  findings: z.array(findingSchema),
  missingEvidence: z.array(z.string()),
  summary: z.string().min(5),
  handoffContext: z.object({
    verifiedFullName: z.string(),
    documentExpired: z.boolean(),
    hasIdentityConflict: z.boolean(),
    hasAddressGap: z.boolean(),
    issuingCountry: z.string()
  }),
  providerMode: z.enum(['mock', 'openai', 'gemini']),
  fallbackReason: z.string().optional()
});

export const employmentFinancialOutputSchema = z.object({
  agentName: z.literal('EmploymentFinancialAgent'),
  status: z.enum(['COMPLETED', 'DEGRADED_FALLBACK', 'FAILED']),
  recommendation: z.enum(['APPROVE', 'REJECT', 'REFER_MANUAL_REVIEW']),
  riskScore: z.number().min(0).max(100),
  confidence: z.number().min(0).max(1),
  employmentVerified: z.boolean(),
  incomeConsistencyPassed: z.boolean(),
  incomeVariancePct: z.number().nullable(),
  sourceOfFundsPlausible: z.boolean(),
  findings: z.array(findingSchema),
  missingEvidence: z.array(z.string()),
  summary: z.string().min(5),
  handoffContext: z.object({
    annualDeclaredIncomeUsd: z.number(),
    verifiedIncomeUsd: z.number().nullable(),
    expectedAnnualDepositRatio: z.number(),
    highRiskSourceOfFunds: z.boolean(),
    employmentRiskSignal: z.boolean()
  }),
  providerMode: z.enum(['mock', 'openai', 'gemini']),
  fallbackReason: z.string().optional()
});

export const riskComplianceOutputSchema = z.object({
  agentName: z.literal('RiskComplianceAgent'),
  status: z.enum(['COMPLETED', 'DEGRADED_FALLBACK', 'FAILED']),
  recommendation: z.enum(['APPROVE', 'REJECT', 'REFER_MANUAL_REVIEW']),
  riskScore: z.number().min(0).max(100),
  confidence: z.number().min(0).max(1),
  overallRiskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  sanctionsScreeningPassed: z.boolean(),
  pepScreeningPassed: z.boolean(),
  crossAgentConflicts: z.array(z.string()),
  amlRedFlags: z.array(z.string()),
  findings: z.array(findingSchema),
  missingEvidence: z.array(z.string()),
  summary: z.string().min(5),
  providerMode: z.enum(['mock', 'openai', 'gemini']),
  fallbackReason: z.string().optional()
});
