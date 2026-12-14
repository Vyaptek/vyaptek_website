import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  LEAD_SOURCES,
  PRODUCT_INTERESTS,
  type Lead,
  type LeadSource,
  type ProductInterest,
  type StaffUser,
} from '@shared/types';
import { todayIst } from '@shared/ist';
import { validateLeadInput } from '@shared/validation';
import { apiFetch, ApiError, isOfflineError } from '../../lib/api';
import { listStaffUsers } from '../../lib/users';
import { useAuth } from '../../auth/AuthContext';
import { consumePendingDraft, savePendingDraft } from '../../auth/draftRecovery';
import ModalDialog from '../../components/ModalDialog';
import { useCachedLoad } from '../../lib/queryCache';

const FORM_ID = 'lead-form';

interface LeadFormState {
  businessName: string;
  contactName: string;
  mobile: string;
  email: string;
  city: string;
  address: string;
  product: ProductInterest | '';
  source: LeadSource;
  leadDate: string;
  notes: string;
  ownerId: string;
}

export default function LeadFormPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [form, setForm] = useState<LeadFormState>(() => ({
    businessName: '',
    contactName: '',
    mobile: '',
    email: '',
    city: '',
    address: '',
    product: '',
    source: 'Field visit',
    leadDate: todayIst(),
    notes: '',
    ownerId: '',
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [restoredNotice, setRestoredNotice] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [salesUsers, setSalesUsers] = useState<StaffUser[]>([]);
  const [duplicateWarning, setDuplicateWarning] = useState<{ ownerLabel: string } | null>(null);

  useEffect(() => {
    if (!user) return;
    const restored = consumePendingDraft<LeadFormState>(FORM_ID, user.uid);
    if (restored) {
      setForm(restored);
      setRestoredNotice(true);
    }
  }, [user]);

  const cachedLoad = useCachedLoad();
  useEffect(() => {
    if (user?.role !== 'admin') return;
    void cachedLoad('admin:users', listStaffUsers, (res) =>
      setSalesUsers(res.users.filter((u) => u.active && u.role === 'sales')),
    ).catch(() => {});
  }, [user?.role, cachedLoad]);

  const setField = <K extends keyof LeadFormState>(key: K, value: LeadFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const persistLead = async () => {
    setSubmitting(true);
    setGeneralError(null);
    try {
      const res = await apiFetch<{ lead: Lead }>('/api/leads', {
        method: 'POST',
        offlineMessage: 'No connection. Your lead has not been saved.',
        body: {
          ...form,
          ownerId: user?.role === 'admin' ? form.ownerId || null : undefined,
        },
      });
      navigate(`/leads/${res.lead.id}`, { replace: true });
    } catch (err) {
      if (isOfflineError(err)) {
        setGeneralError('No connection. Your lead has not been saved.');
      } else if (err instanceof ApiError && err.status === 401) {
        if (user) {
          savePendingDraft({
            path: location.pathname,
            formId: FORM_ID,
            uid: user.uid,
            data: form,
          });
        }
      } else {
        setGeneralError(err instanceof Error ? err.message : 'Could not save lead');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setGeneralError(null);
    const localErrors = validateLeadInput({
      businessName: form.businessName,
      contactName: form.contactName,
      mobile: form.mobile,
      email: form.email,
      city: form.city,
      address: form.address,
      product: form.product,
      source: form.source,
      leadDate: form.leadDate,
      notes: form.notes,
    });
    if (Object.keys(localErrors).length > 0) {
      setErrors(localErrors as Record<string, string>);
      return;
    }
    setErrors({});

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setGeneralError('No connection. Your lead has not been saved.');
      return;
    }

    setSubmitting(true);
    try {
      const dup = await apiFetch<{ exists: boolean; ownerLabel: string | null }>(
        '/api/leads/check-duplicate',
        {
          method: 'POST',
          offlineMessage: 'No connection. Your lead has not been saved.',
          body: { mobile: form.mobile.trim() },
        },
      );
      if (dup.exists) {
        setSubmitting(false);
        setDuplicateWarning({ ownerLabel: dup.ownerLabel ?? 'Unassigned' });
        return;
      }
      await persistLead();
    } catch (err) {
      setSubmitting(false);
      if (isOfflineError(err)) {
        setGeneralError('No connection. Your lead has not been saved.');
      } else if (err instanceof ApiError && err.status === 401) {
        if (user) {
          savePendingDraft({
            path: location.pathname,
            formId: FORM_ID,
            uid: user.uid,
            data: form,
          });
        }
      } else {
        setGeneralError(err instanceof Error ? err.message : 'Could not save lead');
      }
    }
  };

  return (
    <div className="stack" style={{ maxWidth: 680 }}>
      <div className="page-header">
        <h1>Add Lead</h1>
      </div>

      {restoredNotice && (
        <div className="alert alert-info" role="status">
          Your unsaved lead details were restored after signing back in.
        </div>
      )}

      {generalError && (
        <div className="alert alert-error" role="alert">
          {generalError}
        </div>
      )}

      <form className="card stack" onSubmit={handleSubmit} noValidate>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="lf-business">Business name *</label>
            <input
              id="lf-business"
              className="input"
              value={form.businessName}
              onChange={(e) => setField('businessName', e.target.value)}
            />
            {errors.businessName && <p className="field-error">{errors.businessName}</p>}
          </div>

          <div className="field">
            <label htmlFor="lf-contact">Contact name *</label>
            <input
              id="lf-contact"
              className="input"
              value={form.contactName}
              onChange={(e) => setField('contactName', e.target.value)}
            />
            {errors.contactName && <p className="field-error">{errors.contactName}</p>}
          </div>

          <div className="field">
            <label htmlFor="lf-mobile">Mobile number (10 digits) *</label>
            <input
              id="lf-mobile"
              className="input"
              inputMode="numeric"
              maxLength={10}
              value={form.mobile}
              onChange={(e) => setField('mobile', e.target.value)}
            />
            {errors.mobile && <p className="field-error">{errors.mobile}</p>}
          </div>

          <div className="field">
            <label htmlFor="lf-product">Product interest *</label>
            <select
              id="lf-product"
              className="select"
              value={form.product}
              onChange={(e) => setField('product', e.target.value as ProductInterest | '')}
            >
              <option value="">Choose product...</option>
              {PRODUCT_INTERESTS.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
            {errors.product && <p className="field-error">{errors.product}</p>}
          </div>

          <div className="field">
            <label htmlFor="lf-date">Lead date *</label>
            <input
              id="lf-date"
              className="input"
              type="date"
              value={form.leadDate}
              onChange={(e) => setField('leadDate', e.target.value)}
            />
            {errors.leadDate && <p className="field-error">{errors.leadDate}</p>}
          </div>

          <div className="field">
            <label htmlFor="lf-source">Source</label>
            <select
              id="lf-source"
              className="select"
              value={form.source}
              onChange={(e) => setField('source', e.target.value as LeadSource)}
            >
              {LEAD_SOURCES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="lf-email">Email (optional)</label>
            <input
              id="lf-email"
              className="input"
              type="email"
              value={form.email}
              onChange={(e) => setField('email', e.target.value)}
            />
            {errors.email && <p className="field-error">{errors.email}</p>}
          </div>

          <div className="field">
            <label htmlFor="lf-city">City (optional)</label>
            <input
              id="lf-city"
              className="input"
              value={form.city}
              onChange={(e) => setField('city', e.target.value)}
            />
          </div>
        </div>

        {user?.role === 'admin' && (
          <div className="field">
            <label htmlFor="lf-owner">Assign owner (optional)</label>
            <select
              id="lf-owner"
              className="select"
              value={form.ownerId}
              onChange={(e) => setField('ownerId', e.target.value)}
            >
              <option value="">Unassigned</option>
              {salesUsers.map((s) => (
                <option key={s.uid} value={s.uid}>{s.fullName}</option>
              ))}
            </select>
          </div>
        )}

        <div className="field">
          <label htmlFor="lf-address">Address (optional)</label>
          <input
            id="lf-address"
            className="input"
            value={form.address}
            onChange={(e) => setField('address', e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="lf-notes">Notes (optional)</label>
          <textarea
            id="lf-notes"
            className="textarea"
            value={form.notes}
            onChange={(e) => setField('notes', e.target.value)}
          />
        </div>

        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={() => navigate(-1)}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Saving...' : 'Save lead'}
          </button>
        </div>
      </form>

      <ModalDialog
        open={Boolean(duplicateWarning)}
        onClose={() => setDuplicateWarning(null)}
        title="Duplicate mobile number"
      >
        <div className="stack-sm">
          <p>
            A lead with this mobile number already exists (owner: {duplicateWarning?.ownerLabel}).
          </p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setDuplicateWarning(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setDuplicateWarning(null);
                void persistLead();
              }}
            >
              Save anyway
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
