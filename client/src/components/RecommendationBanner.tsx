import {
  AlertTriangle,
  CheckCircle2,
  ShieldX,
  SlidersHorizontal
} from 'lucide-react';
import type {
  OnboardingCaseRecord,
  RecommendationDecision,
  ReviewRunDetail
} from '../types';
import { formatDuration, humanizeLabel } from '../utils/format';

interface RecommendationBannerProps {
  caseRecord: OnboardingCaseRecord;
  review: ReviewRunDetail;
  onQuickDecision: (decision: RecommendationDecision) => void;
  onOpenOverride: (defaultDecision: RecommendationDecision) => void;
  isSubmitting: boolean;
}

export function RecommendationBanner({
  caseRecord,
  review,
  onQuickDecision,
  onOpenOverride,
  isSubmitting
}: RecommendationBannerProps) {
  const Icon =
    review.finalRecommendation === 'APPROVE'
      ? CheckCircle2
      : review.finalRecommendation === 'REJECT'
        ? ShieldX
        : AlertTriangle;

  const headline =
    review.finalRecommendation === 'APPROVE'
      ? 'Recommended: Approve onboarding'
      : review.finalRecommendation === 'REJECT'
        ? 'Recommended: Reject onboarding'
        : 'Recommended: Manual review';

  const statusColor =
    review.finalRecommendation === 'APPROVE'
      ? 'var(--emerald)'
      : review.finalRecommendation === 'REJECT'
        ? 'var(--rose)'
        : 'var(--amber)';

  const dotTone =
    caseRecord.status === 'APPROVED' || caseRecord.status === 'AUTO_APPROVED'
      ? 'emerald'
      : caseRecord.status === 'REJECTED'
        ? 'rose'
        : 'amber';

  return (
    <section className={`rec-banner ${review.finalRecommendation}`}>
      <div className="rec-top">
        <div className="rec-summary-col">
          <div className="rec-state-line">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--ink)', fontWeight: 500 }}>
              <span className={`status-dot ${dotTone}`} aria-hidden="true" />
              {humanizeLabel(caseRecord.status)}
            </span>
            <span aria-hidden="true">·</span>
            <span>{humanizeLabel(review.autonomyMode)}</span>
            {review.autoExecuted && (
              <>
                <span aria-hidden="true">·</span>
                <span style={{ color: 'var(--emerald)', fontWeight: 600 }}>Auto-executed</span>
              </>
            )}
            {review.hasAgentFailures && (
              <>
                <span aria-hidden="true">·</span>
                <span style={{ color: 'var(--amber)', fontWeight: 600 }}>Fallback triggered</span>
              </>
            )}
            {review.hasConflicts && (
              <>
                <span aria-hidden="true">·</span>
                <span style={{ color: 'var(--amber)', fontWeight: 600 }}>Agent conflict</span>
              </>
            )}
          </div>
          <h3 className="rec-headline" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Icon size={20} color={statusColor} strokeWidth={2.2} style={{ flexShrink: 0 }} />
            {headline}
          </h3>
        </div>

        <div className="rec-metrics">
          <div className="metric-box">
            <span className="metric-label">Risk score</span>
            <span className="metric-value">
              {review.overallRiskScore}
              <span className="metric-value-unit"> / 100</span>
            </span>
          </div>
          <div className="metric-box">
            <span className="metric-label">Tier</span>
            <span className="metric-value" style={{ color: statusColor }}>
              {humanizeLabel(review.overallRiskLevel)}
            </span>
          </div>
          <div className="metric-box">
            <span className="metric-label">Confidence</span>
            <span className="metric-value">
              {Math.round(review.confidence * 100)}
              <span className="metric-value-unit">%</span>
            </span>
          </div>
          <div className="metric-box">
            <span className="metric-label">Runtime</span>
            <span className="metric-value">{formatDuration(review.totalDurationMs)}</span>
          </div>
        </div>
      </div>

      <div className="rec-explanation">{review.explanation}</div>

      <div className="rec-actions">
        <span style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
          {review.requiresHumanApproval
            ? 'Paused before final status change. Confirm or override below.'
            : review.autoExecuted
              ? 'Executed automatically under Exception Only mode.'
              : 'Status finalized. You can record a compliance override.'}
        </span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-emerald btn-sm"
            disabled={isSubmitting}
            onClick={() => onQuickDecision('APPROVE')}
          >
            Approve
          </button>
          <button
            type="button"
            className="btn btn-amber btn-sm"
            disabled={isSubmitting}
            onClick={() => onQuickDecision('REFER_MANUAL_REVIEW')}
          >
            Manual review
          </button>
          <button
            type="button"
            className="btn btn-rose btn-sm"
            disabled={isSubmitting}
            onClick={() => onQuickDecision('REJECT')}
          >
            Reject
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={isSubmitting}
            onClick={() => onOpenOverride(review.finalRecommendation)}
          >
            <SlidersHorizontal size={13} />
            Override
          </button>
        </div>
      </div>
    </section>
  );
}
