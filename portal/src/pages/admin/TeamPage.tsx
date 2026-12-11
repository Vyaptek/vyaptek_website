import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { TeamMemberSummary } from '@shared/types';
import { formatIstDate, todayIst } from '@shared/ist';
import { apiFetch } from '../../lib/api';

export default function TeamPage() {
  const [date, setDate] = useState(() => todayIst());
  const [summary, setSummary] = useState<TeamMemberSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ date: string; summary: TeamMemberSummary[] }>(
        `/api/admin/team-summary?date=${encodeURIComponent(date)}`,
      );
      setSummary(res.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load team overview');
    } finally {
      setLoading(false);
    }
  }, [date]);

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
