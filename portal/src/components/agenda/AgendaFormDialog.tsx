import { useEffect, useState, type FormEvent } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import {
  SALES_AGENDA_TYPES,
  SUPPORT_AGENDA_TYPES,
  SUPPORT_PRODUCTS,
  type AgendaItem,
  type AgendaItemType,
  type Lead,
  type SupportProduct,
} from '@shared/types';
import { todayIst } from '@shared/ist';
import { validateAgendaInput } from '@shared/validation';
import { db } from '../../lib/firebase';
import { apiFetch, isOfflineError } from '../../lib/api';
import ModalDialog from '../ModalDialog';
import { useCachedLoad } from '../../lib/queryCache';

interface AgendaFormDialogProps {
  open: boolean;
  onClose: () => void;
  kind: 'sales' | 'support';
  ownerId: string;
  fixedLead?: Lead;
  defaultDate?: string;
  defaultType?: AgendaItemType;
  existingItem?: AgendaItem | null;
  onSaved: () => void;
}

export default function AgendaFormDialog({
  open,
  onClose,
  kind,
  ownerId,
  fixedLead,
  defaultDate,
  defaultType,
  existingItem,
  onSaved,
}: AgendaFormDialogProps) {
  const isEdit = Boolean(existingItem);
  const types = kind === 'sales' ? SALES_AGENDA_TYPES : SUPPORT_AGENDA_TYPES;

  const [type, setType] = useState<AgendaItemType>(types[0]);
  const [date, setDate] = useState(defaultDate || todayIst());
  const [startTime, setStartTime] = useState('10:00');
  const [durationMinutes, setDurationMinutes] = useState('');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [leadId, setLeadId] = useState(fixedLead?.id ?? '');
  const [customerName, setCustomerName] = useState('');
  const [product, setProduct] = useState<SupportProduct>('HMS');
  const [contactMobile, setContactMobile] = useState('');
  const [ownedLeads, setOwnedLeads] = useState<Lead[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setGeneralError(null);
    if (existingItem) {
      setType(existingItem.type);
      setDate(existingItem.date);
      setStartTime(existingItem.startTime);
      setDurationMinutes(
        existingItem.durationMinutes !== null ? String(existingItem.durationMinutes) : '',
      );
      setLocation(existingItem.location ?? '');
      setNotes(existingItem.notes ?? '');
      setLeadId(existingItem.leadId ?? '');
      setCustomerName(existingItem.customerName ?? '');
      setProduct(existingItem.product ?? 'HMS');
      setContactMobile(existingItem.contactMobile ?? '');
    } else {
      setType(defaultType && types.includes(defaultType as never) ? defaultType : types[0]);
      setDate(defaultDate || todayIst());
      setStartTime('10:00');
      setDurationMinutes('');
      setLocation('');
      setNotes('');
      setLeadId(fixedLead?.id ?? '');
      setCustomerName('');
      setProduct('HMS');
      setContactMobile('');
    }
  }, [open, existingItem, defaultDate, defaultType, fixedLead?.id, types]);

  const cachedLoad = useCachedLoad();
  useEffect(() => {
    if (!open || kind !== 'sales' || fixedLead || isEdit || !ownerId) return;
    void cachedLoad(
      `owned-leads:${ownerId}`,
      async () => {
        const snap = await getDocs(query(collection(db, 'leads'), where('ownerId', '==', ownerId)));
        const list = snap.docs.map((d) => ({ ...(d.data() as Lead), id: d.id }));
        list.sort((a, b) => a.businessName.localeCompare(b.businessName));
        return list;
      },
      setOwnedLeads,
    ).catch(() => {});
  }, [open, kind, fixedLead, isEdit, ownerId, cachedLoad]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setGeneralError(null);
    const dur = durationMinutes.trim() ? Number(durationMinutes.trim()) : null;
    const payload = {
      kind,
      type,
      date,
      startTime,
      durationMinutes: dur,
      location: location.trim(),
      notes: notes.trim(),
      leadId: fixedLead?.id ?? leadId,
      customerName: customerName.trim(),
      product,
      contactMobile: contactMobile.trim(),
      ownerId,
    };

    const localErrors = validateAgendaInput(payload);
    if (Object.keys(localErrors).length > 0) {
      setErrors(localErrors as Record<string, string>);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      if (isEdit && existingItem) {
        await apiFetch(`/api/agenda/${existingItem.id}`, {
          method: 'PATCH',
          offlineMessage: 'No connection. Your agenda item has not been saved.',
          body: payload,
        });
      } else {
        await apiFetch('/api/agenda', {
          method: 'POST',
          offlineMessage: 'No connection. Your agenda item has not been saved.',
          body: payload,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      if (isOfflineError(err)) {
        setGeneralError('No connection. Your agenda item has not been saved.');
      } else {
        setGeneralError(err instanceof Error ? err.message : 'Could not save agenda item');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit / Reschedule agenda item' : 'New agenda item'}
    >
      <form className="stack-sm" onSubmit={handleSubmit} noValidate>
        {generalError && <div className="alert alert-error" role="alert">{generalError}</div>}

        {kind === 'sales' && !isEdit && !fixedLead && (
          <div className="field">
            <label htmlFor="ag-lead">Lead *</label>
            <select
              id="ag-lead"
              className="select"
              value={leadId}
              onChange={(e) => setLeadId(e.target.value)}
            >
              <option value="">Select a lead...</option>
              {ownedLeads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.businessName} ({l.contactName})
                </option>
              ))}
            </select>
            {errors.leadId && <p className="field-error">{errors.leadId}</p>}
          </div>
        )}

        {kind === 'support' && (
          <>
            <div className="field">
              <label htmlFor="ag-customer">Customer name *</label>
              <input
                id="ag-customer"
                className="input"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
              {errors.customerName && <p className="field-error">{errors.customerName}</p>}
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="ag-product">Product *</label>
                <select
                  id="ag-product"
                  className="select"
                  value={product}
                  onChange={(e) => setProduct(e.target.value as SupportProduct)}
                >
                  {SUPPORT_PRODUCTS.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="ag-mobile">Contact mobile (optional)</label>
                <input
                  id="ag-mobile"
                  className="input"
                  inputMode="numeric"
                  maxLength={10}
                  value={contactMobile}
                  onChange={(e) => setContactMobile(e.target.value)}
                />
                {errors.contactMobile && <p className="field-error">{errors.contactMobile}</p>}
              </div>
            </div>
          </>
        )}

        <div className="grid-2">
          <div className="field">
            <label htmlFor="ag-type">Type *</label>
            <select
              id="ag-type"
              className="select"
              value={type}
              onChange={(e) => setType(e.target.value as AgendaItemType)}
            >
              {types.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="ag-date">Date (IST) *</label>
            <input
              id="ag-date"
              className="input"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            {errors.date && <p className="field-error">{errors.date}</p>}
          </div>
          <div className="field">
            <label htmlFor="ag-time">Start time (IST) *</label>
            <input
              id="ag-time"
              className="input"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
            {errors.startTime && <p className="field-error">{errors.startTime}</p>}
          </div>
          <div className="field">
            <label htmlFor="ag-dur">Duration in mins (optional)</label>
            <input
              id="ag-dur"
              className="input"
              type="number"
              min={1}
              max={720}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(e.target.value)}
            />
            {errors.durationMinutes && <p className="field-error">{errors.durationMinutes}</p>}
          </div>
        </div>

        <div className="field">
          <label htmlFor="ag-location">Location (optional)</label>
          <input
            id="ag-location"
            className="input"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="ag-notes">Notes (optional)</label>
          <textarea
            id="ag-notes"
            className="textarea"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Saving...' : isEdit ? 'Save changes' : 'Schedule'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
