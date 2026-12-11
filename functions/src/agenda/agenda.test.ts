import { describe, expect, it } from 'vitest';
import type { Response } from 'express';
import { createAgendaHandlers } from './agenda';
import { createMockRes, FakeFirestore } from '../test/fakeFirestore';
import type { AuthenticatedRequest } from '../middleware/auth';
import type { StaffUser } from '../../../shared/types';

function makeUser(uid: string, role: 'sales' | 'support' | 'admin', fullName: string): StaffUser {
  return {
    uid,
    username: uid,
    usernameLower: uid,
    fullName,
    mobile: '9876543210',
    role,
    active: true,
    mustChangePassword: false,
    downloadEnabled: true,
    sessionVersion: 1,
    lastActivityAtMs: 1_000_000,
    createdAtMs: 1_000_000,
    updatedAtMs: 1_000_000,
  };
}

describe('Agenda handlers (AC-5.1..AC-6.2, AC-8.3..AC-8.4)', () => {
  it('enforces lead ownership when Sales schedules an agenda item (AC-5.7)', async () => {
    const db = new FakeFirestore();
    const salesA = makeUser('s1', 'sales', 'Priya');
    db.store.set('leads/l-other', {
      id: 'l-other',
      ownerId: 's2',
      businessName: 'Other Lead',
      mobile: '9999999999',
      status: 'New',
    });

    const handlers = createAgendaHandlers({ db: db as never, now: () => 5_000_000 });
    const res = createMockRes();
    await handlers.createItem(
      {
        staffUser: salesA,
        body: {
          type: 'Demo',
          date: '2026-12-11',
          startTime: '11:00',
          leadId: 'l-other',
        },
      } as unknown as AuthenticatedRequest,
      res as unknown as Response,
    );
    expect(res.statusCode).toBe(403);
  });

  it('writes Done outcome and Reschedule to linked lead history (AC-5.4, AC-5.6)', async () => {
    const db = new FakeFirestore();
    const salesA = makeUser('s1', 'sales', 'Priya');
    db.store.set('leads/l1', {
      id: 'l1',
      ownerId: 's1',
      businessName: 'Metro Hospital',
      mobile: '9876543210',
      status: 'Contacted',
    });

    const handlers = createAgendaHandlers({ db: db as never, now: () => 5_000_000 });
    const createRes = createMockRes();
    await handlers.createItem(
      {
        staffUser: salesA,
        body: {
          type: 'Meeting',
          date: '2026-12-11',
          startTime: '14:00',
          leadId: 'l1',
        },
      } as unknown as AuthenticatedRequest,
      createRes as unknown as Response,
    );
    expect(createRes.statusCode).toBe(201);
    const itemId = (createRes.body as { item: { id: string } }).item.id;

    const reschedRes = createMockRes();
    await handlers.updateItem(
      {
        staffUser: salesA,
        params: { id: itemId },
        body: { date: '2026-12-12', startTime: '15:00' },
      } as unknown as AuthenticatedRequest,
      reschedRes as unknown as Response,
    );
    expect(reschedRes.statusCode).toBe(200);

    const doneRes = createMockRes();
    await handlers.markDone(
      {
        staffUser: salesA,
        params: { id: itemId },
        body: { outcome: 'Demo liked, send proposal' },
      } as unknown as AuthenticatedRequest,
      doneRes as unknown as Response,
    );
    expect(doneRes.statusCode).toBe(200);

    const historySnap = await db.collection('leads').doc('l1').collection('history').get();
    const messages = historySnap.docs.map((d) => String(d.data()?.message));
    expect(messages.some((m) => m.includes('rescheduled'))).toBe(true);
    expect(messages.some((m) => m.includes('Demo liked, send proposal'))).toBe(true);
  });

  it('supports Support agenda items without a lead and stamps Admin edits (AC-6.1, AC-8.3)', async () => {
    const db = new FakeFirestore();
    const admin = makeUser('a1', 'admin', 'Deepesh');
    const support = makeUser('sup1', 'support', 'Vikram');
    db.store.set('users/sup1', support);

    const handlers = createAgendaHandlers({ db: db as never, now: () => 5_000_000 });
    const res = createMockRes();
    await handlers.createItem(
      {
        staffUser: admin,
        body: {
          ownerId: 'sup1',
          type: 'Installation',
          date: '2026-12-11',
          startTime: '10:30',
          customerName: 'Bikaner Sweets',
          product: 'PMS',
          location: 'Pune',
        },
      } as unknown as AuthenticatedRequest,
      res as unknown as Response,
    );
    expect(res.statusCode).toBe(201);
    const item = (res.body as { item: { kind: string; createdByAdmin: boolean; customerName: string } }).item;
    expect(item.kind).toBe('support');
    expect(item.createdByAdmin).toBe(true);
    expect(item.customerName).toBe('Bikaner Sweets');
  });
});
