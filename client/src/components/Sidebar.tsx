import { useMemo, useState } from 'react';
import { Plus, Upload, Search } from 'lucide-react';
import type { OnboardingCaseRecord, RiskLevel } from '../types';
import { humanizeLabel } from '../utils/format';

interface SidebarProps {
  cases: OnboardingCaseRecord[];
  selectedCaseId: string | null;
  onSelectCase: (id: string) => void;
  onOpenCreate: () => void;
  onOpenUpload: () => void;
}

type FilterKey = 'ALL' | 'NEW' | 'PENDING_HUMAN' | 'COMPLETED';

function riskDotClass(risk: RiskLevel | null): string {
  if (risk === 'LOW') return 'emerald';
  if (risk === 'MEDIUM') return 'amber';
  if (risk === 'HIGH' || risk === 'CRITICAL') return 'rose';
  return '';
}

export function Sidebar({
  cases,
  selectedCaseId,
  onSelectCase,
  onOpenCreate,
  onOpenUpload
}: SidebarProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKey>('ALL');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cases.filter((c) => {
      if (filter === 'NEW' && c.status !== 'NEW') return false;
      if (
        filter === 'PENDING_HUMAN' &&
        c.status !== 'AWAITING_HUMAN_APPROVAL' &&
        c.status !== 'MANUAL_REVIEW_REQUIRED'
      ) {
        return false;
      }
      if (
        filter === 'COMPLETED' &&
        c.status !== 'APPROVED' &&
        c.status !== 'AUTO_APPROVED' &&
        c.status !== 'REJECTED'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        c.caseReference.toLowerCase().includes(q) ||
        c.customerProfile.fullName.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q)
      );
    });
  }, [cases, filter, query]);

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <div className="sidebar-heading-row">
          <h2 className="sidebar-heading">Review queue</h2>
          <span className="sidebar-count">
            {filtered.length} of {cases.length}
          </span>
        </div>

        <div className="sidebar-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={onOpenCreate}>
            <Plus size={14} />
            New case
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenUpload}>
            <Upload size={13} />
            Upload JSON
          </button>
        </div>

        <div className="search-input-wrap">
          <Search size={13} className="search-icon" />
          <input
            type="text"
            className="search-input"
            placeholder="Search name or reference"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="filter-pills">
          {([
            ['ALL', 'All'],
            ['NEW', 'New'],
            ['PENDING_HUMAN', 'Needs action'],
            ['COMPLETED', 'Decided']
          ] as Array<[FilterKey, string]>).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`filter-pill ${filter === key ? 'active' : ''}`}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="case-list">
        {filtered.length === 0 ? (
          <div className="empty-state">
            <span style={{ fontSize: 13 }}>No matching cases.</span>
          </div>
        ) : (
          filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`case-item ${selectedCaseId === item.id ? 'selected' : ''}`}
              onClick={() => onSelectCase(item.id)}
            >
              <div className="case-item-header">
                <span className="case-ref mono">{item.caseReference}</span>
                {item.latestRiskLevel && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 11.5,
                      color: 'var(--ink-secondary)'
                    }}
                  >
                    <span className={`status-dot ${riskDotClass(item.latestRiskLevel)}`} aria-hidden="true" />
                    {humanizeLabel(item.latestRiskLevel)}
                  </span>
                )}
              </div>
              <p className="case-name">{item.customerProfile.fullName}</p>
              <div className="case-meta">
                <span>{humanizeLabel(item.status)}</span>
                <span aria-hidden="true">·</span>
                <span>{humanizeLabel(item.source)}</span>
              </div>
            </button>
          ))
        )}
      </div>
    </aside>
  );
}
