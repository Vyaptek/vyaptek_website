import type { Response } from 'express';
import { Timestamp } from 'firebase-admin/firestore';
import {
  LEAD_STATUSES,
  type Lead,
  type LeadSource,
  type LeadStatus,
  type LostReason,
  type ProductInterest,
  type StaffUser,
} from '../../../shared/types';
import { todayIst } from '../../../shared/ist';
import {
  isValidMobile,
  validateLeadInput,
  validateLeadStatusChange,
} from '../../../shared/validation';
import { adminDb } from '../lib/firebaseAdmin';
import type { AuthenticatedRequest } from '../middleware/auth';

export interface LeadsDeps {
  db?: FirebaseFirestore.Firestore;
  now?: () => number;
}

export function createLeadsHandlers(deps: LeadsDeps = {}) {
  const db = deps.db ?? adminDb;
  const now = deps.now ?? (() => Date.now());

  const checkDuplicateMobile = async (req: AuthenticatedRequest, res: Response) => {
    const mobile = String(req.body?.mobile ?? '').trim();
    if (!isValidMobile(mobile)) {
      res.status(400).json({ error: 'Enter a 10-digit mobile number' });
      return;
    }

    const snap = await db.collection('leads').where('mobile', '==', mobile).limit(1).get();
    if (snap.empty) {
      res.json({ exists: false, ownerLabel: null });
      return;
    }
    const data = snap.docs[0].data() as Lead;
    res.json({
      exists: true,
      ownerLabel: data.ownerName ? data.ownerName : 'Unassigned',
    });
  };

  const createLead = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    const nowMs = now();
    const nowDate = new Date(nowMs);

    const input = {
      businessName: String(req.body?.businessName ?? '').trim(),
      contactName: String(req.body?.contactName ?? '').trim(),
      mobile: String(req.body?.mobile ?? '').trim(),
      email: String(req.body?.email ?? '').trim(),
      city: String(req.body?.city ?? '').trim(),
      address: String(req.body?.address ?? '').trim(),
      product: String(req.body?.product ?? '') as ProductInterest,
      source: (String(req.body?.source ?? '').trim() || 'Field visit') as LeadSource,
      leadDate: String(req.body?.leadDate ?? '').trim() || todayIst(nowDate),
      notes: String(req.body?.notes ?? '').trim(),
    };

    const errors = validateLeadInput(input, nowDate);
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ error: 'Check the highlighted fields', errors });
      return;
    }

    let ownerId: string | null = actor.uid;
    let ownerName: string | null = actor.fullName;

    if (actor.role === 'admin') {
      const requestedOwner = req.body?.ownerId ? String(req.body.ownerId) : null;
      if (!requestedOwner) {
        ownerId = null;
        ownerName = null;
      } else {
        const ownerSnap = await db.collection('users').doc(requestedOwner).get();
        if (!ownerSnap.exists) {
          res.status(400).json({ error: 'Selected owner does not exist' });
          return;
        }
        const ownerData = ownerSnap.data() as StaffUser;
        if (!ownerData.active || ownerData.role !== 'sales') {
          res.status(400).json({ error: 'Leads can only be assigned to active Sales users' });
          return;
        }
        ownerId = ownerSnap.id;
        ownerName = ownerData.fullName;
      }
    }

    const leadRef = db.collection('leads').doc();
    const lead: Lead = {
      id: leadRef.id,
      businessName: input.businessName,
      contactName: input.contactName,
      mobile: input.mobile,
      email: input.email,
      city: input.city,
      address: input.address,
      product: input.product,
      source: input.source,
      leadDate: input.leadDate,
      status: 'New',
      lostReason: null,
      lostReasonText: null,
      ownerId,
      ownerName,
      releaseRequested: false,
      releaseRequestReason: null,
      releaseRequestedAtMs: null,
      releaseDecision: null,
      notes: input.notes,
      version: 1,
      lastModifiedBy: actor.uid,
      lastModifiedByName: actor.fullName,
      createdBy: actor.uid,
      createdByName: actor.fullName,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };

    const batch = db.batch();
    batch.set(leadRef, {
      ...lead,
      createdAt: Timestamp.fromMillis(nowMs),
      updatedAt: Timestamp.fromMillis(nowMs),
    });
    batch.set(leadRef.collection('history').doc(), {
      type: 'created',
      message: `Lead created by ${actor.fullName}${ownerName ? ` (owner: ${ownerName})` : ' (Unassigned)'}`,
      actorId: actor.uid,
      actorName: actor.fullName,
      createdAtMs: nowMs,
      createdAt: Timestamp.fromMillis(nowMs),
    });
    await batch.commit();

    res.status(201).json({ lead });
  };

  const updateLead = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    const leadId = String(req.params.id);
    const nowMs = now();
    const nowDate = new Date(nowMs);

    const leadRef = db.collection('leads').doc(leadId);
    const [snap, agendaSnap] = await Promise.all([
      leadRef.get(),
      db.collection('agendaItems').where('leadId', '==', leadId).get(),
    ]);
    if (!snap.exists) {
      res.status(404).json({ error: 'Lead not found' });
      return;
    }

    const existing = snap.data() as Lead;
    if (actor.role === 'sales' && existing.ownerId !== actor.uid) {
      res.status(403).json({ error: 'Access refused' });
      return;
    }

    const expectedVersion = req.body?.expectedVersion;
    if (typeof expectedVersion === 'number' && existing.version !== expectedVersion) {
      res.status(409).json({
        code: 'VERSION_CONFLICT',
        error: `This lead was just changed by ${existing.lastModifiedByName}. Reload to see the latest`,
      });
      return;
    }

    const nextStatus = (req.body?.status ?? existing.status) as LeadStatus;
    if (!LEAD_STATUSES.includes(nextStatus)) {
      res.status(400).json({ error: 'Choose a valid status' });
      return;
    }

    const lostReason =
      nextStatus === 'Lost'
        ? ((req.body?.lostReason ?? existing.lostReason) as LostReason | null)
        : null;
    const lostReasonText =
      nextStatus === 'Lost' && lostReason === 'Other'
        ? String(req.body?.lostReasonText ?? existing.lostReasonText ?? '').trim()
        : null;

    const statusErr = validateLeadStatusChange(nextStatus, lostReason, lostReasonText);
    if (statusErr) {
      res.status(400).json({ error: statusErr });
      return;
    }

    const mergedInput = {
      businessName:
        req.body?.businessName !== undefined
          ? String(req.body.businessName).trim()
          : existing.businessName,
      contactName:
        req.body?.contactName !== undefined
          ? String(req.body.contactName).trim()
          : existing.contactName,
      mobile: req.body?.mobile !== undefined ? String(req.body.mobile).trim() : existing.mobile,
      email: req.body?.email !== undefined ? String(req.body.email).trim() : existing.email,
      city: req.body?.city !== undefined ? String(req.body.city).trim() : existing.city,
      address: req.body?.address !== undefined ? String(req.body.address).trim() : existing.address,
      product: (req.body?.product ?? existing.product) as ProductInterest,
      source: (req.body?.source ?? existing.source) as LeadSource,
      leadDate: req.body?.leadDate !== undefined ? String(req.body.leadDate).trim() : existing.leadDate,
      notes: req.body?.notes !== undefined ? String(req.body.notes).trim() : existing.notes,
    };

    const errors = validateLeadInput(mergedInput, nowDate);
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ error: 'Check the highlighted fields', errors });
      return;
    }

    const nextVersion = existing.version + 1;
    const updatedFields: Partial<Lead> = {
      ...mergedInput,
      status: nextStatus,
      lostReason,
      lostReasonText,
      version: nextVersion,
      lastModifiedBy: actor.uid,
      lastModifiedByName: actor.fullName,
      updatedAtMs: nowMs,
    };

    await db.runTransaction(async (tx) => {
      const fresh = (await tx.get(leadRef)) as FirebaseFirestore.DocumentSnapshot;
      if (!fresh.exists) throw new Error('NOT_FOUND');
      const freshData = fresh.data() as Lead;
      if (typeof expectedVersion === 'number' && freshData.version !== expectedVersion) {
        const conflict = new Error(
          `This lead was just changed by ${freshData.lastModifiedByName}. Reload to see the latest`,
        );
        (conflict as Error & { status?: number }).status = 409;
        throw conflict;
      }

      tx.update(leadRef, {
        ...updatedFields,
        updatedAt: Timestamp.fromMillis(nowMs),
      });

      if (existing.status !== nextStatus) {
        const reasonSuffix =
          nextStatus === 'Lost' && lostReason
            ? ` (${lostReason}${lostReason === 'Other' && lostReasonText ? `: ${lostReasonText}` : ''})`
            : '';
        tx.set(leadRef.collection('history').doc(), {
          type: 'status_change',
          message: `Status changed from ${existing.status} to ${nextStatus}${reasonSuffix} by ${actor.fullName}`,
          actorId: actor.uid,
          actorName: actor.fullName,
          createdAtMs: nowMs,
          createdAt: Timestamp.fromMillis(nowMs),
          meta: { fromStatus: existing.status, toStatus: nextStatus },
        });
      } else {
        tx.set(leadRef.collection('history').doc(), {
          type: 'edited',
          message: `Lead details updated by ${actor.fullName}`,
          actorId: actor.uid,
          actorName: actor.fullName,
          createdAtMs: nowMs,
          createdAt: Timestamp.fromMillis(nowMs),
        });
      }

      // Keep linked agenda items in sync for status badges (Error Scenario: lead marked Won/Lost) and details
      if (
        existing.status !== nextStatus ||
        existing.businessName !== mergedInput.businessName ||
        existing.mobile !== mergedInput.mobile
      ) {
        for (const ag of agendaSnap.docs) {
          tx.update(ag.ref, {
            leadStatus: nextStatus,
            leadBusinessName: mergedInput.businessName,
            leadContactMobile: mergedInput.mobile,
          });
        }
      }
    });

    res.json({ lead: { ...existing, ...updatedFields, id: leadId } });
  };

  const addLeadNote = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    const leadId = String(req.params.id);
    const text = String(req.body?.note ?? '').trim();
    if (!text) {
      res.status(400).json({ error: 'Enter a note' });
      return;
    }

    const leadRef = db.collection('leads').doc(leadId);
    const snap = await leadRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Lead not found' });
      return;
    }
    const existing = snap.data() as Lead;
    if (actor.role === 'sales' && existing.ownerId !== actor.uid) {
      res.status(403).json({ error: 'Access refused' });
      return;
    }

    const nowMs = now();
    const noteRef = leadRef.collection('history').doc();
    const entry = {
      id: noteRef.id,
      type: 'note',
      message: text,
      actorId: actor.uid,
      actorName: actor.fullName,
      createdAtMs: nowMs,
      createdAt: Timestamp.fromMillis(nowMs),
    };
    const batch = db.batch();
    batch.set(noteRef, entry);
    batch.update(leadRef, { updatedAtMs: nowMs, updatedAt: Timestamp.fromMillis(nowMs) });
    await batch.commit();

    res.status(201).json({ entry });
  };

  const requestRelease = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    if (actor.role !== 'sales') {
      res.status(403).json({ error: 'Only salespeople request lead release' });
      return;
    }
    const leadId = String(req.params.id);
    const reason = String(req.body?.reason ?? '').trim();
    if (!reason) {
      res.status(400).json({ error: 'Enter a reason for releasing this lead' });
      return;
    }

    const leadRef = db.collection('leads').doc(leadId);
    const snap = await leadRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Lead not found' });
      return;
    }
    const existing = snap.data() as Lead;
    if (existing.ownerId !== actor.uid) {
      res.status(403).json({ error: 'Access refused' });
      return;
    }

    const nowMs = now();
    const batch = db.batch();
    batch.update(leadRef, {
      releaseRequested: true,
      releaseRequestReason: reason,
      releaseRequestedAtMs: nowMs,
      releaseDecision: null,
      updatedAtMs: nowMs,
      updatedAt: Timestamp.fromMillis(nowMs),
    });
    batch.set(leadRef.collection('history').doc(), {
      type: 'release_requested',
      message: `Release requested by ${actor.fullName}: ${reason}`,
      actorId: actor.uid,
      actorName: actor.fullName,
      createdAtMs: nowMs,
      createdAt: Timestamp.fromMillis(nowMs),
    });
    await batch.commit();

    res.json({
      lead: {
        ...existing,
        id: leadId,
        releaseRequested: true,
        releaseRequestReason: reason,
        releaseRequestedAtMs: nowMs,
        releaseDecision: null,
        updatedAtMs: nowMs,
      },
    });
  };

  return {
    checkDuplicateMobile,
    createLead,
    updateLead,
    addLeadNote,
    requestRelease,
  };
}
