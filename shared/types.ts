// =============================================================================
// Shared End-to-End Domain Types for Multi-Agent Onboarding Case Reviewer
// Used by both Backend (Express + Orchestrator + DB) and Frontend (React UI).
// All case data is strictly 100% synthetic/dummy banking onboarding data.
// =============================================================================

export type AutonomyMode = 'HUMAN_APPROVAL_REQUIRED' | 'EXCEPTION_ONLY';

export type CaseStatus =
  | 'NEW'
  | 'IN_REVIEW'
  | 'AWAITING_HUMAN_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'MANUAL_REVIEW_REQUIRED'
  | 'AUTO_APPROVED';

export type RecommendationDecision = 'APPROVE' | 'REJECT' | 'REFER_MANUAL_REVIEW';

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type AgentName =
  | 'IdentityVerificationAgent'
  | 'EmploymentFinancialAgent'
  | 'RiskComplianceAgent';

export type AgentExecutionStatus =
  | 'COMPLETED'
  | 'DEGRADED_FALLBACK'
  | 'FAILED';

export type FindingSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export type LLMProviderMode = 'mock' | 'openai' | 'gemini';

// -----------------------------------------------------------------------------
// 1. Onboarding Case Data Structure (6 Required Sections)
// -----------------------------------------------------------------------------

export interface CustomerProfile {
  fullName: string;
  dateOfBirth: string; // YYYY-MM-DD
  nationality: string;
  email: string;
  phone: string;
  accountType: 'PERSONAL_CHECKING' | 'PREMIUM_SAVINGS' | 'BUSINESS_STARTER';
  customerSegment: 'RETAIL' | 'MASS_AFFLUENT' | 'SELF_EMPLOYED' | 'EXPAT';
  onboardingChannel: 'MOBILE_APP' | 'WEB_PORTAL' | 'BRANCH_ASSISTED';
  expectedMonthlyDepositUsd: number;
  expectedInternationalTransfers: boolean;
}

export interface IdentityDetails {
  documentType: 'PASSPORT' | 'NATIONAL_ID' | 'DRIVERS_LICENSE';
  documentNumber: string; // Synthetic ID number
  issuingCountry: string;
  issueDate: string; // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  nameOnDocument: string;
  dateOfBirthOnDocument: string; // YYYY-MM-DD
  biometricMatchScore: number; // 0-100
  ocrConfidenceScore: number; // 0-100
  livenessCheckPassed: boolean;
  tamperingSignalsDetected: boolean;
}

export interface AddressDetails {
  residentialAddress: string;
  city: string;
  stateOrProvince: string;
  postalCode: string;
  country: string;
  residencyStatus: 'OWNER' | 'TENANT' | 'COMPANY_PROVIDED' | 'TEMPORARY';
  monthsAtCurrentAddress: number;
  addressProofType: 'UTILITY_BILL' | 'BANK_STATEMENT' | 'LEASE_AGREEMENT' | 'NONE';
  addressProofIssueDate: string | null; // YYYY-MM-DD
  addressMatchesGeoIp: boolean;
  recentAddressChangesLast12Months: number;
}

export interface EmploymentFinancialInfo {
  employmentStatus: 'FULL_TIME' | 'PART_TIME' | 'SELF_EMPLOYED' | 'UNEMPLOYED' | 'RETIRED';
  employerOrCompanyName: string;
  industrySector: string;
  jobTitle: string;
  tenureMonths: number;
  annualDeclaredIncomeUsd: number;
  verifiedIncomeUsd: number | null;
  sourceOfFunds: 'SALARY' | 'BUSINESS_REVENUE' | 'SAVINGS' | 'INVESTMENTS' | 'CASH_INTENSIVE' | 'INHERITANCE';
  employerVerificationStatus: 'VERIFIED' | 'PENDING' | 'UNVERIFIABLE' | 'MISMATCH';
  taxFilingStatus: 'CURRENT' | 'DELAYED' | 'NOT_PROVIDED';
  countryOfIncome: string;
}

export interface SupportingDocument {
  id: string;
  category: 'IDENTITY' | 'ADDRESS_PROOF' | 'INCOME_PROOF' | 'TAX_RECORD' | 'BUSINESS_REG' | 'OTHER';
  fileName: string;
  mimeType: string;
  uploadedAt: string; // ISO timestamp
  verificationState: 'VERIFIED' | 'PENDING_REVIEW' | 'FLAGGED' | 'MISSING';
  extractedSummary: string;
  qualityScore: number; // 0-100
}

export interface BasicRiskIndicators {
  pepMatch: boolean;
  pepRelationship: 'NONE' | 'DIRECT_PEP' | 'CLOSE_ASSOCIATE' | 'FAMILY_MEMBER';
  sanctionsHit: boolean;
  sanctionsListMatched: string | null;
  adverseMediaFlag: boolean;
  highRiskJurisdiction: boolean;
  previousAccountClosures: boolean;
  velocityAlertTriggered: boolean;
  deviceMismatchFlag: boolean;
  declaredRiskNotes: string;
}

