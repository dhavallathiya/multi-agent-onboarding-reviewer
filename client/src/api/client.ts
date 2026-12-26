import type {
  AuditLogRecord,
  CaseDetailResponse,
  ExecutionActionRecord,
  HumanDecisionRequest,
  OnboardingCaseInput,
  OnboardingCaseRecord,
  ReviewRunDetail,
  RunReviewRequest,
  SystemInfoResponse
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {})
    },
    ...init
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string; issues?: Array<{ path: string; message: string }> };
  if (!res.ok) {
    const issueSummary =
      body.issues && body.issues.length > 0
        ? ` (${body.issues.slice(0, 3).map((i) => `${i.path}: ${i.message}`).join('; ')})`
        : '';
    throw new Error(`${body.error || `Request failed (${res.status})`}${issueSummary}`);
  }
  return body as T;
}

export const apiClient = {
  getSystemInfo(): Promise<SystemInfoResponse> {
    return requestJson<SystemInfoResponse>('/system/info');
  },

  listCases(): Promise<{ cases: OnboardingCaseRecord[] }> {
    return requestJson<{ cases: OnboardingCaseRecord[] }>('/cases');
  },

  getCaseDetail(caseId: string): Promise<CaseDetailResponse> {
    return requestJson<CaseDetailResponse>(`/cases/${encodeURIComponent(caseId)}`);
  },

  createCase(input: OnboardingCaseInput): Promise<{ caseRecord: OnboardingCaseRecord }> {
    return requestJson<{ caseRecord: OnboardingCaseRecord }>('/cases', {
      method: 'POST',
      body: JSON.stringify(input)
    });
  },

  uploadCaseJson(payload: string | object): Promise<{ caseRecord: OnboardingCaseRecord }> {
    return requestJson<{ caseRecord: OnboardingCaseRecord }>('/cases/upload', {
      method: 'POST',
      body: JSON.stringify({ payload })
    });
  },

  deleteCase(caseId: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson<{ deleted: boolean; id: string }>(`/cases/${encodeURIComponent(caseId)}`, {
      method: 'DELETE'
    });
  },

  runReview(
    caseId: string,
    payload: RunReviewRequest
  ): Promise<{
    caseRecord: OnboardingCaseRecord;
    reviewDetail: ReviewRunDetail;
    auditLogs: AuditLogRecord[];
  }> {
    return requestJson(`/cases/${encodeURIComponent(caseId)}/review`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  getReviewDetail(reviewId: string): Promise<{ reviewDetail: ReviewRunDetail }> {
    return requestJson(`/reviews/${encodeURIComponent(reviewId)}`);
  },

  submitHumanDecision(
    caseId: string,
    payload: HumanDecisionRequest
  ): Promise<{
    caseRecord: OnboardingCaseRecord;
    action: ExecutionActionRecord;
    reviewDetail: ReviewRunDetail;
    auditLogs: AuditLogRecord[];
  }> {
    return requestJson(`/cases/${encodeURIComponent(caseId)}/decision`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  listAuditLogs(caseId?: string, limit = 100): Promise<{ auditLogs: AuditLogRecord[] }> {
    const query = new URLSearchParams();
    if (caseId) query.set('caseId', caseId);
    query.set('limit', String(limit));
    return requestJson(`/audit?${query.toString()}`);
  }
};
