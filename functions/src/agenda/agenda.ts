import type { Response } from 'express';
import { Timestamp } from 'firebase-admin/firestore';
import type {
  AgendaItem,
  AgendaItemType,
  Lead,
  StaffUser,
  SupportProduct,
} from '../../../shared/types';
import { formatIstDate, formatIstTime, istToUtcDate } from '../../../shared/ist';
import { validateAgendaInput } from '../../../shared/validation';
import { adminDb } from '../lib/firebaseAdmin';
import type { AuthenticatedRequest } from '../middleware/auth';

export interface AgendaDeps {
  db?: FirebaseFirestore.Firestore;
  now?: () => number;
}

export function createAgendaHandlers(deps: AgendaDeps = {}) {
  const db = deps.db ?? adminDb;
  const now = deps.now ?? (() => Date.now());

  const createItem = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    let ownerId = actor.uid;
    let ownerName = actor.fullName;
    let kind: 'sales' | 'support' = actor.role === 'support' ? 'support' : 'sales';

    if (actor.role === 'admin') {
      const requestedOwnerId = String(req.body?.ownerId ?? '').trim();
      if (!requestedOwnerId) {
        res.status(400).json({ error: 'Choose a staff member' });
        return;
      }
      const ownerSnap = await db.collection('users').doc(requestedOwnerId).get();
      if (!ownerSnap.exists) {
        res.status(404).json({ error: 'Staff member not found' });
        return;
      }
      const ownerData = ownerSnap.data() as StaffUser;
      if (!ownerData.active || (ownerData.role !== 'sales' && ownerData.role !== 'support')) {
        res.status(400).json({ error: 'Agenda items belong to active Sales or Support users' });
        return;
      }
      ownerId = ownerSnap.id;
      ownerName = ownerData.fullName;
      kind = ownerData.role;
    }

    const durationRaw = req.body?.durationMinutes;
    const durationMinutes =
      durationRaw === undefined || durationRaw === null || durationRaw === ''
        ? null
        : Number(durationRaw);

    const input = {
      kind,
      type: String(req.body?.type ?? '').trim() as AgendaItemType,
      date: String(req.body?.date ?? '').trim(),
      startTime: String(req.body?.startTime ?? '').trim(),
      durationMinutes,
      location: String(req.body?.location ?? '').trim(),
      notes: String(req.body?.notes ?? '').trim(),
      leadId: String(req.body?.leadId ?? '').trim(),
      customerName: String(req.body?.customerName ?? '').trim(),
      product: String(req.body?.product ?? '').trim() as SupportProduct,
      contactMobile: String(req.body?.contactMobile ?? '').trim(),
    };

    const errors = validateAgendaInput(input);
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ error: 'Check the highlighted fields', errors });
      return;
    }

    let leadData: Lead | null = null;
    if (kind === 'sales') {
      const leadSnap = await db.collection('leads').doc(input.leadId).get();
      if (!leadSnap.exists) {
        res.status(404).json({ error: 'Selected lead not found' });
        return;
      }
      leadData = { ...(leadSnap.data() as Lead), id: leadSnap.id };
      if (leadData.ownerId !== ownerId) {
        res.status(403).json({ error: 'You can only link leads owned by that salesperson' });
        return;
      }
    }

    const nowMs = now();
    const startAtUtcMs = istToUtcDate(input.date, input.startTime).getTime();
    const itemRef = db.collection('agendaItems').doc();
    const createdByAdmin = actor.role === 'admin';

    const item: AgendaItem = {
      id: itemRef.id,
      kind,
      ownerId,
      ownerName,
      date: input.date,
      startTime: input.startTime,
      startAtUtcMs,
      durationMinutes: input.durationMinutes,
      type: input.type,
      location: input.location,
      notes: input.notes,
      state: 'Pending',
      outcome: null,
      completedAtMs: null,
      ...(kind === 'sales' && leadData
        ? {
            leadId: leadData.id,
            leadBusinessName: leadData.businessName,
            leadContactMobile: leadData.mobile,
            leadStatus: leadData.status,
          }
        : {
            customerName: input.customerName,
            product: input.product,
            contactMobile: input.contactMobile,
          }),
      createdBy: actor.uid,
      createdByName: actor.fullName,
      createdByAdmin,
      updatedBy: actor.uid,
      updatedByName: actor.fullName,
      updatedByAdmin: false,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };

    await itemRef.set({
      ...item,
      startAtUtc: Timestamp.fromMillis(startAtUtcMs),
      createdAt: Timestamp.fromMillis(nowMs),
      updatedAt: Timestamp.fromMillis(nowMs),
    });

    res.status(201).json({ item });
  };

  const updateItem = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    const itemId = String(req.params.id);
    const itemRef = db.collection('agendaItems').doc(itemId);
    const snap = await itemRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Agenda item not found' });
      return;
    }

    const existing = snap.data() as AgendaItem;
    if (actor.role !== 'admin' && existing.ownerId !== actor.uid) {
      res.status(403).json({ error: 'Access refused' });
      return;
    }

    const durationRaw = req.body?.durationMinutes;
    const durationMinutes =
      durationRaw === undefined
        ? existing.durationMinutes
        : durationRaw === null || durationRaw === ''
          ? null
          : Number(durationRaw);

    const nextDate =
      req.body?.date !== undefined ? String(req.body.date).trim() : existing.date;
    const nextTime =
      req.body?.startTime !== undefined ? String(req.body.startTime).trim() : existing.startTime;

    const input = {
      kind: existing.kind,
      type: (req.body?.type ?? existing.type) as AgendaItemType,
      date: nextDate,
      startTime: nextTime,
      durationMinutes,
      location:
        req.body?.location !== undefined ? String(req.body.location).trim() : existing.location,
      notes: req.body?.notes !== undefined ? String(req.body.notes).trim() : existing.notes,
      leadId: existing.leadId,
      customerName:
        req.body?.customerName !== undefined
          ? String(req.body.customerName).trim()
          : existing.customerName,
      product: (req.body?.product ?? existing.product) as SupportProduct,
      contactMobile:
        req.body?.contactMobile !== undefined
          ? String(req.body.contactMobile).trim()
          : existing.contactMobile,
    };

    const errors = validateAgendaInput(input);
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ error: 'Check the highlighted fields', errors });
      return;
    }

    const nowMs = now();
    const startAtUtcMs = istToUtcDate(nextDate, nextTime).getTime();
    const rescheduled = nextDate !== existing.date || nextTime !== existing.startTime;
    const updatedByAdmin = actor.role === 'admin';

    const updates: Partial<AgendaItem> = {
      type: input.type,
      date: nextDate,
      startTime: nextTime,
      startAtUtcMs,
      durationMinutes,
      location: input.location,
      notes: input.notes,
      ...(existing.kind === 'support'
        ? {
            customerName: input.customerName,
            product: input.product,
            contactMobile: input.contactMobile,
          }
        : {}),
      updatedBy: actor.uid,
      updatedByName: actor.fullName,
      updatedByAdmin,
      updatedAtMs: nowMs,
    };

    const batch = db.batch();
    batch.update(itemRef, {
      ...updates,
      startAtUtc: Timestamp.fromMillis(startAtUtcMs),
      updatedAt: Timestamp.fromMillis(nowMs),
    });

    if (existing.kind === 'sales' && existing.leadId && rescheduled) {
      batch.set(
        db.collection('leads').doc(existing.leadId).collection('history').doc(),
        {
          type: 'agenda_rescheduled',
          message: `${existing.type} rescheduled to ${formatIstDate(nextDate)} ${formatIstTime(nextTime)} by ${actor.fullName}`,
          actorId: actor.uid,
          actorName: actor.fullName,
          createdAtMs: nowMs,
          createdAt: Timestamp.fromMillis(nowMs),
        },
      );
    }
    await batch.commit();

    res.json({ item: { ...existing, ...updates, id: itemId } });
  };

  const markDone = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    const itemId = String(req.params.id);
    const outcome = String(req.body?.outcome ?? '').trim();
    if (!outcome) {
      res.status(400).json({ error: 'Enter an outcome note' });
      return;
    }

    const itemRef = db.collection('agendaItems').doc(itemId);
    const snap = await itemRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Agenda item not found' });
      return;
    }

    const existing = snap.data() as AgendaItem;
    if (actor.role !== 'admin' && existing.ownerId !== actor.uid) {
      res.status(403).json({ error: 'Access refused' });
      return;
    }

    const nowMs = now();

    // Optional follow-up (AC-5.8): a sales visit that ends with "come back later"
    // schedules the next item on the same lead instead of creating a new lead.
    const followUpRaw = req.body?.followUp;
    let followUpItem: AgendaItem | null = null;
    let followUpRef: FirebaseFirestore.DocumentReference | null = null;
    if (followUpRaw !== undefined && followUpRaw !== null) {
      if (existing.kind !== 'sales' || !existing.leadId) {
        res.status(400).json({ error: 'Follow-ups can only be scheduled for items linked to a lead' });
        return;
      }
      if (existing.state !== 'Pending') {
        res.status(409).json({ error: 'This item is no longer pending' });
        return;
      }
      const fuDurationRaw = followUpRaw.durationMinutes;
      const fuInput = {
        kind: 'sales' as const,
        type: String(followUpRaw.type ?? 'Follow-up').trim() as AgendaItemType,
        date: String(followUpRaw.date ?? '').trim(),
        startTime: String(followUpRaw.startTime ?? '').trim(),
        durationMinutes:
          fuDurationRaw === undefined || fuDurationRaw === null || fuDurationRaw === ''
            ? null
            : Number(fuDurationRaw),
        location: String(followUpRaw.location ?? existing.location ?? '').trim(),
        notes: String(followUpRaw.notes ?? '').trim(),
        leadId: existing.leadId,
      };
      const fuErrors = validateAgendaInput(fuInput);
      if (Object.keys(fuErrors).length > 0) {
        res.status(400).json({ error: 'Check the follow-up fields', errors: fuErrors });
        return;
      }
      const fuStartAtUtcMs = istToUtcDate(fuInput.date, fuInput.startTime).getTime();
      if (fuStartAtUtcMs <= nowMs) {
        res.status(400).json({
          error: 'Follow-up must be in the future',
          errors: { date: 'Choose a future date and time' },
        });
        return;
      }
      const leadSnap = await db.collection('leads').doc(existing.leadId).get();
      if (!leadSnap.exists) {
        res.status(404).json({ error: 'Linked lead not found' });
        return;
      }
      const leadData = { ...(leadSnap.data() as Lead), id: leadSnap.id };
      if (leadData.ownerId !== existing.ownerId) {
        res.status(403).json({ error: 'This lead is no longer owned by this salesperson' });
        return;
      }

      followUpRef = db.collection('agendaItems').doc();
      followUpItem = {
        id: followUpRef.id,
        kind: 'sales',
        ownerId: existing.ownerId,
        ownerName: existing.ownerName,
        date: fuInput.date,
        startTime: fuInput.startTime,
        startAtUtcMs: fuStartAtUtcMs,
        durationMinutes: fuInput.durationMinutes,
        type: fuInput.type,
        location: fuInput.location,
        notes: fuInput.notes,
        state: 'Pending',
        outcome: null,
        completedAtMs: null,
        leadId: leadData.id,
        leadBusinessName: leadData.businessName,
        leadContactMobile: leadData.mobile,
        leadStatus: leadData.status,
        createdBy: actor.uid,
        createdByName: actor.fullName,
        createdByAdmin: actor.role === 'admin',
        updatedBy: actor.uid,
        updatedByName: actor.fullName,
        updatedByAdmin: false,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      };
    }

    const batch = db.batch();
    batch.update(itemRef, {
      state: 'Done',
      outcome,
      completedAtMs: nowMs,
      updatedBy: actor.uid,
      updatedByName: actor.fullName,
      updatedByAdmin: actor.role === 'admin',
      updatedAtMs: nowMs,
      updatedAt: Timestamp.fromMillis(nowMs),
    });

    if (followUpRef && followUpItem) {
      batch.set(followUpRef, {
        ...followUpItem,
        startAtUtc: Timestamp.fromMillis(followUpItem.startAtUtcMs),
        createdAt: Timestamp.fromMillis(nowMs),
        updatedAt: Timestamp.fromMillis(nowMs),
      });
    }

    if (existing.kind === 'sales' && existing.leadId) {
      const followUpNote = followUpItem
        ? ` — ${followUpItem.type} scheduled for ${formatIstDate(followUpItem.date)} ${formatIstTime(followUpItem.startTime)}`
        : '';
      batch.set(db.collection('leads').doc(existing.leadId).collection('history').doc(), {
        type: 'agenda_outcome',
        message: `${existing.type} marked Done (${formatIstDate(existing.date)}): ${outcome}${followUpNote}`,
        actorId: actor.uid,
        actorName: actor.fullName,
        createdAtMs: nowMs,
        createdAt: Timestamp.fromMillis(nowMs),
      });
    }
    await batch.commit();

    res.json({
      item: {
        ...existing,
        id: itemId,
        state: 'Done',
        outcome,
        completedAtMs: nowMs,
        updatedAtMs: nowMs,
      },
      followUpItem,
    });
  };

  const cancelItem = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    const itemId = String(req.params.id);
    const itemRef = db.collection('agendaItems').doc(itemId);
    const snap = await itemRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Agenda item not found' });
      return;
    }

    const existing = snap.data() as AgendaItem;
    if (actor.role !== 'admin' && existing.ownerId !== actor.uid) {
      res.status(403).json({ error: 'Access refused' });
      return;
    }

    const nowMs = now();
    const batch = db.batch();
    batch.update(itemRef, {
      state: 'Cancelled',
      updatedBy: actor.uid,
      updatedByName: actor.fullName,
      updatedByAdmin: actor.role === 'admin',
      updatedAtMs: nowMs,
      updatedAt: Timestamp.fromMillis(nowMs),
    });

    if (existing.kind === 'sales' && existing.leadId) {
      batch.set(db.collection('leads').doc(existing.leadId).collection('history').doc(), {
        type: 'agenda_cancelled',
        message: `${existing.type} (${formatIstDate(existing.date)} ${formatIstTime(existing.startTime)}) cancelled by ${actor.fullName}`,
        actorId: actor.uid,
        actorName: actor.fullName,
        createdAtMs: nowMs,
        createdAt: Timestamp.fromMillis(nowMs),
      });
    }
    await batch.commit();

    res.json({
      item: {
        ...existing,
        id: itemId,
        state: 'Cancelled',
        updatedAtMs: nowMs,
      },
    });
  };

  return {
    createItem,
    updateItem,
    markDone,
    cancelItem,
  };
}
