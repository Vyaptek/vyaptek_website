import { describe, expect, it } from 'vitest';
import type { Response } from 'express';
import { createLeadsHandlers } from './leads';
import { createMockRes, FakeFirestore } from '../test/fakeFirestore';
import type { AuthenticatedRequest } from '../middleware/auth';
import type { StaffUser } from '../../../shared/types';

function makeSales(uid: string, fullName: string): StaffUser {
  return {
    uid,
    username: uid,
    usernameLower: uid,
    fullName,
    mobile: '9876543210',
    role: 'sales',
    active: true,
    mustChangePassword: false,
    downloadEnabled: true,
    sessionVersion: 1,
    lastActivityAtMs: 1_000_000,
    createdAtMs: 1_000_000,
    updatedAtMs: 1_000_000,
  };
}

describe('Leads handlers (AC-3.1..AC-4.8)', () => {
  it('creates lead with defaults, checks duplicate mobile privately, and isolates by owner', async () => {
    const db = new FakeFirestore();
    const nowMs = new Date('2026-12-11T05:00:00.000Z').getTime(); // 10:30 IST
    const salesA = makeSales('s1', 'Priya');
    const salesB = makeSales('s2', 'Amit');
    const handlers = createLeadsHandlers({ db: db as never, now: () => nowMs });

    const createRes = createMockRes();
    await handlers.createLead(
      {
        staffUser: salesA,
        body: {
          businessName: 'City Hospital',
          contactName: 'Dr. Mehta',
          mobile: '9876543210',
          product: 'HMS',
        },
      } as unknown as AuthenticatedRequest,
      createRes as unknown as Response,
    );
    expect(createRes.statusCode).toBe(201);
    const createdLead = (createRes.body as { lead: { id: string; status: string; source: string; leadDate: string; ownerId: string } }).lead;
    expect(createdLead.status).toBe('New');
    expect(createdLead.source).toBe('Field visit');
    expect(createdLead.leadDate).toBe('2026-12-11');
    expect(createdLead.ownerId).toBe('s1');

    // Duplicate mobile check returns only existence & ownerLabel (no business name or lead ID)
    const dupRes = createMockRes();
    await handlers.checkDuplicateMobile(
      { staffUser: salesB, body: { mobile: '9876543210' } } as unknown as AuthenticatedRequest,
      dupRes as unknown as Response,
    );
    expect(dupRes.statusCode).toBe(200);
    expect(dupRes.body).toEqual({ exists: true, ownerLabel: 'Priya' });

    // Sales B cannot update or add notes to Sales A's lead (AC-4.2)
    const forbiddenRes = createMockRes();
    await handlers.updateLead(
      {
        staffUser: salesB,
        params: { id: createdLead.id },
        body: { status: 'Contacted' },
      } as unknown as AuthenticatedRequest,
      forbiddenRes as unknown as Response,
    );
    expect(forbiddenRes.statusCode).toBe(403);
  });

  it('requires Lost reason when marking Lost and syncs agenda item status (AC-4.5)', async () => {
    const db = new FakeFirestore();
    const nowMs = new Date('2026-12-11T05:00:00.000Z').getTime();
    const salesA = makeSales('s1', 'Priya');
    const handlers = createLeadsHandlers({ db: db as never, now: () => nowMs });

    db.store.set('leads/l1', {
      id: 'l1',
      businessName: 'Royal Bar',
      contactName: 'Karan',
      mobile: '9811122233',
      email: '',
      city: 'Pune',
      address: '',
      product: 'PMS',
      source: 'Field visit',
      leadDate: '2026-12-11',
      status: 'New',
      lostReason: null,
      lostReasonText: null,
      ownerId: 's1',
      ownerName: 'Priya',
      releaseRequested: false,
      releaseRequestReason: null,
      releaseRequestedAtMs: null,
      releaseDecision: null,
      notes: '',
      version: 1,
      lastModifiedBy: 's1',
      lastModifiedByName: 'Priya',
      createdBy: 's1',
      createdByName: 'Priya',
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    });
    db.store.set('agendaItems/ag1', {
      leadId: 'l1',
      leadStatus: 'New',
      leadBusinessName: 'Royal Bar',
      leadContactMobile: '9811122233',
    });

    const missingReason = createMockRes();
    await handlers.updateLead(
      { staffUser: salesA, params: { id: 'l1' }, body: { status: 'Lost' } } as unknown as AuthenticatedRequest,
      missingReason as unknown as Response,
    );
    expect(missingReason.statusCode).toBe(400);

    const okLost = createMockRes();
    await handlers.updateLead(
      {
        staffUser: salesA,
        params: { id: 'l1' },
        body: { status: 'Lost', lostReason: 'Price', expectedVersion: 1 },
      } as unknown as AuthenticatedRequest,
      okLost as unknown as Response,
    );
    expect(okLost.statusCode).toBe(200);
    expect(db.store.get('agendaItems/ag1')?.leadStatus).toBe('Lost');
  });

  it('allows salesperson to request release without unassigning (AC-4.7)', async () => {
    const db = new FakeFirestore();
    const salesA = makeSales('s1', 'Priya');
    db.store.set('leads/l1', { id: 'l1', ownerId: 's1', ownerName: 'Priya' });
    const handlers = createLeadsHandlers({ db: db as never, now: () => 2_000_000 });

    const res = createMockRes();
    await handlers.requestRelease(
      {
        staffUser: salesA,
        params: { id: 'l1' },
        body: { reason: 'Customer moved to Mumbai' },
      } as unknown as AuthenticatedRequest,
      res as unknown as Response,
    );
    expect(res.statusCode).toBe(200);
    expect(db.store.get('leads/l1')?.ownerId).toBe('s1');
    expect(db.store.get('leads/l1')?.releaseRequested).toBe(true);
  });
});
