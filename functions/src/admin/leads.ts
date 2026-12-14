import type { Response } from 'express';
import { Timestamp } from 'firebase-admin/firestore';
import type { AgendaItem, Lead, StaffUser } from '../../../shared/types';
import { adminDb } from '../lib/firebaseAdmin';
import { auditLogEntry } from '../audit/logger';
import type { AuthenticatedRequest } from '../middleware/auth';

export interface AdminLeadsDeps {
  db?: FirebaseFirestore.Firestore;
  now?: () => number;
}

class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
  }
}

export function createAdminLeadsHandlers(deps: AdminLeadsDeps = {}) {
  const db = deps.db ?? adminDb;
  const now = deps.now ?? (() => Date.now());

  const assignSingleLead = async (
    leadId: string,
    targetUser: StaffUser | null,
    actor: StaffUser,
    nowMs: number,
    expectedVersion?: number,
  ) => {
    const leadRef = db.collection('leads').doc(leadId);
    const agendaSnap = await db.collection('agendaItems').where('leadId', '==', leadId).get();

    await db.runTransaction(async (tx) => {
      const snap = (await tx.get(leadRef)) as FirebaseFirestore.DocumentSnapshot;
      if (!snap.exists) throw new HttpError(404, 'Lead not found');

      const existing = snap.data() as Lead;
      if (typeof expectedVersion === 'number' && existing.version !== expectedVersion) {
        throw new HttpError(
          409,
          `This lead was just changed by ${existing.lastModifiedByName}. Reload to see the latest`,
          'VERSION_CONFLICT',
        );
      }

      const previousOwnerId = existing.ownerId;
      const newOwnerId = targetUser ? targetUser.uid : null;
      const newOwnerName = targetUser ? targetUser.fullName : null;

      tx.update(leadRef, {
        ownerId: newOwnerId,
        ownerName: newOwnerName,
        releaseRequested: false,
        releaseRequestReason: null,
        releaseRequestedAtMs: null,
        releaseDecision: null,
        version: existing.version + 1,
        lastModifiedBy: actor.uid,
        lastModifiedByName: actor.fullName,
        updatedAtMs: nowMs,
        updatedAt: Timestamp.fromMillis(nowMs),
      });

      const msg = newOwnerName
        ? `Assigned to ${newOwnerName} by ${actor.fullName}`
        : `Unassigned by ${actor.fullName}`;

      tx.set(leadRef.collection('history').doc(), {
        type: 'assigned',
        message: msg,
        actorId: actor.uid,
        actorName: actor.fullName,
        createdAtMs: nowMs,
        createdAt: Timestamp.fromMillis(nowMs),
      });

      // Move future Pending agenda items when assigning to a Sales user (AC-7.3, FR-5).
      // Leave Done, Cancelled, and past items with the original owner.
      if (newOwnerId && newOwnerName) {
        for (const agDoc of agendaSnap.docs) {
          const ag = agDoc.data() as AgendaItem;
          if (ag.state === 'Pending' && ag.startAtUtcMs > nowMs) {
            tx.update(agDoc.ref, {
              ownerId: newOwnerId,
              ownerName: newOwnerName,
              updatedAtMs: nowMs,
              updatedAt: Timestamp.fromMillis(nowMs),
            });
          }
        }
      }

      const action = !newOwnerId
        ? 'lead.unassigned'
        : previousOwnerId
          ? 'lead.reassigned'
          : 'lead.assigned';
      const audit = auditLogEntry(
        {
          action,
          actorId: actor.uid,
          actorName: actor.fullName,
          targetUserId: newOwnerId ?? undefined,
          targetName: newOwnerName ?? 'Unassigned',
          details: `${action === 'lead.unassigned' ? 'Unassigned' : `Assigned "${existing.businessName}" to ${newOwnerName}`}`,
          nowMs,
        },
        db,
      );
      tx.set(audit.ref, audit.data);
    });
  };

  const assignLeads = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    const leadIdsRaw = req.body?.leadIds;
    const leadIds = Array.isArray(leadIdsRaw)
      ? leadIdsRaw.map(String).filter(Boolean)
      : [];

    if (leadIds.length === 0) {
      res.status(400).json({ error: 'Select at least one lead' });
      return;
    }

    const salesUserId = req.body?.salesUserId ? String(req.body.salesUserId).trim() : null;
    let targetUser: StaffUser | null = null;

    if (salesUserId) {
      const userSnap = await db.collection('users').doc(salesUserId).get();
      if (!userSnap.exists) {
        res.status(404).json({ error: 'Selected salesperson not found' });
        return;
      }
      const data = userSnap.data() as StaffUser;
      if (!data.active || data.role !== 'sales') {
        res.status(400).json({ error: 'Leads can only be assigned to active Sales users' });
        return;
      }
      targetUser = { ...data, uid: userSnap.id };
    }

    const expectedVersion =
      leadIds.length === 1 && typeof req.body?.expectedVersion === 'number'
        ? req.body.expectedVersion
        : undefined;
    const nowMs = now();

    try {
      // Each lead is its own transaction; run them concurrently instead of one by one.
      await Promise.all(
        leadIds.map((leadId) => assignSingleLead(leadId, targetUser, actor, nowMs, expectedVersion)),
      );
      res.json({ ok: true, count: leadIds.length });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      throw err;
    }
  };

  const decideRelease = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    const leadId = String(req.params.id);
    const decision = String(req.body?.decision ?? '');
    if (decision !== 'approve' && decision !== 'decline') {
      res.status(400).json({ error: 'Choose approve or decline' });
      return;
    }

    const leadRef = db.collection('leads').doc(leadId);
    const snap = await leadRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Lead not found' });
      return;
    }

    const existing = snap.data() as Lead;
    const nowMs = now();

    if (decision === 'decline') {
      const batch = db.batch();
      batch.update(leadRef, {
        releaseRequested: false,
        releaseDecision: 'declined',
        releaseDecisionAtMs: nowMs,
        version: existing.version + 1,
        lastModifiedBy: actor.uid,
        lastModifiedByName: actor.fullName,
        updatedAtMs: nowMs,
        updatedAt: Timestamp.fromMillis(nowMs),
      });

      batch.set(leadRef.collection('history').doc(), {
        type: 'release_declined',
        message: `Release request declined by ${actor.fullName}${existing.releaseRequestReason ? ` (requested: ${existing.releaseRequestReason})` : ''}`,
        actorId: actor.uid,
        actorName: actor.fullName,
        createdAtMs: nowMs,
        createdAt: Timestamp.fromMillis(nowMs),
      });

      const audit = auditLogEntry(
        {
          action: 'lead.release_declined',
          actorId: actor.uid,
          actorName: actor.fullName,
          targetName: existing.businessName,
          details: `Declined release request for "${existing.businessName}"`,
          nowMs,
        },
        db,
      );
      batch.set(audit.ref, audit.data);
      await batch.commit();

      res.json({ ok: true });
      return;
    }

    // Approve release -> Unassigned or chosen active Sales user
    const assignToUserId = req.body?.assignToUserId ? String(req.body.assignToUserId).trim() : null;
    let targetUser: StaffUser | null = null;
    if (assignToUserId) {
      const userSnap = await db.collection('users').doc(assignToUserId).get();
      if (!userSnap.exists) {
        res.status(404).json({ error: 'Selected salesperson not found' });
        return;
      }
      const data = userSnap.data() as StaffUser;
      if (!data.active || data.role !== 'sales') {
        res.status(400).json({ error: 'Leads can only be assigned to active Sales users' });
        return;
      }
      targetUser = { ...data, uid: userSnap.id };
    }

    const batch = db.batch();
    batch.update(leadRef, {
      ownerId: targetUser ? targetUser.uid : null,
      ownerName: targetUser ? targetUser.fullName : null,
      releaseRequested: false,
      releaseRequestReason: null,
      releaseRequestedAtMs: null,
      releaseDecision: null,
      version: existing.version + 1,
      lastModifiedBy: actor.uid,
      lastModifiedByName: actor.fullName,
      updatedAtMs: nowMs,
      updatedAt: Timestamp.fromMillis(nowMs),
    });

    if (targetUser) {
      const agendaSnap = await db.collection('agendaItems').where('leadId', '==', leadId).get();
      for (const agDoc of agendaSnap.docs) {
        const ag = agDoc.data() as AgendaItem;
        if (ag.state === 'Pending' && ag.startAtUtcMs > nowMs) {
          batch.update(agDoc.ref, {
            ownerId: targetUser.uid,
            ownerName: targetUser.fullName,
            updatedAtMs: nowMs,
            updatedAt: Timestamp.fromMillis(nowMs),
          });
        }
      }
    }

    batch.set(leadRef.collection('history').doc(), {
      type: 'release_approved',
      message: `Release approved by ${actor.fullName}${targetUser ? `; reassigned to ${targetUser.fullName}` : '; moved to Unassigned'}${existing.releaseRequestReason ? ` (reason: ${existing.releaseRequestReason})` : ''}`,
      actorId: actor.uid,
      actorName: actor.fullName,
      createdAtMs: nowMs,
      createdAt: Timestamp.fromMillis(nowMs),
    });

    const audit = auditLogEntry(
      {
        action: 'lead.release_approved',
        actorId: actor.uid,
        actorName: actor.fullName,
        targetUserId: targetUser?.uid,
        targetName: existing.businessName,
        details: `Approved release for "${existing.businessName}"${targetUser ? ` -> ${targetUser.fullName}` : ' -> Unassigned'}`,
        nowMs,
      },
      db,
    );
    batch.set(audit.ref, audit.data);
    await batch.commit();

    res.json({ ok: true });
  };

  const deleteLead = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    const leadId = String(req.params.id);
    const confirmName = String(req.body?.confirmBusinessName ?? '').trim();

    const leadRef = db.collection('leads').doc(leadId);
    const snap = await leadRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Lead not found' });
      return;
    }

    const existing = snap.data() as Lead;
    if (confirmName !== existing.businessName) {
      res.status(400).json({ error: 'Type the exact business name to confirm deletion' });
      return;
    }

    const [histSnap, agendaSnap] = await Promise.all([
      leadRef.collection('history').get(),
      db.collection('agendaItems').where('leadId', '==', leadId).get(),
    ]);
    const childRefs = [...histSnap.docs, ...agendaSnap.docs].map((d) => d.ref);

    // Children first, in batches of up to 450 deletes, committed concurrently.
    const BATCH_LIMIT = 450;
    const childCommits: Promise<unknown>[] = [];
    for (let i = 0; i < childRefs.length; i += BATCH_LIMIT) {
      const batch = db.batch();
      for (const ref of childRefs.slice(i, i + BATCH_LIMIT)) batch.delete(ref);
      childCommits.push(batch.commit());
    }
    await Promise.all(childCommits);

    const nowMs = now();
    const finalBatch = db.batch();
    finalBatch.delete(leadRef);
    const audit = auditLogEntry(
      {
        action: 'lead.deleted',
        actorId: actor.uid,
        actorName: actor.fullName,
        targetName: existing.businessName,
        details: `Permanently deleted lead "${existing.businessName}" (${existing.mobile})`,
        nowMs,
      },
      db,
    );
    finalBatch.set(audit.ref, audit.data);
    await finalBatch.commit();

    res.json({ ok: true });
  };

  return {
    assignLeads,
    decideRelease,
    deleteLead,
  };
}