export interface OnboardingCaseInput {
  id?: string;
  caseReference?: string;
  title?: string;
  customerProfile: CustomerProfile;
  identityDetails: IdentityDetails;
  addressDetails: AddressDetails;
  employmentFinancialInfo: EmploymentFinancialInfo;
  supportingDocuments: SupportingDocument[];
  basicRiskIndicators: BasicRiskIndicators;
  isSyntheticData: true;
}

export interface OnboardingCaseRecord extends OnboardingCaseInput {
  id: string;
  caseReference: string;
  title: string;
  status: CaseStatus;
  source: 'SEED' | 'MANUAL_FORM' | 'JSON_UPLOAD';
  latestRecommendation: RecommendationDecision | null;
  latestRiskLevel: RiskLevel | null;
  latestReviewId: string | null;
  autonomyModeUsed: AutonomyMode | null;
  createdAt: string;
  updatedAt: string;
}

// -----------------------------------------------------------------------------
// 2. Agent Contracts (Strict Input / Output Schemas & Metadata)
// -----------------------------------------------------------------------------

export interface AgentFinding {
  code: string;
  title: string;
  detail: string;
  severity: FindingSeverity;
  fieldPath?: string;
}

export interface AgentMetadata {
  name: AgentName;
  displayName: string;
  version: string;
  goal: string;
  responsibility: string;
  inputContract: string[];
  outputFields: string[];
  timeoutMs: number;
  maxRetries: number;
}

export interface IdentityAgentOutput {
  agentName: 'IdentityVerificationAgent';
  status: AgentExecutionStatus;
  recommendation: RecommendationDecision;
  riskScore: number; // 0 (clean) to 100 (critical risk)
  confidence: number; // 0.0 to 1.0
  identityVerified: boolean;
  documentValid: boolean;
  nameMatchScore: number; // 0-100
  addressConsistencyPassed: boolean;
  findings: AgentFinding[];
  missingEvidence: string[];
  summary: string;
  handoffContext: {
    verifiedFullName: string;
    documentExpired: boolean;
    hasIdentityConflict: boolean;
    hasAddressGap: boolean;
    issuingCountry: string;
  };
  providerMode: LLMProviderMode;
  fallbackReason?: string;
}

export interface EmploymentFinancialOutput {
  agentName: 'EmploymentFinancialAgent';
  status: AgentExecutionStatus;
  recommendation: RecommendationDecision;
  riskScore: number; // 0 to 100
  confidence: number; // 0.0 to 1.0
  employmentVerified: boolean;
  incomeConsistencyPassed: boolean;
  incomeVariancePct: number | null;
  sourceOfFundsPlausible: boolean;
  findings: AgentFinding[];
  missingEvidence: string[];
  summary: string;
  handoffContext: {
    annualDeclaredIncomeUsd: number;
    verifiedIncomeUsd: number | null;
    expectedAnnualDepositRatio: number;
    highRiskSourceOfFunds: boolean;
    employmentRiskSignal: boolean;
  };
  providerMode: LLMProviderMode;
  fallbackReason?: string;
}

export interface RiskComplianceOutput {
  agentName: 'RiskComplianceAgent';
  status: AgentExecutionStatus;
  recommendation: RecommendationDecision;
  riskScore: number; // 0 to 100
  confidence: number; // 0.0 to 1.0
  overallRiskLevel: RiskLevel;
  sanctionsScreeningPassed: boolean;
  pepScreeningPassed: boolean;
  crossAgentConflicts: string[];
  amlRedFlags: string[];
  findings: AgentFinding[];
  missingEvidence: string[];
  summary: string;
  providerMode: LLMProviderMode;
  fallbackReason?: string;
}

export type AnyAgentOutput =
  | IdentityAgentOutput
  | EmploymentFinancialOutput
  | RiskComplianceOutput;

export interface AgentRunRecord {
  id: string;
  reviewId: string;
  caseId: string;
  agentName: AgentName;
  agentVersion: string;
  goal: string;
  status: AgentExecutionStatus;
  recommendation: RecommendationDecision;
  riskScore: number;
  confidence: number;
  attempts: number;
  retried: boolean;
  durationMs: number;
  providerMode: LLMProviderMode;
  fallbackUsed: boolean;
  fallbackReason: string | null;
  inputPayload: Record<string, unknown>;
  outputPayload: AnyAgentOutput;
  startedAt: string;
  completedAt: string;
}

// -----------------------------------------------------------------------------
// 3. Execution Trace & Orchestrator State
// -----------------------------------------------------------------------------

