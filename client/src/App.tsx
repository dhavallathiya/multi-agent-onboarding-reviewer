import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  Activity,
  Bot,
  Bug,
  FileSpreadsheet,
  History,
  Play,
  ScrollText,
  Trash2,
  X
} from 'lucide-react';
import { apiClient } from './api/client';
import { AgentCard } from './components/AgentCard';
import { AuditLogPanel } from './components/AuditLogPanel';
import { CaseOverviewCard } from './components/CaseOverviewCard';
import { CreateCaseModal } from './components/CreateCaseModal';
import { ExecutionTrace } from './components/ExecutionTrace';
import { Header } from './components/Header';
import { OverrideModal } from './components/OverrideModal';
import { RecommendationBanner } from './components/RecommendationBanner';
import { Sidebar } from './components/Sidebar';
import { UploadJsonModal } from './components/UploadJsonModal';
import type {
  AgentFaultSimulation,
  AgentName,
  AutonomyMode,
  CaseDetailResponse,
  FaultSimulationType,
  OnboardingCaseInput,
  OnboardingCaseRecord,
  RecommendationDecision,
  ReviewRunDetail,
  SystemInfoResponse
} from './types';
import { formatDateTime, formatDuration, humanizeLabel } from './utils/format';

type TabKey = 'agents' | 'trace' | 'case_data' | 'audit' | 'history';

const ALL_AGENTS: AgentName[] = [
  'IdentityVerificationAgent',
  'EmploymentFinancialAgent',
  'RiskComplianceAgent'
];

const TAB_ORDER: TabKey[] = ['agents', 'trace', 'case_data', 'audit', 'history'];

