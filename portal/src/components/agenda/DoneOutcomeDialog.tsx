import { useState, type FormEvent } from 'react';
import type { AgendaItem } from '@shared/types';
import { apiFetch, isOfflineError } from '../../lib/api';
import ModalDialog from '../ModalDialog';

interface DoneOutcomeDialogProps {
  item: AgendaItem | null;
  onClose: () => void;
  onSaved: () => void;
}

export default function DoneOutcomeDialog({ item, onClose, onSaved }: DoneOutcomeDialogProps) {
  const [outcome, setOutcome] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!item) return;
    if (!outcome.trim()) {
      setError('Enter an outcome note');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/agenda/${item.id}/done`, {
        method: 'POST',
        offlineMessage: 'No connection. Could not mark item Done.',
        body: { outcome: outcome.trim() },
      });
      setOutcome('');
      onSaved();
      onClose();
    } catch (err) {
      setError(
        isOfflineError(err)
          ? 'No connection. Could not mark item Done.'
          : err instanceof Error
            ? err.message
            : 'Failed to save outcome',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog open={Boolean(item)} onClose={onClose} title="Mark item Done">
      <form className="stack-sm" onSubmit={handleSubmit}>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <div className="field">
          <label htmlFor="done-outcome">Outcome note *</label>
          <textarea
            id="done-outcome"
            className="textarea"
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
            placeholder="What was decided or completed?"
          />
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Saving...' : 'Mark Done'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
