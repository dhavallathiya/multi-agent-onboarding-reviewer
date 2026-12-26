import type { AuditLogRecord, ExecutionActionRecord } from '../types';
import { formatDateTime, humanizeLabel } from '../utils/format';

interface AuditLogPanelProps {
  auditLogs: AuditLogRecord[];
  executionActions: ExecutionActionRecord[];
}

export function AuditLogPanel({ auditLogs, executionActions }: AuditLogPanelProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {executionActions.length > 0 && (
        <div className="card">
          <div className="card-header">
            <h4 className="card-title">Deterministic Execution Actions (State Transitions)</h4>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Action</th>
                  <th>Actor</th>
                  <th>Transition</th>
                  <th>Rationale</th>
                </tr>
              </thead>
              <tbody>
                {executionActions.map((act) => (
                  <tr key={act.id}>
                    <td className="mono" style={{ whiteSpace: 'nowrap', fontSize: 11.5 }}>{formatDateTime(act.executedAt)}</td>
                    <td><span className="badge badge-blue mono">{act.actionType}</span></td>
                    <td>{act.actorId}</td>
                    <td className="mono" style={{ whiteSpace: 'nowrap', fontSize: 11.5 }}>
                      {act.previousStatus} → <strong>{act.newStatus}</strong>
                    </td>
                    <td>{act.rationale}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <h4 className="card-title">Persisted Database Audit Logs ({auditLogs.length})</h4>
        </div>
        {auditLogs.length === 0 ? (
          <div className="empty-state">No audit logs recorded yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Event</th>
                  <th>Actor</th>
                  <th>Summary</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="mono" style={{ whiteSpace: 'nowrap', fontSize: 11.5 }}>{formatDateTime(log.createdAt)}</td>
                    <td><span className="badge badge-slate mono">{log.eventType}</span></td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: 12 }}>{log.actorId}</div>
                      <div style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>{humanizeLabel(log.actorType)}</div>
                    </td>
                    <td>{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
