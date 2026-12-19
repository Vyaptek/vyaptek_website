import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import type { AuditLogEntry, StaffUser } from '@shared/types';
import { formatIstDateTime, istStartOfDayUtcMs, addDaysIst } from '@shared/ist';
import { db } from '../../lib/firebase';
import { apiFetch } from '../../lib/api';
import { listStaffUsers } from '../../lib/users';
import ModalDialog from '../../components/ModalDialog';
import { useCachedLoad } from '../../lib/queryCache';

export default function AuditLogPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [actorFilter, setActorFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [purgeOpen, setPurgeOpen] = useState(false);
  const [purgeDate, setPurgeDate] = useState('');

  const cachedLoad = useCachedLoad();
  const load = useCallback(async () => {
    setError(null);
    try {
      await cachedLoad(
        'admin:audit-log',
        async () => {
          const [logsSnap, usersRes] = await Promise.all([
            getDocs(query(collection(db, 'auditLogs'), orderBy('createdAtMs', 'desc'), limit(300))),
            listStaffUsers(),
          ]);
          return {
            logs: logsSnap.docs.map((d) => ({ ...(d.data() as AuditLogEntry), id: d.id })),
            users: usersRes.users,
          };
        },
        (v) => {
          setLogs(v.logs);
          setUsers(v.users);
        },
        setLoading,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit log');
    } finally {
      setLoading(false);
    }
  }, [cachedLoad]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const fromMs = dateFrom ? istStartOfDayUtcMs(dateFrom) : null;
    const toMs = dateTo ? istStartOfDayUtcMs(addDaysIst(dateTo, 1)) : null;
    return logs.filter((l) => {
      if (actorFilter && l.actorId !== actorFilter) return false;
      if (fromMs !== null && l.createdAtMs < fromMs) return false;
      if (toMs !== null && l.createdAtMs >= toMs) return false;
      return true;
    });
  }, [logs, actorFilter, dateFrom, dateTo]);

  const handlePurge = async (e: FormEvent) => {
    e.preventDefault();
    if (!purgeDate) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ deletedCount: number }>('/api/admin/audit-logs/purge', {
        method: 'POST',
        body: { beforeDate: purgeDate },
      });
      setPurgeOpen(false);
      setNotice(`Purged ${res.deletedCount} audit entries before ${purgeDate}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Purge failed');
    }
  };

  return (
    <div className="stack">
      <div className="page-header">
        <h1>Audit Log</h1>
        <button type="button" className="btn btn-ghost" onClick={() => setPurgeOpen(true)}>
          Delete older entries
        </button>
      </div>

      {notice && <div className="alert alert-success" role="status">{notice}</div>}
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <section className="card grid-filters" aria-label="Filters">
        <div className="field">
          <label htmlFor="aud-actor">User</label>
          <select
            id="aud-actor"
            className="select"
            value={actorFilter}
            onChange={(e) => setActorFilter(e.target.value)}
          >
            <option value="">All users</option>
            {users.map((u) => (
              <option key={u.uid} value={u.uid}>{u.fullName} (@{u.username})</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="aud-from">From date</label>
          <input
            id="aud-from"
            className="input"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="aud-to">To date</label>
          <input
            id="aud-to"
            className="input"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
          />
        </div>
      </section>

      {loading ? (
        <p className="muted">Loading audit entries...</p>
      ) : filtered.length === 0 ? (
        <div className="card empty-state">
          <p>No matching audit entries.</p>
        </div>
      ) : (
        <div
          className="card table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Audit log entries"
        >
          <table className="data-table">
            <thead>
              <tr>
                <th>Time (IST)</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((entry) => (
                <tr key={entry.id}>
                  <td data-label="Time" style={{ whiteSpace: 'nowrap' }}>{formatIstDateTime(entry.createdAtMs)}</td>
                  <td data-label="Actor">{entry.actorName}</td>
                  <td data-label="Action"><span className="badge">{entry.action}</span></td>
                  <td data-label="Details">{entry.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ModalDialog
        open={purgeOpen}
        onClose={() => setPurgeOpen(false)}
        title="Delete audit entries older than date"
      >
        <form className="stack-sm" onSubmit={handlePurge}>
          <p className="muted">
            Entries created before the start of the chosen IST date will be deleted, and this
            deletion will be recorded as a new audit entry.
          </p>
          <div className="field">
            <label htmlFor="purge-date">Delete entries before</label>
            <input
              id="purge-date"
              className="input"
              type="date"
              value={purgeDate}
              onChange={(e) => setPurgeDate(e.target.value)}
              required
            />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={() => setPurgeOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-danger" disabled={!purgeDate}>
              Delete older entries
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
