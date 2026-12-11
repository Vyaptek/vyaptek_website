import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { createEnquiryHandlers } from './publicEnquiry';
import { createMockRes, FakeFirestore } from '../test/fakeFirestore';

function makeReq(body: Record<string, unknown>, ip = '203.0.113.10'): Request {
  return {
    body,
    headers: { 'x-forwarded-for': ip },
    ip,
  } as unknown as Request;
}

const validBody = {
  product: 'Vyaptek PMS',
  businessName: 'Spice Route',
  city: 'Kanpur',
  name: 'Asha Verma',
  mobile: '9876543210',
  email: 'asha@example.com',
  message: 'Need POS demo',
};

describe('Website enquiry intake (AC-9.1..AC-9.4)', () => {
  it('creates an unassigned Website lead and sends email notification (AC-9.1, AC-9.2)', async () => {
    const db = new FakeFirestore();
    const sendEmail = vi.fn(async () => {});
    const handlers = createEnquiryHandlers({
      db: db as never,
      sendEmail,
      now: () => new Date('2026-12-11T05:00:00.000Z').getTime(),
    });

    const res = createMockRes();
    await handlers.publicEnquiry(makeReq(validBody), res as unknown as Response);
    expect(res.statusCode).toBe(200);
    expect(sendEmail).toHaveBeenCalledOnce();

    const leadsSnap = await db.collection('leads').get();
    expect(leadsSnap.size).toBe(1);
    const lead = leadsSnap.docs[0].data()!;
    expect(lead.ownerId).toBeNull();
    expect(lead.source).toBe('Website');
    expect(lead.status).toBe('New');
    expect(lead.product).toBe('PMS');
  });

  it('deduplicates same mobile within 24h and appends Repeat website enquiry note (AC-9.3)', async () => {
    const db = new FakeFirestore();
    let nowMs = 10_000_000;
    const handlers = createEnquiryHandlers({
      db: db as never,
      sendEmail: async () => {},
      now: () => nowMs,
    });

    await handlers.publicEnquiry(makeReq(validBody, '1.1.1.1'), createMockRes() as unknown as Response);
    nowMs += 60 * 60 * 1000; // 1 hour later
    await handlers.publicEnquiry(
      makeReq({ ...validBody, message: 'Calling again' }, '1.1.1.2'),
      createMockRes() as unknown as Response,
    );

    const leadsSnap = await db.collection('leads').get();
    expect(leadsSnap.size).toBe(1);

    const histSnap = await db.collection('leads').doc(leadsSnap.docs[0].id).collection('history').get();
    expect(histSnap.docs.some((d) => d.data()?.message === 'Repeat website enquiry: Calling again')).toBe(true);
  });

  it('rejects 6th enquiry from same source within 10 minutes (AC-9.4)', async () => {
    const db = new FakeFirestore();
    const sendEmail = vi.fn(async () => {});
    const handlers = createEnquiryHandlers({
      db: db as never,
      sendEmail,
      now: () => 50_000_000,
    });

    for (let i = 0; i < 5; i++) {
      const r = createMockRes();
      await handlers.publicEnquiry(
        makeReq({ ...validBody, mobile: `987654321${i}` }, '203.0.113.55'),
        r as unknown as Response,
      );
      expect(r.statusCode).toBe(200);
    }

    const sixth = createMockRes();
    await handlers.publicEnquiry(
      makeReq({ ...validBody, mobile: '9876543299' }, '203.0.113.55'),
      sixth as unknown as Response,
    );
    expect(sixth.statusCode).toBe(429);
    expect((await db.collection('leads').get()).size).toBe(5);
    expect(sendEmail).toHaveBeenCalledTimes(5);
  });

  it('enqueues retry and marks email "Not added to CRM" if Firestore fails (Error Scenario 5)', async () => {
    const failingDb = {
      collection: () => ({
        doc: () => ({}),
        where: () => ({
          get: async () => {
            throw new Error('Firestore unavailable');
          },
        }),
      }),
      runTransaction: async () => {
        throw new Error('Firestore unavailable');
      },
    };

    const sendEmail = vi.fn(async () => {});
    const enqueueRetry = vi.fn(async () => {});
    const handlers = createEnquiryHandlers({
      db: failingDb as never,
      sendEmail,
      enqueueRetry,
      now: () => 50_000_000,
    });

    const res = createMockRes();
    await handlers.publicEnquiry(makeReq(validBody), res as unknown as Response);
    expect(res.statusCode).toBe(200);
    expect(enqueueRetry).toHaveBeenCalledOnce();
    expect(sendEmail).toHaveBeenCalledWith(expect.anything(), 'Not added to CRM');
  });
});
