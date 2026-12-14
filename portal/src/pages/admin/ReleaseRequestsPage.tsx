import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import type { Lead, StaffUser } from '@shared/types';
import { db } from '../../lib/firebase';
import { apiFetch } from '../../lib/api';
import { listStaffUsers } from '../../lib/users';
import { useCachedLoad } from '../../lib/queryCache';

export default function ReleaseRequestsPage() {
  const [requests, setRequests] = useState<Lead[]>([]);
  const [salesUsers, setSalesUsers] = useState<StaffUser[]>([]);
  const [reassignTargets, setReassignTargets] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const cachedLoad = useCachedLoad();
  const load = useCallback(async () => {
    setError(null);
    try {
      await cachedLoad(
        'admin:release-requests',
        async () => {
          const [reqSnap, usersRes] = await Promise.all([
            getDocs(
              query(
                collection(db, 'leads'),
                where('releaseRequested', '==', true),
                orderBy('updatedAt', 'desc'),
              ),
            ),
            listStaffUsers(),
          ]);
          return {
            requests: reqSnap.docs.map((d) => ({ ...(d.data() as Lead), id: d.id })),
            salesUsers: usersRes.users.filter((u) => u.active && u.role === 'sales'),
          };
        },
        (v) => {
          setRequests(v.requests);
          setSalesUsers(v.salesUsers);
        },
        setLoading,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load release requests');
    } finally {
      setLoading(false);
    }
  }, [cachedLoad]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDecision = async (lead: Lead, decision: 'approve' | 'decline') => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/leads/${lead.id}/release-decision`, {
        method: 'POST',
        body: {
          decision,
          assignToUserId: decision === 'approve' ? reassignTargets[lead.id] || null : undefined,
        },
      });
      setNotice(
        decision === 'approve'
          ? `Approved release for ${lead.businessName}.`
          : `Declined release for ${lead.businessName}.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision failed');
    }
  };

  return (
    <div className="stack">
      <div className="page-header">
        <h1>Release Requests</h1>
      </div>

      {notice && <div className="alert alert-success" role="status">{notice}</div>}
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {loading ? (
        <p className="muted">Loading release requests...</p>
      ) : requests.length === 0 ? (
        <div className="card empty-state">
          <p>No pending release requests.</p>
        </div>
      ) : (
        <div className="stack-sm">
          {requests.map((lead) => (
            <article key={lead.id} className="card stack-sm">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div>
                  <Link to={`/leads/${lead.id}`}>
                    <strong>{lead.businessName}</strong>
                  </Link>
                  <div className="muted">Current owner: {lead.ownerName ?? 'Unassigned'}</div>
                </div>
                <span className="badge badge-warning">Release requested</span>
              </div>
              <p><strong>Reason:</strong> {lead.releaseRequestReason}</p>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div className="field" style={{ minWidth: 220 }}>
                  <label htmlFor={`rel-target-${lead.id}`}>Approve & assign to</label>
                  <select
                    id={`rel-target-${lead.id}`}
                    className="select"
                    value={reassignTargets[lead.id] ?? ''}
                    onChange={(e) =>
                      setReassignTargets((prev) => ({ ...prev, [lead.id]: e.target.value }))
                    }
                  >
                    <option value="">Unassigned queue</option>
                    {salesUsers
                      .filter((s) => s.uid !== lead.ownerId)
                      .map((s) => (
                        <option key={s.uid} value={s.uid}>{s.fullName}</option>
                      ))}
                  </select>
                </div>
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void handleDecision(lead, 'approve')}
                  >
                    Approve release
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void handleDecision(lead, 'decline')}
                  >
                    Decline
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
