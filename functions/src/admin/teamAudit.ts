import type { Response } from 'express';
import type { AgendaItem, StaffUser, TeamMemberSummary } from '../../../shared/types';
import { isAgendaOverdue, isValidIstDateString, istStartOfDayUtcMs, todayIst } from '../../../shared/ist';
import { adminDb } from '../lib/firebaseAdmin';
import { writeAuditLog } from '../audit/logger';
import type { AuthenticatedRequest } from '../middleware/auth';

export interface TeamAuditDeps {
  db?: FirebaseFirestore.Firestore;
  now?: () => number;
}

export function createTeamAuditHandlers(deps: TeamAuditDeps = {}) {
  const db = deps.db ?? adminDb;
  const now = deps.now ?? (() => Date.now());

  const getTeamSummary = async (req: AuthenticatedRequest, res: Response) => {
    const nowDate = new Date(now());
    const dateParam = typeof req.query?.date === 'string' ? req.query.date.trim() : todayIst(nowDate);
    if (!isValidIstDateString(dateParam)) {
      res.status(400).json({ error: 'Invalid date' });
      return;
    }

    const usersSnap = await db.collection('users').where('active', '==', true).get();
    const staff = usersSnap.docs
      .map((d) => ({ ...(d.data() as StaffUser), uid: d.id }))
      .filter((u) => u.role === 'sales' || u.role === 'support')
      .sort((a, b) => a.fullName.localeCompare(b.fullName));

    const agendaSnap = await db.collection('agendaItems').where('date', '==', dateParam).get();
    const byOwner = new Map<string, { done: number; pending: number; overdue: number }>();

    for (const doc of agendaSnap.docs) {
      const item = doc.data() as AgendaItem;
      const counts = byOwner.get(item.ownerId) ?? { done: 0, pending: 0, overdue: 0 };
      if (item.state === 'Done') {
        counts.done += 1;
      } else if (item.state === 'Pending') {
        if (isAgendaOverdue(item, nowDate)) {
          counts.overdue += 1;
        } else {
          counts.pending += 1;
        }
      }
      byOwner.set(item.ownerId, counts);
    }

    const summary: TeamMemberSummary[] = staff.map((u) => {
      const c = byOwner.get(u.uid) ?? { done: 0, pending: 0, overdue: 0 };
      return {
        uid: u.uid,
        fullName: u.fullName,
        username: u.username,
        role: u.role as 'sales' | 'support',
        doneCount: c.done,
        pendingCount: c.pending,
        overdueCount: c.overdue,
      };
    });

    res.json({ date: dateParam, summary });
  };

  const purgeAuditLogs = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    const beforeDate = String(req.body?.beforeDate ?? '').trim();
    if (!isValidIstDateString(beforeDate)) {
      res.status(400).json({ error: 'Choose a valid cutoff date' });
      return;
    }

    const cutoffMs = istStartOfDayUtcMs(beforeDate);
    const snap = await db.collection('auditLogs').where('createdAtMs', '<', cutoffMs).get();

    let deletedCount = 0;
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = db.batch();
      const chunk = docs.slice(i, i + 400);
      for (const doc of chunk) {
        batch.delete(doc.ref);
      }
      await batch.commit();
      deletedCount += chunk.length;
    }

    const nowMs = now();
    await writeAuditLog(
      {
        action: 'audit.purged',
        actorId: actor.uid,
        actorName: actor.fullName,
        details: `Purged ${deletedCount} audit log entries before ${beforeDate} (IST)`,
        nowMs,
      },
      db,
    );

    res.json({ ok: true, deletedCount });
  };

  return {
    getTeamSummary,
    purgeAuditLogs,
  };
}
