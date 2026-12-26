import { Briefcase, Fingerprint, ShieldAlert } from 'lucide-react';
import type { AgentRunRecord } from '../types';
import { formatDuration, humanizeLabel } from '../utils/format';

interface AgentCardProps {
  run: AgentRunRecord;
}

function getToneColor(score: number): string {
  if (score >= 70) return 'var(--rose)';
  if (score >= 22) return 'var(--amber)';
  return 'var(--emerald)';
}

function getRecDot(rec: AgentRunRecord['recommendation']): string {
  if (rec === 'APPROVE') return 'emerald';
  if (rec === 'REJECT') return 'rose';
  return 'amber';
}

export function AgentCard({ run }: AgentCardProps) {
  const output = run.outputPayload;
  const Icon =
    run.agentName === 'IdentityVerificationAgent'
      ? Fingerprint
      : run.agentName === 'EmploymentFinancialAgent'
        ? Briefcase
        : ShieldAlert;

  return (
    <article className={`agent-card ${run.fallbackUsed ? 'degraded' : ''}`}>
      <div className="agent-card-top">
        <div style={{ minWidth: 0 }}>
          <h4 className="agent-name">
            <Icon size={15} strokeWidth={2} color="var(--ink-secondary)" aria-hidden="true" />
            {run.agentName}
          </h4>
          <p className="agent-goal">{run.goal}</p>
        </div>
      </div>

      <div className="agent-meta-line">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--ink)', fontWeight: 600 }}>
          <span className={`status-dot ${getRecDot(run.recommendation)}`} aria-hidden="true" />
          {humanizeLabel(run.recommendation)}
        </span>
        <span aria-hidden="true">·</span>
        <span>{humanizeLabel(run.status)}</span>
        {run.retried && (
          <>
            <span aria-hidden="true">·</span>
            <span style={{ color: 'var(--amber)', fontWeight: 600 }}>{run.attempts} attempts</span>
          </>
        )}
        <span aria-hidden="true">·</span>
        <span className="mono">{formatDuration(run.durationMs)}</span>
      </div>

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 6 }}>
          <span style={{ color: 'var(--ink-secondary)' }}>
            Risk <strong className="tabular" style={{ color: 'var(--ink)' }}>{run.riskScore}</strong> / 100
          </span>
          <span style={{ color: 'var(--ink-secondary)' }}>
            Confidence <strong className="tabular" style={{ color: 'var(--ink)' }}>{Math.round(run.confidence * 100)}%</strong>
          </span>
        </div>
        <div className="risk-meter">
          <div
            className="risk-meter-fill"
            style={{
              width: `${Math.min(100, Math.max(2, run.riskScore))}%`,
              background: getToneColor(run.riskScore)
            }}
          />
        </div>
      </div>

      {run.fallbackUsed && run.fallbackReason && (
        <div className="finding-item WARNING">
          <div className="finding-title">Fallback activated after retries</div>
          <div className="finding-detail">{run.fallbackReason}</div>
        </div>
      )}

      <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
        {output.summary}
      </p>

      <div className="finding-list">
        {output.findings.map((finding, idx) => (
          <div key={`${finding.code}-${idx}`} className={`finding-item ${finding.severity}`}>
            <div className="finding-title">
              <span>{finding.title}</span>
              <span className="mono" style={{ fontSize: 10.5, color: 'var(--ink-muted)', fontWeight: 400 }}>
                {finding.code}
              </span>
            </div>
            <div className="finding-detail">{finding.detail}</div>
          </div>
        ))}
      </div>

      {output.missingEvidence.length > 0 && (
        <div style={{ fontSize: 12, color: 'var(--ink-secondary)', paddingTop: 2 }}>
          <strong style={{ color: 'var(--ink)' }}>Missing evidence:</strong>
          <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
            {output.missingEvidence.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
