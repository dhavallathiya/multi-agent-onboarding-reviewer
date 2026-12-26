import { useMemo, useState } from 'react';
import { ChevronRight, AlertCircle, RotateCcw, CheckCircle2, Info } from 'lucide-react';
import type { ExecutionTraceEvent } from '../types';
import { formatDateTime, formatDuration } from '../utils/format';

interface ExecutionTraceProps {
  events: ExecutionTraceEvent[];
}

export function ExecutionTrace({ events }: ExecutionTraceProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const expandableIds = useMemo(
    () =>
      events
        .filter((e) => e.inputSnapshot !== null || e.outputSnapshot !== null || e.errorMessage !== null)
        .map((e) => e.id),
    [events]
  );

  const expandedCount = expandableIds.filter((id) => expandedIds.has(id)).length;

  const toggle = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => setExpandedIds(new Set(expandableIds));
  const collapseAll = () => setExpandedIds(new Set());

  if (events.length === 0) {
    return (
      <div className="card">
        <div className="empty-state">No execution trace events recorded yet.</div>
      </div>
    );
  }

  return (
    <div>
      {/* Anchored summary bar with live expanded counter (Quartr 1903973058 pattern) */}
      <div className="trace-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink)' }}>
            Execution Timeline
          </span>
          <span className="badge badge-slate mono" aria-live="polite">
            {expandedCount} / {expandableIds.length} expanded
          </span>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={expandAll}
            disabled={expandableIds.length === 0 || expandedCount === expandableIds.length}
          >
            Expand All
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={collapseAll}
            disabled={expandedCount === 0}
          >
            Collapse All
          </button>
        </div>
      </div>

      <div className="trace-list">
        {events.map((evt) => {
          const isExpanded = expandedIds.has(evt.id);
          const hasPayload =
            evt.inputSnapshot !== null || evt.outputSnapshot !== null || evt.errorMessage !== null;
          const panelId = `trace-panel-${evt.id}`;
          const StatusIcon =
            evt.status === 'ERROR'
              ? AlertCircle
              : evt.status === 'WARNING'
                ? RotateCcw
                : evt.status === 'SUCCESS'
                  ? CheckCircle2
                  : Info;

          return (
            <div
              key={evt.id}
              className={`trace-item ${evt.status} ${isExpanded ? 'expanded' : ''}`}
            >
              <button
                type="button"
                className="trace-row"
                disabled={!hasPayload}
                aria-expanded={hasPayload ? isExpanded : undefined}
                aria-controls={hasPayload ? panelId : undefined}
                onClick={() => hasPayload && toggle(evt.id)}
              >
                <div className="trace-left">
                  <div className="trace-seq mono" aria-hidden="true">
                    {evt.sequence}
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <StatusIcon
                        size={13}
                        aria-hidden="true"
                        color={
                          evt.status === 'ERROR'
                            ? '#be123c'
                            : evt.status === 'WARNING'
                              ? '#b45309'
                              : evt.status === 'SUCCESS'
                                ? '#059669'
                                : '#1d4ed8'
                        }
                      />
                      <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--ink)' }}>{evt.agentName}</span>
                      <span className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{evt.eventType}</span>
                      {evt.attempt > 1 && (
                        <span className="badge badge-amber">Attempt {evt.attempt}</span>
                      )}
                    </div>
                    <p className="trace-msg">{evt.message}</p>
                  </div>
                </div>

                <div className="trace-right">
                  <span className="badge badge-slate mono">{formatDuration(evt.durationMs)}</span>
                  <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                    {formatDateTime(evt.timestamp)}
                  </span>
                  {hasPayload && (
                    <span className="trace-chevron" aria-hidden="true">
                      <ChevronRight size={15} />
                    </span>
                  )}
                </div>
              </button>

              {hasPayload && (
                <div
                  id={panelId}
                  role="region"
                  aria-label={`${evt.agentName} step ${evt.sequence} payload`}
                  className={`trace-collapse ${isExpanded ? 'open' : ''}`}
                  aria-hidden={!isExpanded}
                >
                  <div className="trace-collapse-inner">
                    <div className="trace-json-grid">
                      {evt.inputSnapshot !== null && (
                        <div>
                          <div
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              color: '#93c5fd',
                              textTransform: 'uppercase'
                            }}
                          >
                            Input Snapshot
                          </div>
                          <pre>{JSON.stringify(evt.inputSnapshot, null, 2)}</pre>
                        </div>
                      )}
                      {evt.outputSnapshot !== null && (
                        <div>
                          <div
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              color: '#6ee7b7',
                              textTransform: 'uppercase'
                            }}
                          >
                            Output Snapshot
                          </div>
                          <pre>{JSON.stringify(evt.outputSnapshot, null, 2)}</pre>
                        </div>
                      )}
                      {evt.errorMessage && (
                        <div>
                          <div
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              color: '#fda4af',
                              textTransform: 'uppercase'
                            }}
                          >
                            Error Detail
                          </div>
                          <pre>{evt.errorMessage}</pre>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
