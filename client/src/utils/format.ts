import type {
  CaseStatus,
  RecommendationDecision,
  RiskLevel
} from '../types';

export function formatCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return 'Not provided';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0
  }).format(amount);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function humanizeLabel(value: string): string {
  return value
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function getStatusBadgeClass(status: CaseStatus): string {
  switch (status) {
    case 'APPROVED':
    case 'AUTO_APPROVED':
      return 'badge badge-emerald';
    case 'REJECTED':
      return 'badge badge-rose';
    case 'AWAITING_HUMAN_APPROVAL':
    case 'MANUAL_REVIEW_REQUIRED':
      return 'badge badge-amber';
    case 'IN_REVIEW':
      return 'badge badge-blue';
    default:
      return 'badge badge-slate';
  }
}

export function getRecommendationBadgeClass(rec: RecommendationDecision): string {
  if (rec === 'APPROVE') return 'badge badge-emerald';
  if (rec === 'REJECT') return 'badge badge-rose';
  return 'badge badge-amber';
}

export function getRiskBadgeClass(risk: RiskLevel | null): string {
  switch (risk) {
    case 'LOW':
      return 'badge badge-emerald';
    case 'MEDIUM':
      return 'badge badge-amber';
    case 'HIGH':
    case 'CRITICAL':
      return 'badge badge-rose';
    default:
      return 'badge badge-slate';
  }
}

export function getRiskBarColor(score: number): string {
  if (score >= 70) return '#dc2626';
  if (score >= 45) return '#ea580c';
  if (score >= 22) return '#d97706';
  return '#059669';
}
