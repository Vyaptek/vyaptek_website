import type { Response } from 'express';
import { Timestamp } from 'firebase-admin/firestore';
import { isValidPassword } from '../../../shared/validation';
import {
  adminAuth,
  adminDb,
  staffAuthEmail,
  verifyFirebasePassword,
  type PasswordVerifier,
} from '../lib/firebaseAdmin';
import { writeAuditLog } from '../audit/logger';
import type { AuthenticatedRequest } from '../middleware/auth';

export interface ChangePasswordDeps {
  db?: FirebaseFirestore.Firestore;
  verifyPassword?: PasswordVerifier;
  updatePassword?: (uid: string, password: string) => Promise<void>;
  setCustomClaims?: (uid: string, claims: Record<string, unknown>) => Promise<void>;
  createCustomToken?: (uid: string, claims: Record<string, unknown>) => Promise<string>;
  now?: () => number;
}

export function createChangePasswordHandler(deps: ChangePasswordDeps = {}) {
  const db = deps.db ?? adminDb;
  const verifyPassword = deps.verifyPassword ?? verifyFirebasePassword;
  const updatePassword =
    deps.updatePassword ??
    (async (uid: string, password: string) => {
      await adminAuth.updateUser(uid, { password });
    });
  const setCustomClaims =
    deps.setCustomClaims ?? ((uid, claims) => adminAuth.setCustomUserClaims(uid, claims));
  const createCustomToken =
    deps.createCustomToken ?? ((uid, claims) => adminAuth.createCustomToken(uid, claims));
  const now = deps.now ?? (() => Date.now());

  return async (req: AuthenticatedRequest, res: Response) => {
    const user = req.staffUser;
    if (!user) {
      res.status(401).json({ error: 'Sign in required' });
      return;
    }

    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!currentPassword) {
      res.status(400).json({ error: 'Enter your current password' });
      return;
    }
    if (!isValidPassword(newPassword)) {
      res.status(400).json({ error: 'New password must be at least 8 characters' });
      return;
    }
    if (currentPassword === newPassword) {
      res.status(400).json({ error: 'New password must differ from current password' });
      return;
    }

    const userSnap = await db.collection('users').doc(user.uid).get();
    const userData = userSnap.data() as { authEmail?: string } | undefined;
    const authEmail = userData?.authEmail ?? staffAuthEmail(user.uid);

    const currentOk = await verifyPassword(authEmail, currentPassword);
    if (!currentOk) {
      res.status(400).json({ error: 'Current password is incorrect' });
      return;
    }

    const nowMs = now();
    const nextSessionVersion = (user.sessionVersion ?? 0) + 1;

    await updatePassword(user.uid, newPassword);
    await db
      .collection('users')
      .doc(user.uid)
      .update({
        mustChangePassword: false,
        sessionVersion: nextSessionVersion,
        lastActivityAtMs: nowMs,
        lastActivityAt: Timestamp.fromMillis(nowMs),
        updatedAtMs: nowMs,
      });

    const claims = {
      role: user.role,
      sessionVersion: nextSessionVersion,
      mustChangePassword: false,
    };
    await setCustomClaims(user.uid, claims);
    let customToken: string | undefined;
    if (!process.env.K_SERVICE) {
      try {
        customToken = await createCustomToken(user.uid, claims);
      } catch {
        customToken = undefined;
      }
    }

    await writeAuditLog(
      {
        action: 'auth.password_changed',
        actorId: user.uid,
        actorName: user.fullName,
        details: `Password changed for ${user.username}`,
        nowMs,
      },
      db,
    );

    res.json({
      authEmail,
      ...(customToken ? { customToken } : {}),
      user: {
        ...user,
        mustChangePassword: false,
        sessionVersion: nextSessionVersion,
        lastActivityAtMs: nowMs,
        updatedAtMs: nowMs,
      },
    });
  };
}
