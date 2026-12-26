import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { RecommendationDecision } from '../types';

interface OverrideModalProps {
  aiRecommendation: RecommendationDecision;
  initialDecision: RecommendationDecision;
  onClose: () => void;
  onSubmit: (payload: {
    decision: RecommendationDecision;
    reviewerName: string;
    rationale: string;
  }) => Promise<void>;
}

export function OverrideModal({
  aiRecommendation,
  initialDecision,
  onClose,
  onSubmit
}: OverrideModalProps) {
  const [decision, setDecision] = useState<RecommendationDecision>(initialDecision);
  const [reviewerName, setReviewerName] = useState('Ananya Sharma (Compliance Officer)');
  const [rationale, setRationale] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (rationale.trim().length < 5) {
      setError('Please provide an audit rationale (at least 5 characters).');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await onSubmit({ decision, reviewerName: reviewerName.trim(), rationale: rationale.trim() });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record decision.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Human Review / Override Decision</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
              AI consolidated recommendation: <strong>{aiRecommendation.replace(/_/g, ' ')}</strong>.
              Recording a human decision invokes the deterministic ActionExecutor and persists an audit log.
            </div>
            {error && <div className="alert-error">{error}</div>}
            <div className="field">
              <label>Final Decision</label>
              <select
                value={decision}
                onChange={(e) => setDecision(e.target.value as RecommendationDecision)}
              >
                <option value="APPROVE">Approve Onboarding</option>
                <option value="REFER_MANUAL_REVIEW">Keep in Manual Review</option>
                <option value="REJECT">Reject Onboarding</option>
              </select>
            </div>
            <div className="field">
              <label>Reviewer Name</label>
              <input
                value={reviewerName}
                onChange={(e) => setReviewerName(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>Audit Rationale (Required)</label>
              <textarea
                rows={4}
                placeholder="Explain why you are confirming or overriding the multi-agent recommendation..."
                value={rationale}
                onChange={(e) => setRationale(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isSaving}>
              {isSaving ? 'Executing...' : 'Record Final Decision'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
