import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { createLoginHandler, LOCKOUT_DURATION_MS } from './login';
import { createChangePasswordHandler } from './changePassword';
import { createLogoutHandler } from './logout';
import { createRequireAuth, SESSION_INACTIVITY_MS, type AuthenticatedRequest } from '../middleware/auth';
import { createMockRes, FakeFirestore } from '../test/fakeFirestore';

function seedUser(
  db: FakeFirestore,
  overrides: Partial<{
    uid: string;
    username: string;
    role: 'admin' | 'sales' | 'support';
    active: boolean;
    mustChangePassword: boolean;
    sessionVersion: number;
    lastActivityAtMs: number;
    failedLoginAttempts: number;
    lockedUntilMs: number | null;
  }> = {},
) {
  const uid = overrides.uid ?? 'u1';
  const username = overrides.username ?? 'priya';
  db.store.set(`usernames/${username.toLowerCase()}`, { uid, username });
  db.store.set(`users/${uid}`, {
    uid,
    username,
    usernameLower: username.toLowerCase(),
    fullName: 'Priya Sharma',
    mobile: '9876543210',
    role: overrides.role ?? 'sales',
    active: overrides.active ?? true,
    mustChangePassword: overrides.mustChangePassword ?? false,
    downloadEnabled: true,
    sessionVersion: overrides.sessionVersion ?? 1,
    lastActivityAtMs: overrides.lastActivityAtMs ?? 1_000_000,
    failedLoginAttempts: overrides.failedLoginAttempts ?? 0,
    lockedUntilMs: overrides.lockedUntilMs ?? null,
    createdAtMs: 1_000_000,
    updatedAtMs: 1_000_000,
  });
}

function auditActions(db: FakeFirestore): unknown[] {
  return [...db.store.entries()].filter(([path]) => path.startsWith('auditLogs/')).map(([, d]) => d.action);
}

