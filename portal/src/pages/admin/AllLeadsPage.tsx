import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import {
  LEAD_SOURCES,
  LEAD_STATUSES,
  PRODUCT_INTERESTS,
  type Lead,
  type LeadSource,
  type LeadStatus,
  type ProductInterest,
  type StaffUser,
} from '@shared/types';
import { formatIstDate } from '@shared/ist';
import { db } from '../../lib/firebase';
import { apiFetch, ApiError } from '../../lib/api';
import { listStaffUsers } from '../../lib/users';
import { useCachedLoad } from '../../lib/queryCache';
import ModalDialog from '../../components/ModalDialog';

export default function AllLeadsPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [salesUsers, setSalesUsers] = useState<StaffUser[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [ownerFilter, setOwnerFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<LeadStatus | ''>('');
  const [productFilter, setProductFilter] = useState<ProductInterest | ''>('');
  const [sourceFilter, setSourceFilter] = useState<LeadSource | ''>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [limitCount, setLimitCount] = useState(50);

  const [assignModal, setAssignModal] = useState<{
    leadIds: string[];
    expectedVersion?: number;
    label: string;
  } | null>(null);
  const [assignOwnerId, setAssignOwnerId] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null);
  const [confirmName, setConfirmName] = useState('');

  const cachedLoad = useCachedLoad();
  const load = useCallback(async () => {
    setError(null);
    try {
      await cachedLoad(
        `admin:leads:${limitCount}`,
        async () => {
          const [leadsSnap, usersRes] = await Promise.all([
            getDocs(query(collection(db, 'leads'), orderBy('leadDate', 'desc'), limit(limitCount))),
            listStaffUsers(),
          ]);
          return {
            leads: leadsSnap.docs.map((d) => ({ ...(d.data() as Lead), id: d.id })),
            salesUsers: usersRes.users.filter((u) => u.active && u.role === 'sales'),
          };
        },
        (v) => {
          setLeads(v.leads);
          setSalesUsers(v.salesUsers);
        },
        setLoading,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load leads');
    } finally {
      setLoading(false);
    }
  }, [limitCount, cachedLoad]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    return leads.filter((l) => {
      if (ownerFilter === '__unassigned__' && l.ownerId !== null) return false;
      if (ownerFilter && ownerFilter !== '__unassigned__' && l.ownerId !== ownerFilter) return false;
      if (statusFilter && l.status !== statusFilter) return false;
      if (productFilter && l.product !== productFilter) return false;
      if (sourceFilter && l.source !== sourceFilter) return false;
      if (dateFrom && l.leadDate < dateFrom) return false;
      if (dateTo && l.leadDate > dateTo) return false;
      return true;
    });
  }, [leads, ownerFilter, statusFilter, productFilter, sourceFilter, dateFrom, dateTo]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleAssignSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!assignModal) return;
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/admin/leads/assign', {
        method: 'POST',
        body: {
          leadIds: assignModal.leadIds,
          salesUserId: assignOwnerId || null,
          expectedVersion: assignModal.expectedVersion,
        },
      });
      setAssignModal(null);
      setSelectedIds([]);
      setNotice('Lead assignment updated.');
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setAssignModal(null);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Assignment failed');
      }
    }
  };

  const handleDeleteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!deleteTarget) return;
    setError(null);
    try {
      await apiFetch(`/api/admin/leads/${deleteTarget.id}`, {
        method: 'DELETE',
        body: { confirmBusinessName: confirmName },
      });
      setDeleteTarget(null);
      setConfirmName('');
      setNotice(`Permanently deleted "${deleteTarget.businessName}".`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <div className="stack">
      <div className="page-header">
        <h1>All Leads</h1>
        <div className="row">
          {selectedIds.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setAssignOwnerId('');
                setAssignModal({
                  leadIds: selectedIds,
                  label: `${selectedIds.length} selected leads`,
                });
              }}
            >
              Assign selected ({selectedIds.length})
            </button>
          )}
          <Link to="/leads/new" className="btn btn-primary">
            Add lead
          </Link>
        </div>
      </div>

      {notice && <div className="alert alert-success" role="status">{notice}</div>}
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <section className="card grid-filters" aria-label="Filters">
        <div className="field">
          <label htmlFor="al-owner">Owner</label>
          <select
            id="al-owner"
            className="select"
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
          >
            <option value="">All owners</option>
            <option value="__unassigned__">Unassigned</option>
            {salesUsers.map((u) => (
              <option key={u.uid} value={u.uid}>{u.fullName}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="al-status">Status</label>
          <select
            id="al-status"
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
          <label htmlFor="al-product">Product</label>
          <select
            id="al-product"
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
          <label htmlFor="al-source">Source</label>
          <select
            id="al-source"
            className="select"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as LeadSource | '')}
          >
            <option value="">All sources</option>
            {LEAD_SOURCES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="al-from">From date</label>
          <input
            id="al-from"
            className="input"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="al-to">To date</label>
          <input
            id="al-to"
            className="input"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
          />
        </div>
      </section>

      {loading ? (
        <p className="muted">Loading leads...</p>
      ) : filtered.length === 0 ? (
        <div className="card empty-state">
          <p>No leads found.</p>
        </div>
      ) : (
        <div className="stack-sm">
          {filtered.map((l) => (
            <article key={l.id} className="card stack-sm">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div className="check-row">
                  <label className="check-target">
                    <input
                      type="checkbox"
                      aria-label={`Select ${l.businessName}`}
                      checked={selectedIds.includes(l.id)}
                      onChange={() => toggleSelect(l.id)}
                    />
                  </label>
                  <div>
                    <Link to={`/leads/${l.id}`}>
                      <strong>{l.businessName}</strong>
                    </Link>
                    <div className="muted">
                      {l.contactName} · {l.mobile} · Owner: {l.ownerName ?? 'Unassigned'}
                    </div>
                  </div>
                </div>
                <div className="row">
                  <span className="badge badge-accent">{l.product}</span>
                  <span className="badge badge-info">{l.status}</span>
                  <span className="badge">{l.source}</span>
                </div>
              </div>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="muted">Lead date: {formatIstDate(l.leadDate)}</span>
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setAssignOwnerId(l.ownerId ?? '');
                      setAssignModal({
                        leadIds: [l.id],
                        expectedVersion: l.version,
                        label: l.businessName,
                      });
                    }}
                  >
                    Assign
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      setDeleteTarget(l);
                      setConfirmName('');
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            </article>
          ))}

          {leads.length >= limitCount && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setLimitCount((c) => c + 50)}
            >
              Load more leads
            </button>
          )}
        </div>
      )}

      <ModalDialog
        open={Boolean(assignModal)}
        onClose={() => setAssignModal(null)}
        title={`Assign ${assignModal?.label ?? ''}`}
      >
        <form className="stack-sm" onSubmit={handleAssignSubmit}>
          <div className="field">
            <label htmlFor="assign-sales">Salesperson (active Sales only)</label>
            <select
              id="assign-sales"
              className="select"
              value={assignOwnerId}
              onChange={(e) => setAssignOwnerId(e.target.value)}
            >
              <option value="">Unassigned</option>
              {salesUsers.map((s) => (
                <option key={s.uid} value={s.uid}>{s.fullName}</option>
              ))}
            </select>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={() => setAssignModal(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Save assignment
            </button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Permanently delete ${deleteTarget?.businessName ?? ''}?`}
      >
        <form className="stack-sm" onSubmit={handleDeleteSubmit}>
          <p>
            This permanently deletes the lead, its history, and all linked agenda items. Type{' '}
            <strong>{deleteTarget?.businessName}</strong> to confirm.
          </p>
          <div className="field">
            <label htmlFor="del-confirm">Business name</label>
            <input
              id="del-confirm"
              className="input"
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
            />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={() => setDeleteTarget(null)}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-danger"
              disabled={confirmName !== deleteTarget?.businessName}
            >
              Delete lead permanently
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