export type TraceEventType =
  | 'WORKFLOW_STARTED'
  | 'AGENT_STARTED'
  | 'AGENT_HANDOFF'
  | 'AGENT_RETRY'
  | 'AGENT_FAILED'
  | 'AGENT_FALLBACK'
  | 'AGENT_COMPLETED'
  | 'POLICY_EVALUATED'
  | 'EXECUTION_GATED'
  | 'DETERMINISTIC_ACTION_EXECUTED'
  | 'HUMAN_DECISION_RECORDED'
  | 'WORKFLOW_COMPLETED';

export interface ExecutionTraceEvent {
  id: string;
  reviewId: string;
  caseId: string;
  sequence: number;
  eventType: TraceEventType;
  agentName: AgentName | 'SupervisorOrchestrator' | 'PolicyEngine' | 'ActionExecutor' | 'HumanReviewer';
  status: 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR';
  attempt: number;
  durationMs: number;
  message: string;
  inputSnapshot: unknown | null;
  outputSnapshot: unknown | null;
  errorMessage: string | null;
  timestamp: string;
}

export interface ReviewRunSummary {
  id: string;
  caseId: string;
  autonomyMode: AutonomyMode;
  providerModeUsed: LLMProviderMode;
  finalRecommendation: RecommendationDecision;
  overallRiskScore: number;
  overallRiskLevel: RiskLevel;
  confidence: number;
  hasAgentFailures: boolean;
  hasConflicts: boolean;
  exceptionTriggered: boolean;
  exceptionReasons: string[];
  requiresHumanApproval: boolean;
  autoExecuted: boolean;
  resultingCaseStatus: CaseStatus;
  explanation: string;
  terminationReason: string;
  totalDurationMs: number;
  startedAt: string;
  completedAt: string;
}

export interface ReviewRunDetail extends ReviewRunSummary {
  agentRuns: AgentRunRecord[];
  traceEvents: ExecutionTraceEvent[];
  executionActions: ExecutionActionRecord[];
}

// -----------------------------------------------------------------------------
// 4. Deterministic Execution Layer & Audit Trail
// -----------------------------------------------------------------------------

export type ExecutionActionType =
  | 'AUTO_APPROVE_CASE'
  | 'PAUSE_FOR_HUMAN_APPROVAL'
  | 'ESCALATE_MANUAL_REVIEW'
  | 'HUMAN_APPROVE_CASE'
  | 'HUMAN_REJECT_CASE'
  | 'HUMAN_REFER_MANUAL_REVIEW';

export interface ExecutionActionRecord {
  id: string;
  caseId: string;
  reviewId: string;
  actionType: ExecutionActionType;
  actorType: 'SYSTEM_DETERMINISTIC' | 'HUMAN_REVIEWER';
  actorId: string;
  previousStatus: CaseStatus;
  newStatus: CaseStatus;
  rationale: string;
  metadata: Record<string, unknown>;
  executedAt: string;
}

export interface AuditLogRecord {
  id: string;
  caseId: string | null;
  reviewId: string | null;
  eventType: string;
  actorType: 'USER' | 'SYSTEM' | 'AGENT' | 'ORCHESTRATOR' | 'EXECUTOR';
  actorId: string;
  summary: string;
  details: Record<string, unknown>;
  createdAt: string;
}

// -----------------------------------------------------------------------------
// 5. Simulation / API Request & Response Contracts
// -----------------------------------------------------------------------------

export type FaultSimulationType = 'TIMEOUT' | 'RUNTIME_ERROR' | 'MALFORMED_OUTPUT';

export interface AgentFaultSimulation {
  agentName: AgentName;
  faultType: FaultSimulationType;
  failAttempts: number; // e.g., 1 = fails first attempt then succeeds on retry; 3 = exhausts retries -> fallback
}

export interface RunReviewRequest {
  autonomyMode: AutonomyMode;
  llmModeOverride?: 'auto' | 'mock' | 'live';
  faultSimulations?: AgentFaultSimulation[];
}

export interface HumanDecisionRequest {
  reviewId: string;
  decision: RecommendationDecision;
  reviewerName: string;
  rationale: string;
}

export interface CaseDetailResponse {
  caseRecord: OnboardingCaseRecord;
  reviews: ReviewRunSummary[];
  latestReviewDetail: ReviewRunDetail | null;
  auditLogs: AuditLogRecord[];
}

export interface SystemInfoResponse {
  service: string;
  version: string;
  defaultAutonomyMode: AutonomyMode;
  configuredLlmMode: 'auto' | 'live' | 'mock';
  activeProviderMode: LLMProviderMode;
  openaiConfigured: boolean;
  geminiConfigured: boolean;
  timeoutMs: number;
  maxRetries: number;
  databaseEngine: string;
  agents: AgentMetadata[];
}
