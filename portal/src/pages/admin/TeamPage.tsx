import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, getDocs, query, where } from 'firebase/firestore';
import type { AgendaItem, StaffUser, TeamMemberSummary } from '@shared/types';
import { formatIstDate, isAgendaOverdue, todayIst } from '@shared/ist';
import { db } from '../../lib/firebase';
import { useCachedLoad } from '../../lib/queryCache';

/** Same computation as GET /api/admin/team-summary, read directly from Firestore (admin-only by rules). */
async function loadTeamSummary(date: string): Promise<TeamMemberSummary[]> {
  const [usersSnap, agendaSnap] = await Promise.all([
    getDocs(query(collection(db, 'users'), where('active', '==', true))),
    getDocs(query(collection(db, 'agendaItems'), where('date', '==', date))),
  ]);

  const staff = usersSnap.docs
    .map((d) => ({ ...(d.data() as StaffUser), uid: d.id }))
    .filter((u) => u.role === 'sales' || u.role === 'support')
    .sort((a, b) => a.fullName.localeCompare(b.fullName));

  const nowDate = new Date();
  const byOwner = new Map<string, { done: number; pending: number; overdue: number }>();
  for (const d of agendaSnap.docs) {
    const item = d.data() as AgendaItem;
    const counts = byOwner.get(item.ownerId) ?? { done: 0, pending: 0, overdue: 0 };
    if (item.state === 'Done') counts.done += 1;
    else if (item.state === 'Pending') {
      if (isAgendaOverdue(item, nowDate)) counts.overdue += 1;
      else counts.pending += 1;
    }
    byOwner.set(item.ownerId, counts);
  }

  return staff.map((u) => {
    const c = byOwner.get(u.uid) ?? { done: 0, pending: 0, overdue: 0 };
    return {
      uid: u.uid,
      fullName: u.fullName,
      username: u.username,
      role: u.role as 'sales' | 'support',
      doneCount: c.done,
      pendingCount: c.pending,
      overdueCount: c.overdue,
    };
  });
}

export default function TeamPage() {
  const [date, setDate] = useState(() => todayIst());
  const [summary, setSummary] = useState<TeamMemberSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cachedLoad = useCachedLoad();
  const load = useCallback(async () => {
    setError(null);
    try {
      await cachedLoad(`admin:team:${date}`, () => loadTeamSummary(date), setSummary, setLoading);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load team overview');
    } finally {
      setLoading(false);
    }
  }, [date, cachedLoad]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Team Overview</h1>
          <p className="muted">{formatIstDate(date)} (IST)</p>
        </div>
        <div className="field" style={{ minWidth: 180 }}>
          <label htmlFor="team-date">Date</label>
          <input
            id="team-date"
            className="input"
            type="date"
            value={date}
            onChange={(e) => {
              if (e.target.value) setDate(e.target.value);
            }}
          />
        </div>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {loading ? (
        <p className="muted">Loading team...</p>
      ) : summary.length === 0 ? (
        <div className="card empty-state">
          <p>No active Sales or Support staff yet.</p>
        </div>
      ) : (
        <div className="stack-sm">
          {summary.map((m) => (
            <article key={m.uid} className="card row" style={{ justifyContent: 'space-between' }}>
              <div>
                <strong>{m.fullName}</strong>{' '}
                <span className="badge badge-accent">{m.role}</span>
                <div className="muted">@{m.username}</div>
              </div>
              <div className="row">
                <span className="badge badge-success">Done: {m.doneCount}</span>
                <span className="badge badge-info">Pending: {m.pendingCount}</span>
                <span className="badge badge-danger">Overdue: {m.overdueCount}</span>
                <Link
                  to={`/admin/team/${m.uid}?date=${encodeURIComponent(date)}`}
                  className="btn btn-ghost btn-sm"
                >
                  View agenda
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
