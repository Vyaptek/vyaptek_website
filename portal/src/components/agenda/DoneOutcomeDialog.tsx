import { useEffect, useState, type FormEvent } from 'react';
import { SALES_AGENDA_TYPES, type AgendaItem, type SalesAgendaType } from '@shared/types';
import { addDaysIst, todayIst } from '@shared/ist';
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

  // Follow-up (AC-5.8): only for sales items linked to a lead.
  const canFollowUp = Boolean(item && item.kind === 'sales' && item.leadId);
  const [followUp, setFollowUp] = useState(false);
  const [fuType, setFuType] = useState<SalesAgendaType>('Follow-up');
  const [fuDate, setFuDate] = useState(() => addDaysIst(todayIst(), 1));
  const [fuTime, setFuTime] = useState('10:00');
  const [fuNotes, setFuNotes] = useState('');

  useEffect(() => {
    if (!item) return;
    setOutcome('');
    setError(null);
    setFollowUp(false);
    setFuType('Follow-up');
    setFuDate(addDaysIst(todayIst(), 1));
    setFuTime(item.startTime || '10:00');
    setFuNotes('');
  }, [item]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!item) return;
    if (!outcome.trim()) {
      setError('Enter an outcome note');
      return;
    }
    if (followUp && canFollowUp && (!fuDate || !fuTime)) {
      setError('Choose a date and time for the follow-up');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/agenda/${item.id}/done`, {
        method: 'POST',
        offlineMessage: 'No connection. Could not mark item Done.',
        body: {
          outcome: outcome.trim(),
          ...(followUp && canFollowUp
            ? {
                followUp: {
                  type: fuType,
                  date: fuDate,
                  startTime: fuTime,
                  notes: fuNotes.trim(),
                },
              }
            : {}),
        },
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

        {canFollowUp && (
          <>
            <label className="row" htmlFor="done-followup" style={{ gap: 8 }}>
              <input
                id="done-followup"
                type="checkbox"
                checked={followUp}
                onChange={(e) => setFollowUp(e.target.checked)}
              />
              Schedule a follow-up for {item?.leadBusinessName ?? 'this lead'}
            </label>

            {followUp && (
              <div className="stack-sm">
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="fu-type">Type *</label>
                    <select
                      id="fu-type"
                      className="select"
                      value={fuType}
                      onChange={(e) => setFuType(e.target.value as SalesAgendaType)}
                    >
                      {SALES_AGENDA_TYPES.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="fu-date">Date (IST) *</label>
                    <input
                      id="fu-date"
                      className="input"
                      type="date"
                      min={todayIst()}
                      value={fuDate}
                      onChange={(e) => setFuDate(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="fu-time">Start time (IST) *</label>
                    <input
                      id="fu-time"
                      className="input"
                      type="time"
                      value={fuTime}
                      onChange={(e) => setFuTime(e.target.value)}
                    />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="fu-notes">Follow-up notes (optional)</label>
                  <textarea
                    id="fu-notes"
                    className="textarea"
                    value={fuNotes}
                    onChange={(e) => setFuNotes(e.target.value)}
                    placeholder="What to do on the follow-up?"
                  />
                </div>
              </div>
            )}
          </>
        )}

        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Saving...' : followUp && canFollowUp ? 'Mark Done & schedule' : 'Mark Done'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
