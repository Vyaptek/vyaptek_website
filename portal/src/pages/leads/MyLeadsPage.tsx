import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { LEAD_STATUSES, PRODUCT_INTERESTS, type Lead, type LeadStatus, type ProductInterest } from '@shared/types';
import { formatIstDate } from '@shared/ist';
import { db } from '../../lib/firebase';
import { useAuth } from '../../auth/AuthContext';
import { isOfflineError } from '../../lib/api';
import { useCachedLoad } from '../../lib/queryCache';

const PAGE_SIZE = 50;

export default function MyLeadsPage() {
  const { user, handleSessionExpired } = useAuth();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<LeadStatus | ''>('');
  const [productFilter, setProductFilter] = useState<ProductInterest | ''>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [limitCount, setLimitCount] = useState(PAGE_SIZE);

  const cachedLoad = useCachedLoad();
  const loadLeads = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      await cachedLoad(
        `myleads:${user.uid}:${limitCount}`,
        async () => {
          const q = query(
            collection(db, 'leads'),
            where('ownerId', '==', user.uid),
            orderBy('leadDate', 'desc'),
            limit(limitCount),
          );
          const snap = await getDocs(q);
          return snap.docs.map((d) => ({ ...(d.data() as Lead), id: d.id }));
        },
        setLeads,
        setLoading,
      );
    } catch (err) {
      if (isOfflineError(err)) {
        setError('No connection. Could not load leads.');
      } else if (err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === 'permission-denied') {
        handleSessionExpired();
      } else {
        setError('Could not load leads.');
      }
    } finally {
      setLoading(false);
    }
  }, [user, limitCount, handleSessionExpired, cachedLoad]);

  useEffect(() => {
    void loadLeads();
  }, [loadLeads]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (statusFilter && l.status !== statusFilter) return false;
      if (productFilter && l.product !== productFilter) return false;
      if (dateFrom && l.leadDate < dateFrom) return false;
      if (dateTo && l.leadDate > dateTo) return false;
      if (
        q &&
        !l.businessName.toLowerCase().includes(q) &&
        !l.mobile.includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [leads, statusFilter, productFilter, dateFrom, dateTo, search]);

  return (
    <div className="stack">
      <div className="page-header">
        <h1>My Leads</h1>
        <Link to="/leads/new" className="btn btn-primary">
          Add lead
        </Link>
      </div>

      <section className="card stack-sm" aria-label="Filters">
        <div className="grid-filters">
          <div className="field">
            <label htmlFor="ml-search">Search business or mobile</label>
            <input
              id="ml-search"
              className="input"
              placeholder="Name or 10-digit mobile"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="ml-status">Status</label>
            <select
              id="ml-status"
              className="select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as LeadStatus | '')}
            >
              <option value="">All statuses</option>
              {LEAD_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="ml-product">Product</label>
            <select
              id="ml-product"
              className="select"
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value as ProductInterest | '')}
            >
              <option value="">All products</option>
              {PRODUCT_INTERESTS.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="ml-from">From date</label>
            <input
              id="ml-from"
              className="input"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="ml-to">To date</label>
            <input
              id="ml-to"
              className="input"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </div>
        </div>
      </section>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {loading ? (
        <p className="muted">Loading leads...</p>
      ) : filtered.length === 0 ? (
        <div className="card empty-state">
          <p>No leads match the current filters.</p>
        </div>
      ) : (
        <div className="stack-sm">
          {filtered.map((lead) => (
            <Link
              key={lead.id}
              to={`/leads/${lead.id}`}
              className="card stack-sm"
              style={{ textDecoration: 'none' }}
            >
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div>
                  <strong>{lead.businessName}</strong>
                  <div className="muted">
                    {lead.contactName} · {lead.mobile}
                    {lead.city ? ` · ${lead.city}` : ''}
                  </div>
                </div>
                <div className="row">
                  <span className="badge badge-accent">{lead.product}</span>
                  <span className={`badge ${lead.status === 'Won' ? 'badge-success' : lead.status === 'Lost' ? 'badge-danger' : 'badge-info'}`}>
                    {lead.status}
                  </span>
                </div>
              </div>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="muted">
                  Lead date: {formatIstDate(lead.leadDate)} · {lead.source}
                </span>
                {lead.releaseRequested && (
                  <span className="badge badge-warning">Release requested</span>
                )}
                {!lead.releaseRequested && lead.releaseDecision === 'declined' && (
                  <span className="badge badge-danger">Release declined</span>
                )}
              </div>
            </Link>
          ))}

          {leads.length >= limitCount && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setLimitCount((c) => c + PAGE_SIZE)}
            >
              Load more leads
            </button>
          )}
        </div>
      )}
    </div>
  );
}
