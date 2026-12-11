import { describe, expect, it, vi } from 'vitest';
import type { Response } from 'express';
import { createAdminUsersHandlers } from './users';
import { createMockRes, FakeFirestore } from '../test/fakeFirestore';
import type { AuthenticatedRequest } from '../middleware/auth';
import type { StaffUser } from '../../../shared/types';

function makeAdminActor(uid = 'admin1'): StaffUser {
  return {
    uid,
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

describe('Admin user management (AC-2.1..AC-2.6)', () => {
  it('creates user and rejects duplicate username (AC-2.1, AC-2.2)', async () => {
    const db = new FakeFirestore();
    const handlers = createAdminUsersHandlers({
      db: db as never,
      createAuthUser: async () => {},
      setCustomClaims: async () => {},
      now: () => 5_000_000,
    });

    const res1 = createMockRes();
    await handlers.createUser(
      {
        staffUser: makeAdminActor(),
        body: {
          fullName: 'Rahul Sales',
          username: 'rahul.s',
          mobile: '9876543210',
          role: 'sales',
          tempPassword: 'TempPass123',
        },
      } as unknown as AuthenticatedRequest,
      res1 as unknown as Response,
    );
    expect(res1.statusCode).toBe(201);
    expect((res1.body as { user: StaffUser }).user.mustChangePassword).toBe(true);
    expect((res1.body as { user: StaffUser }).user.downloadEnabled).toBe(true);

    const resDup = createMockRes();
    await handlers.createUser(
      {
        staffUser: makeAdminActor(),
        body: {
          fullName: 'Other Rahul',
          username: 'RAHUL.S',
          mobile: '9876543211',
          role: 'sales',
          tempPassword: 'TempPass123',
        },
      } as unknown as AuthenticatedRequest,
      resDup as unknown as Response,
    );
    expect(resDup.statusCode).toBe(409);
    expect((resDup.body as { error: string }).error).toBe('Username already taken');
  });

  it('prevents deactivating self or removing the last active admin (AC-2.6)', async () => {
    const db = new FakeFirestore();
    const admin = makeAdminActor('admin1');
    db.store.set('users/admin1', { ...admin });
    const handlers = createAdminUsersHandlers({ db: db as never });

    const resSelf = createMockRes();
    await handlers.deactivateUser(
      { staffUser: admin, params: { uid: 'admin1' } } as unknown as AuthenticatedRequest,
      resSelf as unknown as Response,
    );
    expect(resSelf.statusCode).toBe(400);
    expect((resSelf.body as { error: string }).error).toBe('At least one active admin is required');

    const resRole = createMockRes();
    await handlers.changeUserRole(
      {
        staffUser: admin,
        params: { uid: 'admin1' },
        body: { role: 'sales' },
      } as unknown as AuthenticatedRequest,
      resRole as unknown as Response,
    );
    expect(resRole.statusCode).toBe(400);
    expect((resRole.body as { error: string }).error).toBe('At least one active admin is required');
  });

  it('deactivates salesperson, counts open leads & future agenda, and moves leads to Unassigned (AC-2.4)', async () => {
    const db = new FakeFirestore();
    const admin = makeAdminActor('admin1');
    db.store.set('users/admin1', { ...admin });
    db.store.set('users/sales1', {
      uid: 'sales1',
      username: 'sales1',
      usernameLower: 'sales1',
      fullName: 'Priya Sales',
      mobile: '9876500000',
      role: 'sales',
      active: true,
      mustChangePassword: false,
      sessionVersion: 2,
    });
    db.store.set('leads/l1', { ownerId: 'sales1', status: 'New', version: 1 });
    db.store.set('leads/l2', { ownerId: 'sales1', status: 'Won', version: 1 });
    db.store.set('agendaItems/a1', { ownerId: 'sales1', state: 'Pending', startAtUtcMs: 9_000_000 });
    db.store.set('agendaItems/a2', { ownerId: 'sales1', state: 'Done', startAtUtcMs: 9_000_000 });

    const updateAuthUser = vi.fn(async () => {});
    const revokeTokens = vi.fn(async () => {});
    const handlers = createAdminUsersHandlers({
      db: db as never,
      updateAuthUser,
      revokeTokens,
      now: () => 5_000_000,
    });

    const res = createMockRes();
    await handlers.deactivateUser(
      { staffUser: admin, params: { uid: 'sales1' } } as unknown as AuthenticatedRequest,
      res as unknown as Response,
    );

    expect(res.statusCode).toBe(200);
    const body = res.body as { openLeadsCount: number; futureAgendaCount: number };
    expect(body.openLeadsCount).toBe(1);
    expect(body.futureAgendaCount).toBe(1);
    expect(db.store.get('leads/l1')?.ownerId).toBeNull();
    expect(db.store.get('leads/l2')?.ownerId).toBeNull();
    expect(db.store.get('users/sales1')?.active).toBe(false);
    expect(updateAuthUser).toHaveBeenCalledWith('sales1', { disabled: true });
    expect(revokeTokens).toHaveBeenCalledWith('sales1');
  });

  it('resets password and forces password change + token revocation (AC-2.5)', async () => {
    const db = new FakeFirestore();
    const admin = makeAdminActor('admin1');
    db.store.set('users/sales1', {
      uid: 'sales1',
      username: 'sales1',
      fullName: 'Priya',
      role: 'sales',
      active: true,
      mustChangePassword: false,
      sessionVersion: 3,
    });

    const updateAuthUser = vi.fn(async () => {});
    const revokeTokens = vi.fn(async () => {});
    const handlers = createAdminUsersHandlers({
      db: db as never,
      updateAuthUser,
      setCustomClaims: async () => {},
      revokeTokens,
      now: () => 5_000_000,
    });

    const res = createMockRes();
    await handlers.resetPassword(
      {
        staffUser: admin,
        params: { uid: 'sales1' },
        body: { tempPassword: 'NewTempPassword1' },
      } as unknown as AuthenticatedRequest,
      res as unknown as Response,
    );

    expect(res.statusCode).toBe(200);
    expect(updateAuthUser).toHaveBeenCalledWith('sales1', { password: 'NewTempPassword1' });
    expect(revokeTokens).toHaveBeenCalledWith('sales1');
    expect(db.store.get('users/sales1')?.mustChangePassword).toBe(true);
    expect(db.store.get('users/sales1')?.sessionVersion).toBe(4);
  });
});
