import { describe, expect, it } from 'vitest';
import type { Response } from 'express';
import { createAdminLeadsHandlers } from './leads';
import { createTeamAuditHandlers } from './teamAudit';
import { createMockRes, FakeFirestore } from '../test/fakeFirestore';
import type { AuthenticatedRequest } from '../middleware/auth';
import type { StaffUser } from '../../../shared/types';
import { istToUtcDate } from '../../../shared/ist';

function makeAdmin(): StaffUser {
  return {
    uid: 'a1',
    username: 'admin1',
    usernameLower: 'admin1',
    fullName: 'Deepesh Admin',
    mobile: '9999999999',
    role: 'admin',
    active: true,
    mustChangePassword: false,
    downloadEnabled: true,
    sessionVersion: 1,
    lastActivityAtMs: 1_000_000,
    createdAtMs: 1_000_000,
    updatedAtMs: 1_000_000,
  };
}

describe('Admin CRM, Team & Audit handlers (AC-7.1..AC-8.4)', () => {
  it('reassigns lead moving only future Pending agenda items, leaving Done items with original owner (AC-7.3)', async () => {
    const db = new FakeFirestore();
    const nowMs = 5_000_000;
    db.store.set('users/s2', {
      uid: 's2',
      fullName: 'Amit Sales',
      role: 'sales',
      active: true,
    });
    db.store.set('leads/l1', {
      id: 'l1',
      businessName: 'Sunrise Cafe',
      ownerId: 's1',
      ownerName: 'Priya',
      version: 1,
      lastModifiedByName: 'Priya',
    });
    db.store.set('agendaItems/agFuture1', {
      leadId: 'l1',
      ownerId: 's1',
      ownerName: 'Priya',
      state: 'Pending',
      startAtUtcMs: nowMs + 60_000,
    });
    db.store.set('agendaItems/agFuture2', {
      leadId: 'l1',
      ownerId: 's1',
      ownerName: 'Priya',
      state: 'Pending',
      startAtUtcMs: nowMs + 120_000,
    });
    db.store.set('agendaItems/agDone', {
      leadId: 'l1',
      ownerId: 's1',
      ownerName: 'Priya',
      state: 'Done',
      startAtUtcMs: nowMs + 180_000,
    });

    const handlers = createAdminLeadsHandlers({ db: db as never, now: () => nowMs });
    const res = createMockRes();
    await handlers.assignLeads(
      {
        staffUser: makeAdmin(),
        body: { leadIds: ['l1'], salesUserId: 's2', expectedVersion: 1 },
      } as unknown as AuthenticatedRequest,
      res as unknown as Response,
    );

    expect(res.statusCode).toBe(200);
    expect(db.store.get('leads/l1')?.ownerId).toBe('s2');
    expect(db.store.get('agendaItems/agFuture1')?.ownerId).toBe('s2');
    expect(db.store.get('agendaItems/agFuture2')?.ownerId).toBe('s2');
    expect(db.store.get('agendaItems/agDone')?.ownerId).toBe('s1');
  });

  it('rejects stale reassignment with 409 conflict message (Error Scenario 2)', async () => {
    const db = new FakeFirestore();
    db.store.set('users/s2', { uid: 's2', fullName: 'Amit', role: 'sales', active: true });
    db.store.set('leads/l1', {
      id: 'l1',
      businessName: 'Cafe',
      ownerId: null,
      version: 3,
      lastModifiedByName: 'Second Admin',
    });

    const handlers = createAdminLeadsHandlers({ db: db as never });
    const res = createMockRes();
    await handlers.assignLeads(
      {
        staffUser: makeAdmin(),
        body: { leadIds: ['l1'], salesUserId: 's2', expectedVersion: 2 },
      } as unknown as AuthenticatedRequest,
      res as unknown as Response,
    );

    expect(res.statusCode).toBe(409);
    expect((res.body as { error: string }).error).toBe(
      'This lead was just changed by Second Admin. Reload to see the latest',
    );
  });

  it('requires typed businessName to delete lead and removes history & agenda items (AC-7.8)', async () => {
    const db = new FakeFirestore();
    db.store.set('leads/l1', { id: 'l1', businessName: 'Apex Clinic', mobile: '9876543210' });
    db.store.set('leads/l1/history/h1', { message: 'Created' });
    db.store.set('agendaItems/ag1', { leadId: 'l1' });

    const handlers = createAdminLeadsHandlers({ db: db as never, now: () => 6_000_000 });
    const badRes = createMockRes();
    await handlers.deleteLead(
      {
        staffUser: makeAdmin(),
        params: { id: 'l1' },
        body: { confirmBusinessName: 'Wrong Name' },
      } as unknown as AuthenticatedRequest,
      badRes as unknown as Response,
    );
    expect(badRes.statusCode).toBe(400);
    expect(db.store.has('leads/l1')).toBe(true);

    const okRes = createMockRes();
    await handlers.deleteLead(
      {
        staffUser: makeAdmin(),
        params: { id: 'l1' },
        body: { confirmBusinessName: 'Apex Clinic' },
      } as unknown as AuthenticatedRequest,
      okRes as unknown as Response,
    );
    expect(okRes.statusCode).toBe(200);
    expect(db.store.has('leads/l1')).toBe(false);
    expect(db.store.has('leads/l1/history/h1')).toBe(false);
    expect(db.store.has('agendaItems/ag1')).toBe(false);
  });

  it('computes Done/Pending/Overdue counts on Team summary and purges old audit logs (AC-8.1, NFR Security)', async () => {
    const db = new FakeFirestore();
    const nowMs = istToUtcDate('2026-12-11', '12:00').getTime();
    db.store.set('users/s1', {
      uid: 's1',
      username: 'priya',
      fullName: 'Priya',
      role: 'sales',
      active: true,
    });
    db.store.set('agendaItems/a1', {
      ownerId: 's1',
      date: '2026-12-11',
      state: 'Done',
      startAtUtcMs: istToUtcDate('2026-12-11', '09:00').getTime(),
    });
    db.store.set('agendaItems/a2', {
      ownerId: 's1',
      date: '2026-12-11',
      state: 'Pending',
      startAtUtcMs: istToUtcDate('2026-12-11', '10:00').getTime(),
    });
    db.store.set('agendaItems/a3', {
      ownerId: 's1',
      date: '2026-12-11',
      state: 'Pending',
      startAtUtcMs: istToUtcDate('2026-12-11', '15:00').getTime(),
    });

    db.store.set('auditLogs/old1', {
      action: 'auth.login',
      createdAtMs: istToUtcDate('2026-12-01', '10:00').getTime(),
    });
    db.store.set('auditLogs/new1', {
      action: 'auth.login',
      createdAtMs: istToUtcDate('2026-12-11', '10:00').getTime(),
    });

    const handlers = createTeamAuditHandlers({ db: db as never, now: () => nowMs });
    const teamRes = createMockRes();
    await handlers.getTeamSummary(
      { staffUser: makeAdmin(), query: { date: '2026-12-11' } } as unknown as AuthenticatedRequest,
      teamRes as unknown as Response,
    );
    expect(teamRes.statusCode).toBe(200);
    expect((teamRes.body as { summary: Array<{ doneCount: number; pendingCount: number; overdueCount: number }> }).summary[0]).toMatchObject({
      doneCount: 1,
      pendingCount: 1,
      overdueCount: 1,
    });

    const purgeRes = createMockRes();
    await handlers.purgeAuditLogs(
      { staffUser: makeAdmin(), body: { beforeDate: '2026-12-10' } } as unknown as AuthenticatedRequest,
      purgeRes as unknown as Response,
    );
    expect(purgeRes.statusCode).toBe(200);
    expect((purgeRes.body as { deletedCount: number }).deletedCount).toBe(1);
    expect(db.store.has('auditLogs/old1')).toBe(false);
    expect(db.store.has('auditLogs/new1')).toBe(true);
    // Purge action itself recorded as a new audit entry
    const logs = await db.collection('auditLogs').get();
    expect(logs.docs.some((d) => d.data()?.action === 'audit.purged')).toBe(true);
  });
});
