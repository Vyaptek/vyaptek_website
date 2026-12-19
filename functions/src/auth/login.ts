import type { Request, Response } from 'express';
import { Timestamp } from 'firebase-admin/firestore';
import type { StaffUser } from '../../../shared/types';
import {
  adminAuth,
  adminDb,
  staffAuthEmail,
  verifyFirebasePassword,
  type PasswordVerifier,
} from '../lib/firebaseAdmin';
import { auditLogEntry, writeAuditLog } from '../audit/logger';

export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

interface UserRecord extends StaffUser {
  authEmail?: string;
  failedLoginAttempts?: number;
  lockedUntilMs?: number | null;
}

export interface LoginDeps {
  db?: FirebaseFirestore.Firestore;
  verifyPassword?: PasswordVerifier;
  setCustomClaims?: (uid: string, claims: Record<string, unknown>) => Promise<void>;
  createCustomToken?: (uid: string, claims: Record<string, unknown>) => Promise<string>;
  now?: () => number;
}

export function createLoginHandler(deps: LoginDeps = {}) {
  const db = deps.db ?? adminDb;
  const verifyPassword = deps.verifyPassword ?? verifyFirebasePassword;
  const setCustomClaims =
    deps.setCustomClaims ?? ((uid, claims) => adminAuth.setCustomUserClaims(uid, claims));
  const createCustomToken =
    deps.createCustomToken ?? ((uid, claims) => adminAuth.createCustomToken(uid, claims));
  const now = deps.now ?? (() => Date.now());

  return async (req: Request, res: Response) => {
    const usernameInput = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!usernameInput || !password) {
      res.status(400).json({ error: 'Enter username and password' });
      return;
    }

    const usernameLower = usernameInput.toLowerCase();
    const nowMs = now();
    const usernameSnap = await db.collection('usernames').doc(usernameLower).get();

    if (!usernameSnap.exists) {
      await writeAuditLog(
        {
          action: 'auth.failed',
          actorId: 'anonymous',
          actorName: usernameInput,
          details: `Failed sign-in for unknown username "${usernameInput}"`,
          nowMs,
        },
        db,
      );
      res.status(401).json({ error: 'Invalid username or password' });
      return;
    }

    const { uid } = usernameSnap.data() as { uid: string };
    const userRef = db.collection('users').doc(uid);
    const userSnap = await userRef.get();
    if (!userSnap.exists) {
      res.status(401).json({ error: 'Invalid username or password' });
      return;
    }

    const user = userSnap.data() as UserRecord;

    if (user.lockedUntilMs && user.lockedUntilMs > nowMs) {
      await writeAuditLog(
        {
          action: 'auth.locked',
          actorId: uid,
          actorName: user.fullName,
          details: `Sign-in blocked while account locked for "${user.username}"`,
          nowMs,
        },
        db,
      );
      res.status(429).json({
        code: 'LOCKED_OUT',
        error: 'Too many attempts. Try again in 15 minutes',
      });
      return;
    }

    if (!user.active) {
      await writeAuditLog(
        {
          action: 'auth.failed',
          actorId: uid,
          actorName: user.fullName,
          details: `Sign-in refused for inactive account "${user.username}"`,
          nowMs,
        },
        db,
      );
      res.status(403).json({
        code: 'ACCOUNT_INACTIVE',
        error: 'Your account is inactive. Contact your admin',
      });
      return;
    }

    const authEmail = user.authEmail ?? staffAuthEmail(uid);
    const passwordOk = await verifyPassword(authEmail, password);

    if (!passwordOk) {
      const priorExpiredLock = user.lockedUntilMs && user.lockedUntilMs <= nowMs;
      const baseAttempts = priorExpiredLock ? 0 : user.failedLoginAttempts ?? 0;
      const nextAttempts = baseAttempts + 1;
      const lockedUntilMs =
        nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS ? nowMs + LOCKOUT_DURATION_MS : null;

      await userRef.update({
        failedLoginAttempts: nextAttempts,
        lockedUntilMs,
      });

      await writeAuditLog(
        {
          action: 'auth.failed',
          actorId: uid,
          actorName: user.fullName,
          details: `Wrong password attempt #${nextAttempts} for "${user.username}"`,
          nowMs,
        },
        db,
      );

      res.status(401).json({ error: 'Invalid username or password' });
      return;
    }

    const nextSessionVersion = (user.sessionVersion ?? 0) + 1;
    const claims = {
      role: user.role,
      sessionVersion: nextSessionVersion,
      mustChangePassword: Boolean(user.mustChangePassword),
    };

    const audit = auditLogEntry(
      {
        action: 'auth.login',
        actorId: uid,
        actorName: user.fullName,
        details: `Signed in as ${user.username} (${user.role})`,
        nowMs,
      },
      db,
    );
    const batch = db.batch();
    batch.update(userRef, {
      failedLoginAttempts: 0,
      lockedUntilMs: null,
      sessionVersion: nextSessionVersion,
      lastActivityAtMs: nowMs,
      lastActivityAt: Timestamp.fromMillis(nowMs),
      updatedAtMs: nowMs,
    });
    batch.set(audit.ref, audit.data);

    // Independent writes, so run them together to keep sign-in quick. Both finish before we reply.
    const [saved, claimsSet] = await Promise.allSettled([
      batch.commit(),
      setCustomClaims(uid, claims),
    ]);
    if (saved.status === 'rejected') throw saved.reason;
    if (claimsSet.status === 'rejected') {
      // The sign-in entry is already written, so record that it did not complete.
      await writeAuditLog(
        {
          action: 'auth.failed',
          actorId: uid,
          actorName: user.fullName,
          details: `Sign-in failed for "${user.username}": could not set role claims`,
          nowMs,
        },
        db,
      );
      throw claimsSet.reason;
    }

    let customToken: string | undefined;
    if (!process.env.K_SERVICE) {
      try {
        customToken = await createCustomToken(uid, claims);
      } catch {
        customToken = undefined;
      }
    }

    const safeUser: StaffUser = {
      uid,
      username: user.username,
      usernameLower: user.usernameLower,
      fullName: user.fullName,
      mobile: user.mobile,
      role: user.role,
      active: user.active,
      mustChangePassword: Boolean(user.mustChangePassword),
      downloadEnabled: user.downloadEnabled ?? true,
      sessionVersion: nextSessionVersion,
      lastActivityAtMs: nowMs,
      createdAtMs: user.createdAtMs,
      updatedAtMs: nowMs,
    };

    res.json({ authEmail, user: safeUser, ...(customToken ? { customToken } : {}) });
  };
}
