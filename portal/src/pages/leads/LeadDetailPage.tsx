import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { collection, doc, getDoc, getDocs, orderBy, query } from 'firebase/firestore';
import {
  LEAD_STATUSES,
  LOST_REASONS,
  type AgendaItemType,
  type Lead,
  type LeadHistoryEntry,
  type LeadStatus,
  type LostReason,
} from '@shared/types';
import { formatIstDate, formatIstDateTime } from '@shared/ist';
import { db } from '../../lib/firebase';
import { apiFetch, isOfflineError } from '../../lib/api';
import { useAuth } from '../../auth/AuthContext';
import ModalDialog from '../../components/ModalDialog';
import AccessRefusedPage from '../AccessRefusedPage';
import AgendaFormDialog from '../../components/agenda/AgendaFormDialog';
import { useCachedLoad } from '../../lib/queryCache';

export default function LeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, handleSessionExpired } = useAuth();
  const [lead, setLead] = useState<Lead | null>(null);
  const [history, setHistory] = useState<LeadHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [noteText, setNoteText] = useState('');
  const [lostModalOpen, setLostModalOpen] = useState(false);
  const [lostReason, setLostReason] = useState<LostReason>('Price');
  const [lostReasonText, setLostReasonText] = useState('');

  const [releaseOpen, setReleaseOpen] = useState(false);
  const [releaseReason, setReleaseReason] = useState('');

  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleType, setScheduleType] = useState<AgendaItemType | undefined>(undefined);

  const cachedLoad = useCachedLoad();
  const load = useCallback(async () => {
    if (!id) return;
    setError(null);
    setDenied(false);
    try {
      await cachedLoad(
        `lead:${id}`,
        async () => {
          const [leadSnap, histSnap] = await Promise.all([
            getDoc(doc(db, 'leads', id)),
            getDocs(query(collection(db, 'leads', id, 'history'), orderBy('createdAtMs', 'desc'))),
          ]);
          return {
            lead: leadSnap.exists() ? { ...(leadSnap.data() as Lead), id: leadSnap.id } : null,
            history: histSnap.docs.map((d) => ({ ...(d.data() as LeadHistoryEntry), id: d.id })),
          };
        },
        (v) => {
          if (!v.lead) {
            setDenied(true);
            return;
          }
          setLead(v.lead);
          setHistory(v.history);
        },
        setLoading,
      );
    } catch (err) {
      if (isOfflineError(err)) {
        setError('No connection. Could not load lead.');
      } else if (err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === 'permission-denied') {
        setDenied(true);
      } else {
        setError('Could not load lead.');
      }
    } finally {
      setLoading(false);
    }
  }, [id, cachedLoad]);

  useEffect(() => {
    void load();
  }, [load]);

  const applyStatus = async (status: LeadStatus, reason?: LostReason, reasonText?: string) => {
    if (!lead) return;
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/leads/${lead.id}`, {
        method: 'PATCH',
        offlineMessage: 'No connection. Your status change has not been saved.',
        body: {
          status,
          lostReason: reason,
          lostReasonText: reasonText,
          expectedVersion: lead.version,
        },
      });
      setNotice(`Status updated to ${status}.`);
      setLostModalOpen(false);
      await load();
    } catch (err) {
      if (isOfflineError(err)) {
        setError('No connection. Your status change has not been saved.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not update status');
      }
    }
  };

  const handleStatusSelect = (next: LeadStatus) => {
    if (!lead || next === lead.status) return;
    if (next === 'Lost') {
      setLostReason('Price');
      setLostReasonText('');
      setLostModalOpen(true);
      return;
    }
    void applyStatus(next);
  };

  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!lead || !noteText.trim()) return;
    setError(null);
    try {
      await apiFetch(`/api/leads/${lead.id}/notes`, {
        method: 'POST',
        offlineMessage: 'No connection. Your note has not been saved.',
        body: { note: noteText.trim() },
      });
      setNoteText('');
      await load();
    } catch (err) {
      if (err && typeof err === 'object' && 'status' in err && (err as { status: number }).status === 401) {
        handleSessionExpired();
        return;
      }
      setError(err instanceof Error ? err.message : 'Could not add note');
    }
  };

  const handleReleaseSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!lead || !releaseReason.trim()) return;
    setError(null);
    try {
      await apiFetch(`/api/leads/${lead.id}/release-request`, {
        method: 'POST',
        body: { reason: releaseReason.trim() },
      });
      setReleaseOpen(false);
      setReleaseReason('');
      setNotice('Release requested. Admin will review.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not request release');
    }
  };

  if (loading) return <p className="muted">Loading lead...</p>;
  if (denied || !lead) return <AccessRefusedPage />;

  return (
    <div className="stack" style={{ maxWidth: 820 }}>
      <div className="page-header">
        <div>
          <Link to={user?.role === 'admin' ? '/admin/leads' : '/leads'} className="muted">
            ← Back to leads
          </Link>
          <h1>{lead.businessName}</h1>
        </div>
        <div className="row">
          <span className="badge badge-accent">{lead.product}</span>
          <span className="badge badge-info">{lead.status}</span>
          {lead.releaseRequested && <span className="badge badge-warning">Release requested</span>}
          {!lead.releaseRequested && lead.releaseDecision === 'declined' && (
            <span className="badge badge-danger">Release declined</span>
          )}
        </div>
      </div>

      {notice && <div className="alert alert-success" role="status">{notice}</div>}
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <section className="card stack-sm">
        <div className="grid-2">
          <div>
            <p><strong>Contact:</strong> {lead.contactName}</p>
            <p><strong>Mobile:</strong> {lead.mobile}</p>
            {lead.email && <p><strong>Email:</strong> {lead.email}</p>}
            {lead.city && <p><strong>City:</strong> {lead.city}</p>}
            {lead.address && <p><strong>Address:</strong> {lead.address}</p>}
          </div>
          <div>
            <p><strong>Owner:</strong> {lead.ownerName ?? 'Unassigned'}</p>
            <p><strong>Lead date:</strong> {formatIstDate(lead.leadDate)}</p>
            <p><strong>Source:</strong> {lead.source}</p>
            <p><strong>Created by:</strong> {lead.createdByName} on {formatIstDateTime(lead.createdAtMs)}</p>
            {lead.status === 'Lost' && lead.lostReason && (
              <p>
                <strong>Lost reason:</strong> {lead.lostReason}
                {lead.lostReasonText ? ` — ${lead.lostReasonText}` : ''}
              </p>
            )}
          </div>
        </div>
        {lead.notes && (
          <p><strong>Initial notes:</strong> {lead.notes}</p>
        )}
      </section>

      <section className="card stack-sm">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="field" style={{ minWidth: 220 }}>
            <label htmlFor="ld-status">Pipeline status</label>
            <select
              id="ld-status"
              className="select"
              value={lead.status}
              onChange={(e) => handleStatusSelect(e.target.value as LeadStatus)}
            >
              {LEAD_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div className="row">
            {lead.ownerId && (
              <>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setScheduleType('Follow-up');
                    setScheduleOpen(true);
                  }}
                >
                  Schedule follow-up
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setScheduleType(undefined);
                    setScheduleOpen(true);
                  }}
                >
                  Schedule agenda item
                </button>
              </>
            )}
            {user?.role === 'sales' && !lead.releaseRequested && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setReleaseOpen(true)}
              >
                Request release
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="card stack">
        <h2 style={{ fontSize: '1.0625rem' }}>Add Note</h2>
        <form className="stack-sm" onSubmit={handleAddNote}>
          <div className="field">
            <label htmlFor="ld-note">Note (cannot be edited or deleted once saved)</label>
            <textarea
              id="ld-note"
              className="textarea"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
            />
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={!noteText.trim()}>
              Save note
            </button>
          </div>
        </form>
      </section>

      <section className="card stack-sm">
        <h2 style={{ fontSize: '1.0625rem' }}>History</h2>
        {history.length === 0 ? (
          <p className="muted">No history entries yet.</p>
        ) : (
          <div className="stack-sm">
            {history.map((h) => (
              <div key={h.id} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
                <p>{h.message}</p>
                <p className="muted">
                  {h.actorName} · {formatIstDateTime(h.createdAtMs)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      <ModalDialog
        open={lostModalOpen}
        onClose={() => setLostModalOpen(false)}
        title="Reason for marking Lost"
      >
        <form
          className="stack-sm"
          onSubmit={(e) => {
            e.preventDefault();
            if (lostReason === 'Other' && !lostReasonText.trim()) {
              setError('Enter details for Other lost reason');
              return;
            }
            void applyStatus('Lost', lostReason, lostReasonText.trim());
          }}
        >
          <div className="field">
            <label htmlFor="lost-reason">Lost reason</label>
            <select
              id="lost-reason"
              className="select"
              value={lostReason}
              onChange={(e) => setLostReason(e.target.value as LostReason)}
            >
              {LOST_REASONS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          {lostReason === 'Other' && (
            <div className="field">
              <label htmlFor="lost-other-text">Specify reason</label>
              <input
                id="lost-other-text"
                className="input"
                value={lostReasonText}
                onChange={(e) => setLostReasonText(e.target.value)}
                required
              />
            </div>
          )}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={() => setLostModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-danger">
              Mark Lost
            </button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={releaseOpen}
        onClose={() => setReleaseOpen(false)}
        title="Request lead release"
      >
        <form className="stack-sm" onSubmit={handleReleaseSubmit}>
          <div className="field">
            <label htmlFor="release-reason">Reason for release</label>
            <textarea
              id="release-reason"
              className="textarea"
              value={releaseReason}
              onChange={(e) => setReleaseReason(e.target.value)}
              required
            />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={() => setReleaseOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={!releaseReason.trim()}>
              Submit request
            </button>
          </div>
        </form>
      </ModalDialog>

      <AgendaFormDialog
        open={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        kind="sales"
        ownerId={lead.ownerId ?? user?.uid ?? ''}
        fixedLead={lead}
        defaultType={scheduleType}
        onSaved={() => {
          setNotice('Agenda item scheduled.');
          void load();
        }}
      />
    </div>
  );
}