export function App() {
  const [systemInfo, setSystemInfo] = useState<SystemInfoResponse | null>(null);
  const [autonomyMode, setAutonomyMode] = useState<AutonomyMode>('HUMAN_APPROVAL_REQUIRED');
  const [cases, setCases] = useState<OnboardingCaseRecord[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [caseDetail, setCaseDetail] = useState<CaseDetailResponse | null>(null);
  const [activeReview, setActiveReview] = useState<ReviewRunDetail | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('agents');
  const tabsRef = useRef<HTMLDivElement>(null);
  const tabBtnRefs = useRef<Record<TabKey, HTMLButtonElement | null>>({
    agents: null,
    trace: null,
    case_data: null,
    audit: null,
    history: null
  });

  const syncTabIndicator = useCallback(() => {
    const bar = tabsRef.current;
    const activeEl = tabBtnRefs.current[activeTab];
    if (!bar || !activeEl) return;
    bar.style.setProperty('--tab-x', `${activeEl.offsetLeft}px`);
    bar.style.setProperty('--tab-w', `${activeEl.offsetWidth}px`);
  }, [activeTab]);

  useLayoutEffect(() => {
    syncTabIndicator();
    const bar = tabsRef.current;
    if (!bar || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => syncTabIndicator());
    observer.observe(bar);
    return () => observer.disconnect();
  }, [syncTabIndicator, activeReview, caseDetail]);

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex = -1;
    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % TAB_ORDER.length;
    else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = TAB_ORDER.length - 1;
    if (nextIndex === -1) return;
    e.preventDefault();
    const nextTab = TAB_ORDER[nextIndex];
    setActiveTab(nextTab);
    tabBtnRefs.current[nextTab]?.focus();
  };

  const [isLoadingCases, setIsLoadingCases] = useState(true);
  const [isRunningReview, setIsRunningReview] = useState(false);
  const [isSubmittingDecision, setIsSubmittingDecision] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [overrideInitialDecision, setOverrideInitialDecision] = useState<RecommendationDecision | null>(null);

  // Optional Fault Simulation Controls (for testing retry/fallback live in the UI)
  const [showSimPanel, setShowSimPanel] = useState(false);
  const [simFaults, setSimFaults] = useState<Record<AgentName, { enabled: boolean; faultType: FaultSimulationType; failAttempts: number }>>({
    IdentityVerificationAgent: { enabled: false, faultType: 'RUNTIME_ERROR', failAttempts: 1 },
    EmploymentFinancialAgent: { enabled: false, faultType: 'MALFORMED_OUTPUT', failAttempts: 1 },
    RiskComplianceAgent: { enabled: false, faultType: 'TIMEOUT', failAttempts: 3 }
  });

  const loadSystemAndCases = useCallback(async (preferredCaseId?: string) => {
    setIsLoadingCases(true);
    setError(null);
    try {
      const [info, listRes] = await Promise.all([
        apiClient.getSystemInfo(),
        apiClient.listCases()
      ]);
      setSystemInfo(info);
      setCases(listRes.cases);
      const targetId =
        preferredCaseId && listRes.cases.some((c) => c.id === preferredCaseId)
          ? preferredCaseId
          : listRes.cases[0]?.id ?? null;
      setSelectedCaseId((prev) => preferredCaseId ? targetId : (prev && listRes.cases.some((c) => c.id === prev) ? prev : targetId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach backend API.');
    } finally {
      setIsLoadingCases(false);
    }
  }, []);

  const loadCaseDetail = useCallback(async (caseId: string) => {
    setError(null);
    try {
      const detail = await apiClient.getCaseDetail(caseId);
      setCaseDetail(detail);
      setActiveReview(detail.latestReviewDetail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load case details.');
    }
  }, []);

  useEffect(() => {
    void loadSystemAndCases();
  }, [loadSystemAndCases]);

  useEffect(() => {
    if (selectedCaseId) {
      void loadCaseDetail(selectedCaseId);
    } else {
      setCaseDetail(null);
      setActiveReview(null);
    }
  }, [selectedCaseId, loadCaseDetail]);

  const handleRunReview = async () => {
    if (!selectedCaseId) return;
    setIsRunningReview(true);
    setError(null);
    try {
      const faultSimulations: AgentFaultSimulation[] = ALL_AGENTS
        .filter((name) => simFaults[name].enabled)
        .map((name) => ({
          agentName: name,
          faultType: simFaults[name].faultType,
          failAttempts: simFaults[name].failAttempts
        }));

      const res = await apiClient.runReview(selectedCaseId, {
        autonomyMode,
        faultSimulations
      });

      setActiveReview(res.reviewDetail);
      setCases((prev) => prev.map((c) => (c.id === res.caseRecord.id ? res.caseRecord : c)));
      setCaseDetail((prev) =>
        prev
          ? {
              ...prev,
              caseRecord: res.caseRecord,
              latestReviewDetail: res.reviewDetail,
              reviews: [res.reviewDetail, ...prev.reviews.filter((r) => r.id !== res.reviewDetail.id)],
              auditLogs: res.auditLogs
            }
          : prev
      );
      setActiveTab(faultSimulations.length > 0 ? 'trace' : 'agents');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Multi-agent review failed.');
    } finally {
      setIsRunningReview(false);
    }
  };

  const handleSubmitDecision = async (payload: {
    decision: RecommendationDecision;
    reviewerName: string;
    rationale: string;
  }) => {
    if (!selectedCaseId || !activeReview) return;
    setIsSubmittingDecision(true);
    setError(null);
    try {
      const res = await apiClient.submitHumanDecision(selectedCaseId, {
        reviewId: activeReview.id,
        ...payload
      });
      setActiveReview(res.reviewDetail);
      setCases((prev) => prev.map((c) => (c.id === res.caseRecord.id ? res.caseRecord : c)));
      setCaseDetail((prev) =>
        prev
          ? {
              ...prev,
              caseRecord: res.caseRecord,
              latestReviewDetail: res.reviewDetail,
              reviews: prev.reviews.map((r) => (r.id === res.reviewDetail.id ? res.reviewDetail : r)),
              auditLogs: res.auditLogs
            }
          : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to execute human decision.');
      throw err;
    } finally {
      setIsSubmittingDecision(false);
    }
  };

  const handleQuickDecision = async (decision: RecommendationDecision) => {
    if (!activeReview) return;
    const isOverride = activeReview.finalRecommendation !== decision;
    if (isOverride) {
      setOverrideInitialDecision(decision);
      return;
    }
    await handleSubmitDecision({
      decision,
      reviewerName: 'Compliance Officer (Dashboard)',
      rationale: `Confirmed AI consolidated recommendation (${decision}) via human approval gate.`
    });
  };

  const handleCreateCase = async (input: OnboardingCaseInput) => {
    const res = await apiClient.createCase(input);
    await loadSystemAndCases(res.caseRecord.id);
    setActiveTab('case_data');
  };

  const handleUploadJson = async (jsonText: string) => {
    const res = await apiClient.uploadCaseJson(jsonText);
    await loadSystemAndCases(res.caseRecord.id);
    setActiveTab('case_data');
  };

  const handleDeleteCase = async () => {
    if (!caseDetail) return;
    if (!window.confirm(`Delete synthetic case ${caseDetail.caseRecord.caseReference}?`)) return;
    try {
      await apiClient.deleteCase(caseDetail.caseRecord.id);
      await loadSystemAndCases();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete case.');
    }
  };

  const handleSelectHistoryReview = async (reviewId: string) => {
    try {
      const res = await apiClient.getReviewDetail(reviewId);
      setActiveReview(res.reviewDetail);
      setActiveTab('agents');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load historical review.');
    }
  };

  const selectedFaultCount = ALL_AGENTS.filter((name) => simFaults[name].enabled).length;

  return (
    <div className="app-shell">
      <Header
        autonomyMode={autonomyMode}
        onChangeAutonomyMode={setAutonomyMode}
        systemInfo={systemInfo}
        onRefresh={() => void loadSystemAndCases(selectedCaseId ?? undefined)}
        isRefreshing={isLoadingCases}
      />

      <div className="app-body">
        <Sidebar
          cases={cases}
          selectedCaseId={selectedCaseId}
          onSelectCase={setSelectedCaseId}
          onOpenCreate={() => setShowCreateModal(true)}
          onOpenUpload={() => setShowUploadModal(true)}
        />

        <main className="workspace">
          {error && (
            <div className="alert-error">
              <span>{error}</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setError(null)}>
                <X size={14} />
              </button>
            </div>
          )}

          {!caseDetail ? (
            <div className="card">
              <div className="empty-state">
                <Bot size={36} color="#94a3b8" />
                <div style={{ fontWeight: 600, color: 'var(--ink)' }}>
                  {isLoadingCases ? 'Loading synthetic onboarding cases...' : 'Select or create an onboarding case'}
                </div>
                <span style={{ fontSize: 12.5 }}>
                  Use the sidebar to pick a pre-loaded scenario, create a new case, or upload JSON.
                </span>
              </div>
            </div>
          ) : (
            <>
              <div className="case-toolbar">
                <div className="case-toolbar-title">
                  <h2>{caseDetail.caseRecord.customerProfile.fullName}</h2>
                  <div className="case-toolbar-sub">
                    <span className="mono">{caseDetail.caseRecord.caseReference}</span>
                    <span aria-hidden="true">·</span>
                    <span>{humanizeLabel(caseDetail.caseRecord.customerProfile.accountType)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{caseDetail.caseRecord.supportingDocuments.length} documents</span>
                  </div>
                </div>

                <div className="case-toolbar-actions">
                  <button
                    type="button"
                    className={`btn btn-secondary btn-sm ${selectedFaultCount > 0 ? 'sim-active' : ''}`}
                    onClick={() => setShowSimPanel((v) => !v)}
                  >
                    <Bug size={14} />
                    Fault test{selectedFaultCount > 0 ? ` (${selectedFaultCount})` : ''}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={isRunningReview}
                    onClick={() => void handleRunReview()}
                  >
                    <Play size={14} />
                    {isRunningReview ? 'Running review...' : 'Run review'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void handleDeleteCase()}
                    title="Delete synthetic case"
                    aria-label="Delete case"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              {showSimPanel && (
                <div className="sim-panel">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                    <strong style={{ fontSize: 13, color: 'var(--amber)' }}>
                      Fault simulation (demo retries, backoff & fallback)
                    </strong>
                    <span style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                      Fail 1x recovers on retry · Fail 3x triggers fallback
                    </span>
                  </div>
                  <div className="sim-grid">
                    {ALL_AGENTS.map((name) => {
                      const cfg = simFaults[name];
                      return (
                        <div key={name} className="sim-row">
                          <label className="checkbox-row" style={{ fontWeight: 600, fontSize: 12 }}>
                            <input
                              type="checkbox"
                              checked={cfg.enabled}
                              onChange={(e) =>
                                setSimFaults((prev) => ({
                                  ...prev,
                                  [name]: { ...prev[name], enabled: e.target.checked }
                                }))
                              }
                            />
                            {name}
                          </label>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <select
                              style={{ flex: 1, fontSize: 11.5, padding: '4px 6px' }}
                              disabled={!cfg.enabled}
                              value={cfg.faultType}
                              onChange={(e) =>
                                setSimFaults((prev) => ({
                                  ...prev,
                                  [name]: { ...prev[name], faultType: e.target.value as FaultSimulationType }
                                }))
                              }
                            >
                              <option value="RUNTIME_ERROR">Runtime Error</option>
                              <option value="TIMEOUT">Timeout</option>
                              <option value="MALFORMED_OUTPUT">Malformed Output</option>
                            </select>
                            <select
                              style={{ width: 92, fontSize: 11.5, padding: '4px 6px' }}
                              disabled={!cfg.enabled}
                              value={cfg.failAttempts}
                              onChange={(e) =>
                                setSimFaults((prev) => ({
                                  ...prev,
                                  [name]: { ...prev[name], failAttempts: Number(e.target.value) }
                                }))
                              }
                            >
                              <option value={1}>Fail 1x</option>
                              <option value={2}>Fail 2x</option>
                              <option value={3}>Fail 3x</option>
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeReview ? (
                <RecommendationBanner
                  caseRecord={caseDetail.caseRecord}
                  review={activeReview}
                  onQuickDecision={(d) => void handleQuickDecision(d)}
                  onOpenOverride={(d) => setOverrideInitialDecision(d)}
                  isSubmitting={isSubmittingDecision}
                />
              ) : (
                <div className="card">
                  <div className="card-body" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                    <div>
                      <strong style={{ fontSize: 14 }}>Ready for Multi-Agent Review</strong>
                      <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                        Run the Supervisor Orchestrator to coordinate <strong>IdentityVerificationAgent</strong>,{' '}
                        <strong>EmploymentFinancialAgent</strong>, and <strong>RiskComplianceAgent</strong> in{' '}
                        <strong>{humanizeLabel(autonomyMode)}</strong> mode.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={isRunningReview}
                      onClick={() => void handleRunReview()}
                    >
                      <Play size={14} />
                      Start Review Now
                    </button>
                  </div>
                </div>
              )}

              <div
                ref={tabsRef}
                className="tabs"
                role="tablist"
                aria-label="Case review views"
              >
                <span className="tabs-indicator" aria-hidden="true" />
                {([
                  { key: 'agents' as TabKey, label: 'Agent findings', count: activeReview?.agentRuns.length ?? 0, Icon: Bot },
                  { key: 'trace' as TabKey, label: 'Execution trace', count: activeReview?.traceEvents.length ?? 0, Icon: Activity },
                  { key: 'case_data' as TabKey, label: 'Case data', count: 6, Icon: FileSpreadsheet },
                  { key: 'audit' as TabKey, label: 'Audit trail', count: caseDetail.auditLogs.length, Icon: ScrollText },
                  { key: 'history' as TabKey, label: 'Run history', count: caseDetail.reviews.length, Icon: History }
                ]).map(({ key, label, count, Icon }, idx) => (
                  <button
                    key={key}
                    id={`tab-${key}`}
                    ref={(el) => {
                      tabBtnRefs.current[key] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === key}
                    aria-controls={`tabpanel-${key}`}
                    tabIndex={activeTab === key ? 0 : -1}
                    className={`tab-btn ${activeTab === key ? 'active' : ''}`}
                    onClick={() => setActiveTab(key)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  >
                    <Icon size={14} aria-hidden="true" />
                    <span>{label}</span>
                    <span className="tab-count">{count}</span>
                  </button>
                ))}
              </div>

              <div
                key={activeTab}
                id={`tabpanel-${activeTab}`}
                role="tabpanel"
                aria-labelledby={`tab-${activeTab}`}
                className="tab-panel-enter"
              >
                {activeTab === 'agents' && (
                  activeReview ? (
                    <div className="agents-grid">
                      {activeReview.agentRuns.map((run) => (
                        <AgentCard key={run.id} run={run} />
                      ))}
                    </div>
                  ) : (
                    <CaseOverviewCard caseRecord={caseDetail.caseRecord} />
                  )
                )}

                {activeTab === 'trace' && (
                  <ExecutionTrace events={activeReview?.traceEvents ?? []} />
                )}

                {activeTab === 'case_data' && (
                  <CaseOverviewCard caseRecord={caseDetail.caseRecord} />
                )}

                {activeTab === 'audit' && (
                  <AuditLogPanel
                    auditLogs={caseDetail.auditLogs}
                    executionActions={activeReview?.executionActions ?? []}
                  />
                )}

                {activeTab === 'history' && (
                  <div className="card">
                    <div className="card-header">
                      <h4 className="card-title">Past Orchestration Runs</h4>
                    </div>
                    {caseDetail.reviews.length === 0 ? (
                      <div className="empty-state">No review runs executed for this case yet.</div>
                    ) : (
                      <div className="table-wrap">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Completed</th>
                              <th>Autonomy Mode</th>
                              <th>Recommendation</th>
                              <th>Risk</th>
                              <th>Provider</th>
                              <th>Duration</th>
                              <th>Result Status</th>
                              <th></th>
                            </tr>
                          </thead>
                          <tbody>
                            {caseDetail.reviews.map((rev) => (
                              <tr key={rev.id}>
                                <td className="mono" style={{ fontSize: 11.5 }}>{formatDateTime(rev.completedAt)}</td>
                                <td>{humanizeLabel(rev.autonomyMode)}</td>
                                <td><strong>{humanizeLabel(rev.finalRecommendation)}</strong></td>
                                <td className="mono">{rev.overallRiskLevel} ({rev.overallRiskScore})</td>
                                <td className="mono">{rev.providerModeUsed}</td>
                                <td className="mono">{formatDuration(rev.totalDurationMs)}</td>
                                <td>{humanizeLabel(rev.resultingCaseStatus)}</td>
                                <td>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => void handleSelectHistoryReview(rev.id)}
                                  >
                                    View
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </main>
      </div>

      {showCreateModal && (
        <CreateCaseModal
          onClose={() => setShowCreateModal(false)}
          onCreate={handleCreateCase}
        />
      )}

      {showUploadModal && (
        <UploadJsonModal
          onClose={() => setShowUploadModal(false)}
          onUpload={handleUploadJson}
        />
      )}

      {overrideInitialDecision && activeReview && (
        <OverrideModal
          aiRecommendation={activeReview.finalRecommendation}
          initialDecision={overrideInitialDecision}
          onClose={() => setOverrideInitialDecision(null)}
          onSubmit={handleSubmitDecision}
        />
      )}
    </div>
  );
}
