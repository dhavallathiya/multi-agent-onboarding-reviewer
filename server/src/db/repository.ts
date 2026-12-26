import crypto from 'node:crypto';
import type {
  AgentRunRecord,
  AnyAgentOutput,
  AuditLogRecord,
  AutonomyMode,
  CaseStatus,
  ExecutionActionRecord,
  ExecutionTraceEvent,
  OnboardingCaseInput,
  OnboardingCaseRecord,
  RecommendationDecision,
  ReviewRunDetail,
  ReviewRunSummary,
  RiskLevel
} from '../../../shared/types.js';
import type { AppDatabase } from './database.js';

function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class OnboardingRepository {
  constructor(private readonly db: AppDatabase) {}

  // ---------------------------------------------------------------------------
  // Cases
  // ---------------------------------------------------------------------------

  private mapCaseRow(row: Record<string, unknown>): OnboardingCaseRecord {
    return {
      id: String(row.id),
      caseReference: String(row.case_reference),
      title: String(row.title),
      source: row.source as OnboardingCaseRecord['source'],
      status: row.status as CaseStatus,
      isSyntheticData: true,
      customerProfile: safeJsonParse(row.customer_profile_json, {} as OnboardingCaseRecord['customerProfile']),
      identityDetails: safeJsonParse(row.identity_details_json, {} as OnboardingCaseRecord['identityDetails']),
      addressDetails: safeJsonParse(row.address_details_json, {} as OnboardingCaseRecord['addressDetails']),
      employmentFinancialInfo: safeJsonParse(
        row.employment_financial_json,
        {} as OnboardingCaseRecord['employmentFinancialInfo']
      ),
      supportingDocuments: safeJsonParse(row.supporting_documents_json, []),
      basicRiskIndicators: safeJsonParse(
        row.basic_risk_indicators_json,
        {} as OnboardingCaseRecord['basicRiskIndicators']
      ),
      latestRecommendation: (row.latest_recommendation as RecommendationDecision | null) ?? null,
      latestRiskLevel: (row.latest_risk_level as RiskLevel | null) ?? null,
      latestReviewId: (row.latest_review_id as string | null) ?? null,
      autonomyModeUsed: (row.autonomy_mode_used as AutonomyMode | null) ?? null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    };
  }

  listCases(): OnboardingCaseRecord[] {
    const rows = this.db.all<Record<string, unknown>>(
      'SELECT * FROM onboarding_cases ORDER BY case_reference ASC'
    );
    return rows.map((r) => this.mapCaseRow(r));
  }

  getCaseById(id: string): OnboardingCaseRecord | null {
    const row = this.db.get<Record<string, unknown>>(
      'SELECT * FROM onboarding_cases WHERE id = ?',
      [id]
    );
    return row ? this.mapCaseRow(row) : null;
  }

  getCaseByReference(ref: string): OnboardingCaseRecord | null {
    const row = this.db.get<Record<string, unknown>>(
      'SELECT * FROM onboarding_cases WHERE case_reference = ?',
      [ref]
    );
    return row ? this.mapCaseRow(row) : null;
  }

  createCase(
    input: OnboardingCaseInput,
    source: OnboardingCaseRecord['source'],
    actorId = 'dashboard-user'
  ): OnboardingCaseRecord {
    const now = new Date().toISOString();
    const id = input.id?.trim() || newId('case');
    const generatedRef = `ONB-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    let caseReference = input.caseReference?.trim() || generatedRef;
    if (this.getCaseByReference(caseReference)) {
      caseReference = `${caseReference}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    }
    const title =
      input.title?.trim() ||
      `${input.customerProfile.fullName} — ${input.customerProfile.accountType.replace(/_/g, ' ')}`;

    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO onboarding_cases (
          id, case_reference, title, source, status, is_synthetic_data,
          customer_profile_json, identity_details_json, address_details_json,
          employment_financial_json, supporting_documents_json, basic_risk_indicators_json,
          latest_recommendation, latest_risk_level, latest_review_id, autonomy_mode_used,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'NEW', 1, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?, ?)`,
        [
          id,
          caseReference,
          title,
          source,
          JSON.stringify(input.customerProfile),
          JSON.stringify(input.identityDetails),
          JSON.stringify(input.addressDetails),
          JSON.stringify(input.employmentFinancialInfo),
          JSON.stringify(input.supportingDocuments),
          JSON.stringify(input.basicRiskIndicators),
          now,
          now
        ]
      );

      this.appendAuditLog({
        caseId: id,
        reviewId: null,
        eventType: source === 'JSON_UPLOAD' ? 'CASE_UPLOADED_JSON' : source === 'SEED' ? 'CASE_SEEDED' : 'CASE_CREATED',
        actorType: source === 'SEED' ? 'SYSTEM' : 'USER',
        actorId,
        summary: `Onboarding case ${caseReference} (${input.customerProfile.fullName}) created via ${source}.`,
        details: {
          caseReference,
          source,
          accountType: input.customerProfile.accountType,
          documentCount: input.supportingDocuments.length
        }
      });
    });

    const created = this.getCaseById(id);
    if (!created) throw new Error('Failed to load created onboarding case.');
    return created;
  }

  deleteCase(id: string): boolean {
    const existing = this.getCaseById(id);
    if (!existing) return false;
    this.db.transaction(() => {
      this.appendAuditLog({
        caseId: null,
        reviewId: null,
        eventType: 'CASE_DELETED',
        actorType: 'USER',
        actorId: 'dashboard-user',
        summary: `Deleted synthetic case ${existing.caseReference} (${existing.customerProfile.fullName}).`,
        details: { deletedCaseId: id, caseReference: existing.caseReference }
      });
      this.db.run('DELETE FROM onboarding_cases WHERE id = ?', [id]);
    });
    return true;
  }

  updateCaseStatus(
    caseId: string,
    status: CaseStatus,
    extras?: {
      latestRecommendation?: RecommendationDecision | null;
      latestRiskLevel?: RiskLevel | null;
      latestReviewId?: string | null;
      autonomyModeUsed?: AutonomyMode | null;
    }
  ): OnboardingCaseRecord {
    const now = new Date().toISOString();
    const current = this.getCaseById(caseId);
    if (!current) throw new Error(`Case not found: ${caseId}`);

    this.db.run(
      `UPDATE onboarding_cases
       SET status = ?,
           latest_recommendation = ?,
           latest_risk_level = ?,
           latest_review_id = ?,
           autonomy_mode_used = ?,
           updated_at = ?
       WHERE id = ?`,
      [
        status,
        extras?.latestRecommendation !== undefined ? extras.latestRecommendation : current.latestRecommendation,
        extras?.latestRiskLevel !== undefined ? extras.latestRiskLevel : current.latestRiskLevel,
        extras?.latestReviewId !== undefined ? extras.latestReviewId : current.latestReviewId,
        extras?.autonomyModeUsed !== undefined ? extras.autonomyModeUsed : current.autonomyModeUsed,
        now,
        caseId
      ]
    );

    const updated = this.getCaseById(caseId);
    if (!updated) throw new Error(`Failed to reload updated case: ${caseId}`);
    return updated;
  }

  // ---------------------------------------------------------------------------
  // Reviews, Agent Runs, Execution Traces
  // ---------------------------------------------------------------------------

  saveReviewRun(
    summary: ReviewRunSummary,
    agentRuns: AgentRunRecord[],
    traceEvents: ExecutionTraceEvent[]
  ): void {
    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO review_runs (
          id, case_id, autonomy_mode, provider_mode_used, final_recommendation,
          overall_risk_score, overall_risk_level, confidence,
          has_agent_failures, has_conflicts, exception_triggered, exception_reasons_json,
          requires_human_approval, auto_executed, resulting_case_status,
          explanation, termination_reason, total_duration_ms, started_at, completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          summary.id,
          summary.caseId,
          summary.autonomyMode,
          summary.providerModeUsed,
          summary.finalRecommendation,
          summary.overallRiskScore,
          summary.overallRiskLevel,
          summary.confidence,
          summary.hasAgentFailures ? 1 : 0,
          summary.hasConflicts ? 1 : 0,
          summary.exceptionTriggered ? 1 : 0,
          JSON.stringify(summary.exceptionReasons),
          summary.requiresHumanApproval ? 1 : 0,
          summary.autoExecuted ? 1 : 0,
          summary.resultingCaseStatus,
          summary.explanation,
          summary.terminationReason,
          summary.totalDurationMs,
          summary.startedAt,
          summary.completedAt
        ]
      );

      for (const run of agentRuns) {
        this.db.run(
          `INSERT INTO agent_executions (
            id, review_id, case_id, agent_name, agent_version, goal,
            status, recommendation, risk_score, confidence,
            attempts, retried, duration_ms, provider_mode, fallback_used, fallback_reason,
            input_payload_json, output_payload_json, started_at, completed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            run.id,
            run.reviewId,
            run.caseId,
            run.agentName,
            run.agentVersion,
            run.goal,
            run.status,
            run.recommendation,
            run.riskScore,
            run.confidence,
            run.attempts,
            run.retried ? 1 : 0,
            run.durationMs,
            run.providerMode,
            run.fallbackUsed ? 1 : 0,
            run.fallbackReason,
            JSON.stringify(run.inputPayload),
            JSON.stringify(run.outputPayload),
            run.startedAt,
            run.completedAt
          ]
        );
      }

      for (const evt of traceEvents) {
        this.db.run(
          `INSERT INTO execution_traces (
            id, review_id, case_id, sequence_no, event_type, agent_name,
            status, attempt, duration_ms, message,
            input_snapshot_json, output_snapshot_json, error_message, timestamp
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            evt.id,
            evt.reviewId,
            evt.caseId,
            evt.sequence,
            evt.eventType,
            evt.agentName,
            evt.status,
            evt.attempt,
            evt.durationMs,
            evt.message,
            evt.inputSnapshot === null ? null : JSON.stringify(evt.inputSnapshot),
            evt.outputSnapshot === null ? null : JSON.stringify(evt.outputSnapshot),
            evt.errorMessage,
            evt.timestamp
          ]
        );
      }
    });
  }

  appendTraceEvent(evt: ExecutionTraceEvent): void {
    this.db.run(
      `INSERT INTO execution_traces (
        id, review_id, case_id, sequence_no, event_type, agent_name,
        status, attempt, duration_ms, message,
        input_snapshot_json, output_snapshot_json, error_message, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        evt.id,
        evt.reviewId,
        evt.caseId,
        evt.sequence,
        evt.eventType,
        evt.agentName,
        evt.status,
        evt.attempt,
        evt.durationMs,
        evt.message,
        evt.inputSnapshot === null ? null : JSON.stringify(evt.inputSnapshot),
        evt.outputSnapshot === null ? null : JSON.stringify(evt.outputSnapshot),
        evt.errorMessage,
        evt.timestamp
      ]
    );
  }

  getNextTraceSequence(reviewId: string): number {
    const row = this.db.get<Record<string, unknown>>(
      'SELECT MAX(sequence_no) AS max_seq FROM execution_traces WHERE review_id = ?',
      [reviewId]
    );
    return Number(row?.max_seq ?? 0) + 1;
  }

  updateReviewResultingStatus(reviewId: string, resultingCaseStatus: CaseStatus, requiresHumanApproval: boolean): void {
    this.db.run(
      `UPDATE review_runs
       SET resulting_case_status = ?, requires_human_approval = ?
       WHERE id = ?`,
      [resultingCaseStatus, requiresHumanApproval ? 1 : 0, reviewId]
    );
  }

  private mapReviewSummary(row: Record<string, unknown>): ReviewRunSummary {
    return {
      id: String(row.id),
      caseId: String(row.case_id),
      autonomyMode: row.autonomy_mode as AutonomyMode,
      providerModeUsed: row.provider_mode_used as ReviewRunSummary['providerModeUsed'],
      finalRecommendation: row.final_recommendation as RecommendationDecision,
      overallRiskScore: Number(row.overall_risk_score),
      overallRiskLevel: row.overall_risk_level as RiskLevel,
      confidence: Number(row.confidence),
      hasAgentFailures: Number(row.has_agent_failures) === 1,
      hasConflicts: Number(row.has_conflicts) === 1,
      exceptionTriggered: Number(row.exception_triggered) === 1,
      exceptionReasons: safeJsonParse(row.exception_reasons_json, []),
      requiresHumanApproval: Number(row.requires_human_approval) === 1,
      autoExecuted: Number(row.auto_executed) === 1,
      resultingCaseStatus: row.resulting_case_status as CaseStatus,
      explanation: String(row.explanation),
      terminationReason: String(row.termination_reason),
      totalDurationMs: Number(row.total_duration_ms),
      startedAt: String(row.started_at),
      completedAt: String(row.completed_at)
    };
  }

  listReviewsForCase(caseId: string): ReviewRunSummary[] {
    const rows = this.db.all<Record<string, unknown>>(
      'SELECT * FROM review_runs WHERE case_id = ? ORDER BY completed_at DESC',
      [caseId]
    );
    return rows.map((r) => this.mapReviewSummary(r));
  }

  getReviewDetail(reviewId: string): ReviewRunDetail | null {
    const row = this.db.get<Record<string, unknown>>(
      'SELECT * FROM review_runs WHERE id = ?',
      [reviewId]
    );
    if (!row) return null;

    const agentRows = this.db.all<Record<string, unknown>>(
      'SELECT * FROM agent_executions WHERE review_id = ? ORDER BY started_at ASC',
      [reviewId]
    );
    const traceRows = this.db.all<Record<string, unknown>>(
      'SELECT * FROM execution_traces WHERE review_id = ? ORDER BY sequence_no ASC',
      [reviewId]
    );
    const actionRows = this.db.all<Record<string, unknown>>(
      'SELECT * FROM execution_actions WHERE review_id = ? ORDER BY executed_at ASC',
      [reviewId]
    );

    const agentRuns: AgentRunRecord[] = agentRows.map((a) => ({
      id: String(a.id),
      reviewId: String(a.review_id),
      caseId: String(a.case_id),
      agentName: a.agent_name as AgentRunRecord['agentName'],
      agentVersion: String(a.agent_version),
      goal: String(a.goal),
      status: a.status as AgentRunRecord['status'],
      recommendation: a.recommendation as RecommendationDecision,
      riskScore: Number(a.risk_score),
      confidence: Number(a.confidence),
      attempts: Number(a.attempts),
      retried: Number(a.retried) === 1,
      durationMs: Number(a.duration_ms),
      providerMode: a.provider_mode as AgentRunRecord['providerMode'],
      fallbackUsed: Number(a.fallback_used) === 1,
      fallbackReason: (a.fallback_reason as string | null) ?? null,
      inputPayload: safeJsonParse(a.input_payload_json, {}),
      outputPayload: safeJsonParse(a.output_payload_json, {} as AnyAgentOutput),
      startedAt: String(a.started_at),
      completedAt: String(a.completed_at)
    }));

    const traceEvents: ExecutionTraceEvent[] = traceRows.map((t) => ({
      id: String(t.id),
      reviewId: String(t.review_id),
      caseId: String(t.case_id),
      sequence: Number(t.sequence_no),
      eventType: t.event_type as ExecutionTraceEvent['eventType'],
      agentName: t.agent_name as ExecutionTraceEvent['agentName'],
      status: t.status as ExecutionTraceEvent['status'],
      attempt: Number(t.attempt),
      durationMs: Number(t.duration_ms),
      message: String(t.message),
      inputSnapshot: t.input_snapshot_json ? safeJsonParse(t.input_snapshot_json, null) : null,
      outputSnapshot: t.output_snapshot_json ? safeJsonParse(t.output_snapshot_json, null) : null,
      errorMessage: (t.error_message as string | null) ?? null,
      timestamp: String(t.timestamp)
    }));

    const executionActions: ExecutionActionRecord[] = actionRows.map((act) => ({
      id: String(act.id),
      caseId: String(act.case_id),
      reviewId: String(act.review_id),
      actionType: act.action_type as ExecutionActionRecord['actionType'],
      actorType: act.actor_type as ExecutionActionRecord['actorType'],
      actorId: String(act.actor_id),
      previousStatus: act.previous_status as CaseStatus,
      newStatus: act.new_status as CaseStatus,
      rationale: String(act.rationale),
      metadata: safeJsonParse(act.metadata_json, {}),
      executedAt: String(act.executed_at)
    }));

    return {
      ...this.mapReviewSummary(row),
      agentRuns,
      traceEvents,
      executionActions
    };
  }

  // ---------------------------------------------------------------------------
  // Execution Actions & Audit Logs
  // ---------------------------------------------------------------------------

  saveExecutionAction(action: Omit<ExecutionActionRecord, 'id' | 'executedAt'>): ExecutionActionRecord {
    const record: ExecutionActionRecord = {
      ...action,
      id: newId('act'),
      executedAt: new Date().toISOString()
    };
    this.db.run(
      `INSERT INTO execution_actions (
        id, case_id, review_id, action_type, actor_type, actor_id,
        previous_status, new_status, rationale, metadata_json, executed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        record.id,
        record.caseId,
        record.reviewId,
        record.actionType,
        record.actorType,
        record.actorId,
        record.previousStatus,
        record.newStatus,
        record.rationale,
        JSON.stringify(record.metadata),
        record.executedAt
      ]
    );
    return record;
  }

  appendAuditLog(entry: Omit<AuditLogRecord, 'id' | 'createdAt'>): AuditLogRecord {
    const record: AuditLogRecord = {
      ...entry,
      id: newId('aud'),
      createdAt: new Date().toISOString()
    };
    this.db.run(
      `INSERT INTO audit_logs (
        id, case_id, review_id, event_type, actor_type, actor_id,
        summary, details_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        record.id,
        record.caseId,
        record.reviewId,
        record.eventType,
        record.actorType,
        record.actorId,
        record.summary,
        JSON.stringify(record.details),
        record.createdAt
      ]
    );
    return record;
  }

  listAuditLogs(options?: { caseId?: string; limit?: number }): AuditLogRecord[] {
    const limit = Math.min(Math.max(options?.limit ?? 100, 1), 500);
    const rows = options?.caseId
      ? this.db.all<Record<string, unknown>>(
          'SELECT * FROM audit_logs WHERE case_id = ? ORDER BY created_at DESC LIMIT ?',
          [options.caseId, limit]
        )
      : this.db.all<Record<string, unknown>>(
          'SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?',
          [limit]
        );
    return rows.map((r) => ({
      id: String(r.id),
      caseId: (r.case_id as string | null) ?? null,
      reviewId: (r.review_id as string | null) ?? null,
      eventType: String(r.event_type),
      actorType: r.actor_type as AuditLogRecord['actorType'],
      actorId: String(r.actor_id),
      summary: String(r.summary),
      details: safeJsonParse(r.details_json, {}),
      createdAt: String(r.created_at)
    }));
  }
}
