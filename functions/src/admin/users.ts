import type { Response } from 'express';
import { Timestamp } from 'firebase-admin/firestore';
import { ROLES, type Role, type StaffUser } from '../../../shared/types';
import { isValidPassword, validateCreateUserInput } from '../../../shared/validation';
import { adminAuth, adminDb, staffAuthEmail } from '../lib/firebaseAdmin';
import { writeAuditLog } from '../audit/logger';
import type { AuthenticatedRequest } from '../middleware/auth';

export interface AdminUsersDeps {
  db?: FirebaseFirestore.Firestore;
  createAuthUser?: (input: {
    uid: string;
    email: string;
    password: string;
    displayName: string;
  }) => Promise<void>;
  updateAuthUser?: (
    uid: string,
    props: { password?: string; disabled?: boolean; displayName?: string },
  ) => Promise<void>;
  setCustomClaims?: (uid: string, claims: Record<string, unknown>) => Promise<void>;
  revokeTokens?: (uid: string) => Promise<void>;
  now?: () => number;
}

function toSafeUser(data: StaffUser & Record<string, unknown>, uid: string): StaffUser {
  return {
    uid,
    username: data.username,
    usernameLower: data.usernameLower,
    fullName: data.fullName,
    mobile: data.mobile,
    role: data.role,
    active: Boolean(data.active),
    mustChangePassword: Boolean(data.mustChangePassword),
    downloadEnabled: data.downloadEnabled ?? true,
    sessionVersion: data.sessionVersion ?? 0,
    lastActivityAtMs: data.lastActivityAtMs ?? 0,
    createdAtMs: data.createdAtMs ?? 0,
    updatedAtMs: data.updatedAtMs ?? 0,
  };
}