describe('Auth handlers and session middleware', () => {
  it('locks account after 5 consecutive failures and refuses 6th even with right password (AC-1.3)', async () => {
    const db = new FakeFirestore();
    let nowMs = 10_000_000;
    seedUser(db, { lastActivityAtMs: nowMs });

    const handler = createLoginHandler({
      db: db as never,
      verifyPassword: async (_email, pw) => pw === 'correct-pass',
      setCustomClaims: async () => {},
      createCustomToken: async (uid) => `token-${uid}`,
      now: () => nowMs,
    });

    for (let i = 0; i < 5; i++) {
      const res = createMockRes();
      await handler(
        { body: { username: 'priya', password: 'wrong' } } as Request,
        res as unknown as Response,
      );
      expect(res.statusCode).toBe(401);
    }

    // 6th attempt within 15 minutes with CORRECT password is still refused
    nowMs += 5 * 60 * 1000;
    const lockedRes = createMockRes();
    await handler(
      { body: { username: 'priya', password: 'correct-pass' } } as Request,
      lockedRes as unknown as Response,
    );
    expect(lockedRes.statusCode).toBe(429);
    expect((lockedRes.body as { error: string }).error).toBe(
      'Too many attempts. Try again in 15 minutes',
    );

    // After 15 minutes pass, correct password succeeds and resets counter
    nowMs += LOCKOUT_DURATION_MS;
    const okRes = createMockRes();
    await handler(
      { body: { username: 'priya', password: 'correct-pass' } } as Request,
      okRes as unknown as Response,
    );
    expect(okRes.statusCode).toBe(200);
    expect((okRes.body as { customToken: string }).customToken).toBe('token-u1');
    expect(db.store.get('users/u1')?.failedLoginAttempts).toBe(0);
  });

  it('saves the session and audit entry without waiting for the role claims', async () => {
    const db = new FakeFirestore();
    seedUser(db, { sessionVersion: 1 });
    let finishClaims!: () => void;
    const handler = createLoginHandler({
      db: db as never,
      verifyPassword: async () => true,
      setCustomClaims: () => new Promise<void>((resolve) => { finishClaims = resolve; }),
      createCustomToken: async () => 'tok',
      now: () => 10_000_000,
    });
    const res = createMockRes();
    const done = handler({ body: { username: 'priya', password: 'pw' } } as Request, res as unknown as Response);
    await new Promise((r) => setTimeout(r, 0));

    expect(db.store.get('users/u1')?.sessionVersion).toBe(2);
    expect(auditActions(db)).toEqual(['auth.login']);
    expect(res.body).toBeUndefined(); // no response until the claims are set

    finishClaims();
    await done;
    expect(res.statusCode).toBe(200);
  });

  it('records the failure when the role claims cannot be set', async () => {
    const db = new FakeFirestore();
    seedUser(db);
    const handler = createLoginHandler({
      db: db as never,
      verifyPassword: async () => true,
      setCustomClaims: async () => { throw new Error('claims unavailable'); },
      createCustomToken: async () => 'tok',
      now: () => 10_000_000,
    });
    const res = createMockRes();

    await expect(
      handler({ body: { username: 'priya', password: 'pw' } } as Request, res as unknown as Response),
    ).rejects.toThrow('claims unavailable');
    expect(res.body).toBeUndefined();
    expect(auditActions(db)).toEqual(['auth.login', 'auth.failed']);
  });

  it('refuses inactive account sign-in with exact message (AC-2.3)', async () => {
    const db = new FakeFirestore();
    seedUser(db, { active: false });

    const handler = createLoginHandler({
      db: db as never,
      verifyPassword: async () => true,
      setCustomClaims: async () => {},
      createCustomToken: async () => 'tok',
      now: () => 10_000_000,
    });

    const res = createMockRes();
    await handler(
      { body: { username: 'priya', password: 'pw' } } as Request,
      res as unknown as Response,
    );
    expect(res.statusCode).toBe(403);
    expect((res.body as { error: string }).error).toBe(
      'Your account is inactive. Contact your admin',
    );
  });

  it('enforces 12-hour inactivity and sessionVersion revocation in requireAuth (AC-1.5, AC-2.3)', async () => {
    const db = new FakeFirestore();
    const baseTime = 1_000_000;
    seedUser(db, { sessionVersion: 2, lastActivityAtMs: baseTime });

    let nowMs = baseTime + 1000;
    const mw = createRequireAuth({}, {
      db: db as never,
      verifyToken: async () => ({ uid: 'u1', sessionVersion: 2 }),
      now: () => nowMs,
    });

    // Valid within 12h
    const nextOk = vi.fn();
    await mw(
      { headers: { authorization: 'Bearer valid' } } as AuthenticatedRequest,
      createMockRes() as unknown as Response,
      nextOk,
    );
    expect(nextOk).toHaveBeenCalledOnce();

    // Expired after 12h of inactivity
    nowMs = nowMs + SESSION_INACTIVITY_MS + 1;
    const resExpired = createMockRes();
    const nextExpired = vi.fn();
    await mw(
      { headers: { authorization: 'Bearer valid' } } as AuthenticatedRequest,
      resExpired as unknown as Response,
      nextExpired,
    );
    expect(nextExpired).not.toHaveBeenCalled();
    expect(resExpired.statusCode).toBe(401);

    // Revoked sessionVersion
    nowMs = baseTime + 1000;
    db.store.set('users/u1', { ...db.store.get('users/u1')!, sessionVersion: 3, lastActivityAtMs: baseTime });
    const resRevoked = createMockRes();
    await mw(
      { headers: { authorization: 'Bearer valid' } } as AuthenticatedRequest,
      resRevoked as unknown as Response,
      vi.fn(),
    );
    expect(resRevoked.statusCode).toBe(401);
  });

  it('changes password, invalidates temporary password flag, and rotates sessionVersion (AC-1.1, AC-1.6)', async () => {
    const db = new FakeFirestore();
    seedUser(db, { mustChangePassword: true, sessionVersion: 1 });
    const updatePassword = vi.fn(async () => {});

    const handler = createChangePasswordHandler({
      db: db as never,
      verifyPassword: async (_e, pw) => pw === 'TempPass1',
      updatePassword,
      setCustomClaims: async () => {},
      createCustomToken: async () => 'new-tok',
      now: () => 2_000_000,
    });

    const req = {
      body: { currentPassword: 'TempPass1', newPassword: 'NewStrongPassword' },
      staffUser: db.store.get('users/u1'),
    } as unknown as AuthenticatedRequest;
    const res = createMockRes();
    await handler(req, res as unknown as Response);

    expect(res.statusCode).toBe(200);
    expect(updatePassword).toHaveBeenCalledWith('u1', 'NewStrongPassword');
    expect(db.store.get('users/u1')?.mustChangePassword).toBe(false);
    expect(db.store.get('users/u1')?.sessionVersion).toBe(2);
  });

  it('logout increments sessionVersion and revokes tokens (AC-1.4)', async () => {
    const db = new FakeFirestore();
    seedUser(db, { sessionVersion: 4 });
    const revokeTokens = vi.fn(async () => {});

    const handler = createLogoutHandler({
      db: db as never,
      revokeTokens,
      now: () => 3_000_000,
    });
    const res = createMockRes();
    await handler(
      { staffUser: db.store.get('users/u1') } as unknown as AuthenticatedRequest,
      res as unknown as Response,
    );
    expect(res.statusCode).toBe(200);
    expect(revokeTokens).toHaveBeenCalledWith('u1');
    expect(db.store.get('users/u1')?.sessionVersion).toBe(5);
  });
});
