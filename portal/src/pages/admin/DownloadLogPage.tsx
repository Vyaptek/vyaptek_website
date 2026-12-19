import { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { INSTALLER_PRODUCTS, type DownloadLogEntry, type InstallerProduct, type StaffUser } from '@shared/types';
import { addDaysIst, formatIstDateTime, istStartOfDayUtcMs } from '@shared/ist';
import { db } from '../../lib/firebase';
import { listStaffUsers } from '../../lib/users';
import { useCachedLoad } from '../../lib/queryCache';

export default function DownloadLogPage() {
  const [logs, setLogs] = useState<DownloadLogEntry[]>([]);
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [userFilter, setUserFilter] = useState('');
  const [productFilter, setProductFilter] = useState<'' | InstallerProduct>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const cachedLoad = useCachedLoad();
  const load = useCallback(async () => {
    setError(null);
    try {
      await cachedLoad(
        'admin:download-log',
        async () => {
          const [logsSnap, usersRes] = await Promise.all([
            getDocs(query(collection(db, 'downloadLogs'), orderBy('downloadedAtMs', 'desc'), limit(200))),
            listStaffUsers(),
          ]);
          return {
            logs: logsSnap.docs.map((d) => ({ ...(d.data() as DownloadLogEntry), id: d.id })),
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
      setError(err instanceof Error ? err.message : 'Failed to load download log');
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
    return logs.filter((entry) => {
      if (userFilter && entry.uid !== userFilter) return false;
      if (productFilter && entry.product !== productFilter) return false;
      if (fromMs !== null && entry.downloadedAtMs < fromMs) return false;
      if (toMs !== null && entry.downloadedAtMs >= toMs) return false;
      return true;
    });
  }, [logs, userFilter, productFilter, dateFrom, dateTo]);

  return (
    <div className="stack">
      <div className="page-header">
        <h1>Download Log</h1>
        <button type="button" className="btn btn-ghost" onClick={() => void load()} disabled={loading}>
          Refresh
        </button>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <section className="card grid-filters" aria-label="Download log filters">
        <div className="field">
          <label htmlFor="dl-user">User</label>
          <select
            id="dl-user"
            className="select"
            value={userFilter}
            onChange={(e) => setUserFilter(e.target.value)}
          >
            <option value="">All users</option>
            {users.map((u) => (
              <option key={u.uid} value={u.uid}>
                {u.fullName} (@{u.username})
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="dl-product">Product</label>
          <select
            id="dl-product"
            className="select"
            value={productFilter}
            onChange={(e) => setProductFilter(e.target.value as '' | InstallerProduct)}
          >
            <option value="">All products</option>
            {INSTALLER_PRODUCTS.map((p) => (
              <option key={p} value={p}>
                {p.toUpperCase()}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="dl-from">From date</label>
          <input
            id="dl-from"
            className="input"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="dl-to">To date</label>
          <input
            id="dl-to"
            className="input"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
          />
        </div>
      </section>

      {loading ? (
        <p className="muted">Loading download history...</p>
      ) : filtered.length === 0 ? (
        <div className="card empty-state">
          <p>No matching download entries.</p>
        </div>
      ) : (
        <div
          className="card table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Download log entries"
        >
          <table className="data-table">
            <thead>
              <tr>
                <th>Time (IST)</th>
                <th>User</th>
                <th>Role</th>
                <th>Product</th>
                <th>Version</th>
                <th>File name</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((entry) => (
                <tr key={entry.id}>
                  <td data-label="Time" style={{ whiteSpace: 'nowrap' }}>{formatIstDateTime(entry.downloadedAtMs)}</td>
                  <td data-label="User">
                    <span>
                      {entry.userFullName}{' '}
                      <span className="muted">(@{entry.username})</span>
                    </span>
                  </td>
                  <td data-label="Role">
                    <span className="badge badge-accent">{entry.role}</span>
                  </td>
                  <td data-label="Product">{entry.product.toUpperCase()}</td>
                  <td data-label="Version">v{entry.version}</td>
                  <td data-label="File">{entry.fileName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