export function createAdminUsersHandlers(deps: AdminUsersDeps = {}) {
  const db = deps.db ?? adminDb;
  const createAuthUser =
    deps.createAuthUser ??
    (async (input) => {
      await adminAuth.createUser({
        uid: input.uid,
        email: input.email,
        password: input.password,
        displayName: input.displayName,
        disabled: false,
      });
    });
  const updateAuthUser =
    deps.updateAuthUser ??
    (async (uid, props) => {
      await adminAuth.updateUser(uid, props);
    });
  const setCustomClaims =
    deps.setCustomClaims ?? ((uid, claims) => adminAuth.setCustomUserClaims(uid, claims));
  const revokeTokens = deps.revokeTokens ?? ((uid) => adminAuth.revokeRefreshTokens(uid));
  const now = deps.now ?? (() => Date.now());

  const listUsers = async (_req: AuthenticatedRequest, res: Response) => {
    const snap = await db.collection('users').get();
    const users = snap.docs
      .map((d) => toSafeUser(d.data() as StaffUser & Record<string, unknown>, d.id))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
    res.json({ users });
  };

  const createUser = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    const input = {
      fullName: String(req.body?.fullName ?? '').trim(),
      username: String(req.body?.username ?? '').trim(),
      mobile: String(req.body?.mobile ?? '').trim(),
      role: String(req.body?.role ?? ''),
      tempPassword: String(req.body?.tempPassword ?? ''),
    };

    const errors = validateCreateUserInput(input);
    if (Object.keys(errors).length > 0) {
      res.status(400).json({ error: 'Check the highlighted fields', errors });
      return;
    }

    const usernameLower = input.username.toLowerCase();
    const usernameRef = db.collection('usernames').doc(usernameLower);
    const existingUsername = await usernameRef.get();
    if (existingUsername.exists) {
      res.status(409).json({
        error: 'Username already taken',
        errors: { username: 'Username already taken' },
      });
      return;
    }

    const uid = db.collection('users').doc().id;
    const authEmail = staffAuthEmail(uid);
    const nowMs = now();

    await createAuthUser({
      uid,
      email: authEmail,
      password: input.tempPassword,
      displayName: input.fullName,
    });

    await setCustomClaims(uid, {
      role: input.role,
      sessionVersion: 0,
      mustChangePassword: true,
    });

    const userDoc = {
      uid,
      username: input.username,
      usernameLower,
      fullName: input.fullName,
      mobile: input.mobile,
      role: input.role as Role,
      active: true,
      mustChangePassword: true,
      downloadEnabled: true,
      failedLoginAttempts: 0,
      lockedUntilMs: null,
      sessionVersion: 0,
      lastActivityAtMs: nowMs,
      lastActivityAt: Timestamp.fromMillis(nowMs),
      authEmail,
      createdBy: actor.uid,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };

    await db.runTransaction(async (tx) => {
      const uSnap = await tx.get(usernameRef);
      if (uSnap.exists) {
        throw new Error('USERNAME_TAKEN');
      }
      tx.set(usernameRef, { uid, username: input.username });
      tx.set(db.collection('users').doc(uid), userDoc);
    });

    await writeAuditLog(
      {
        action: 'user.created',
        actorId: actor.uid,
        actorName: actor.fullName,
        targetUserId: uid,
        targetName: input.fullName,
        details: `Created user "${input.username}" with role ${input.role}`,
        nowMs,
      },
      db,
    );

    res.status(201).json({ user: toSafeUser(userDoc, uid) });
  };

  const countActiveAdmins = async (): Promise<number> => {
    const snap = await db
      .collection('users')
      .where('role', '==', 'admin')
      .where('active', '==', true)
      .get();
    return snap.size;
  };

  const deactivateUser = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    const targetUid = String(req.params.uid);

    if (targetUid === actor.uid) {
      res.status(400).json({ error: 'At least one active admin is required' });
      return;
    }

    const userRef = db.collection('users').doc(targetUid);
    const snap = await userRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const target = snap.data() as StaffUser;
    if (target.role === 'admin' && target.active) {
      const adminCount = await countActiveAdmins();
      if (adminCount <= 1) {
        res.status(400).json({ error: 'At least one active admin is required' });
        return;
      }
    }

    const nowMs = now();
    const leadsSnap = await db.collection('leads').where('ownerId', '==', targetUid).get();
    const agendaSnap = await db.collection('agendaItems').where('ownerId', '==', targetUid).get();

    const openLeadsCount = leadsSnap.docs.filter((d) => {
      const st = d.data().status as string;
      return st !== 'Won' && st !== 'Lost';
    }).length;

    const futureAgendaCount = agendaSnap.docs.filter((d) => {
      const data = d.data();
      return data.state === 'Pending' && Number(data.startAtUtcMs) > nowMs;
    }).length;

    // Move owned leads to Unassigned queue (AC-2.4, FR-5)
    for (const leadDoc of leadsSnap.docs) {
      await leadDoc.ref.update({
        ownerId: null,
        ownerName: null,
        updatedAtMs: nowMs,
        lastModifiedBy: actor.uid,
        lastModifiedByName: actor.fullName,
        version: Number(leadDoc.data().version ?? 1) + 1,
      });
      await leadDoc.ref.collection('history').doc().set({
        type: 'assigned',
        message: `Unassigned automatically when ${target.fullName} was deactivated by ${actor.fullName}`,
        actorId: actor.uid,
        actorName: actor.fullName,
        createdAtMs: nowMs,
        createdAt: Timestamp.fromMillis(nowMs),
      });
    }

    const nextSessionVersion = (target.sessionVersion ?? 0) + 1;
    await userRef.update({
      active: false,
      sessionVersion: nextSessionVersion,
      updatedAtMs: nowMs,
    });

    await updateAuthUser(targetUid, { disabled: true });
    await revokeTokens(targetUid);

    await writeAuditLog(
      {
        action: 'user.deactivated',
        actorId: actor.uid,
        actorName: actor.fullName,
        targetUserId: targetUid,
        targetName: target.fullName,
        details: `Deactivated "${target.username}" (${openLeadsCount} open leads moved to Unassigned, ${futureAgendaCount} future agenda items)`,
        nowMs,
      },
      db,
    );

    res.json({
      user: toSafeUser({ ...target, active: false, sessionVersion: nextSessionVersion, updatedAtMs: nowMs }, targetUid),
      openLeadsCount,
      futureAgendaCount,
    });
  };

  const reactivateUser = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    const targetUid = String(req.params.uid);
    const userRef = db.collection('users').doc(targetUid);
    const snap = await userRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const target = snap.data() as StaffUser;
    const nowMs = now();
    await userRef.update({
      active: true,
      failedLoginAttempts: 0,
      lockedUntilMs: null,
      updatedAtMs: nowMs,
    });
    await updateAuthUser(targetUid, { disabled: false });

    await writeAuditLog(
      {
        action: 'user.reactivated',
        actorId: actor.uid,
        actorName: actor.fullName,
        targetUserId: targetUid,
        targetName: target.fullName,
        details: `Reactivated "${target.username}"`,
        nowMs,
      },
      db,
    );

    res.json({
      user: toSafeUser({ ...target, active: true, updatedAtMs: nowMs }, targetUid),
    });
  };

  const changeUserRole = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    const targetUid = String(req.params.uid);
    const newRole = String(req.body?.role ?? '') as Role;
    if (!ROLES.includes(newRole)) {
      res.status(400).json({ error: 'Choose a valid role' });
      return;
    }

    const userRef = db.collection('users').doc(targetUid);
    const snap = await userRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const target = snap.data() as StaffUser;
    if (target.role === 'admin' && newRole !== 'admin' && target.active) {
      const adminCount = await countActiveAdmins();
      if (adminCount <= 1) {
        res.status(400).json({ error: 'At least one active admin is required' });
        return;
      }
    }

    const nowMs = now();
    const nextSessionVersion = (target.sessionVersion ?? 0) + 1;
    await userRef.update({
      role: newRole,
      sessionVersion: nextSessionVersion,
      updatedAtMs: nowMs,
    });
    await setCustomClaims(targetUid, {
      role: newRole,
      sessionVersion: nextSessionVersion,
      mustChangePassword: target.mustChangePassword,
    });
    await revokeTokens(targetUid);

    await writeAuditLog(
      {
        action: 'user.role_changed',
        actorId: actor.uid,
        actorName: actor.fullName,
        targetUserId: targetUid,
        targetName: target.fullName,
        details: `Changed role for "${target.username}" from ${target.role} to ${newRole}`,
        nowMs,
      },
      db,
    );

    res.json({
      user: toSafeUser({ ...target, role: newRole, sessionVersion: nextSessionVersion, updatedAtMs: nowMs }, targetUid),
    });
  };

  const resetPassword = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    const targetUid = String(req.params.uid);
    const tempPassword = String(req.body?.tempPassword ?? '');
    if (!isValidPassword(tempPassword)) {
      res.status(400).json({ error: 'Temporary password must be at least 8 characters' });
      return;
    }

    const userRef = db.collection('users').doc(targetUid);
    const snap = await userRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const target = snap.data() as StaffUser;
    const nowMs = now();
    const nextSessionVersion = (target.sessionVersion ?? 0) + 1;

    await updateAuthUser(targetUid, { password: tempPassword });
    await userRef.update({
      mustChangePassword: true,
      sessionVersion: nextSessionVersion,
      failedLoginAttempts: 0,
      lockedUntilMs: null,
      updatedAtMs: nowMs,
    });
    await setCustomClaims(targetUid, {
      role: target.role,
      sessionVersion: nextSessionVersion,
      mustChangePassword: true,
    });
    await revokeTokens(targetUid);

    await writeAuditLog(
      {
        action: 'user.password_reset',
        actorId: actor.uid,
        actorName: actor.fullName,
        targetUserId: targetUid,
        targetName: target.fullName,
        details: `Reset password for "${target.username}"`,
        nowMs,
      },
      db,
    );

    res.json({
      user: toSafeUser(
        { ...target, mustChangePassword: true, sessionVersion: nextSessionVersion, updatedAtMs: nowMs },
        targetUid,
      ),
    });
  };

  const toggleDownloadAccess = async (req: AuthenticatedRequest, res: Response) => {
    const actor = req.staffUser!;
    const targetUid = String(req.params.uid);
    const downloadEnabled = Boolean(req.body?.downloadEnabled);
    const userRef = db.collection('users').doc(targetUid);
    const snap = await userRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const target = snap.data() as StaffUser;
    const nowMs = now();
    await userRef.update({ downloadEnabled, updatedAtMs: nowMs });

    await writeAuditLog(
      {
        action: 'user.download_toggled',
        actorId: actor.uid,
        actorName: actor.fullName,
        targetUserId: targetUid,
        targetName: target.fullName,
        details: `${downloadEnabled ? 'Enabled' : 'Disabled'} download access for "${target.username}"`,
        nowMs,
      },
      db,
    );

    res.json({
      user: toSafeUser({ ...target, downloadEnabled, updatedAtMs: nowMs }, targetUid),
    });
  };

  return {
    listUsers,
    createUser,
    deactivateUser,
    reactivateUser,
    changeUserRole,
    resetPassword,
    toggleDownloadAccess,
  };
}
