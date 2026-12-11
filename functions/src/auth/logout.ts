import type { Response } from 'express';
import { adminAuth, adminDb } from '../lib/firebaseAdmin';
import { writeAuditLog } from '../audit/logger';
import { clearDownloadSessionCookie } from '../downloads/sessionCookie';
import type { AuthenticatedRequest } from '../middleware/auth';

export interface LogoutDeps {
  db?: FirebaseFirestore.Firestore;
  revokeTokens?: (uid: string) => Promise<void>;
  now?: () => number;
}

export function createLogoutHandler(deps: LogoutDeps = {}) {
  const db = deps.db ?? adminDb;
  const revokeTokens = deps.revokeTokens ?? ((uid) => adminAuth.revokeRefreshTokens(uid));
  const now = deps.now ?? (() => Date.now());

  return async (req: AuthenticatedRequest, res: Response) => {
    const user = req.staffUser;
    if (!user) {
      res.status(401).json({ error: 'Sign in required' });
      return;
    }

    const nowMs = now();
    const nextSessionVersion = (user.sessionVersion ?? 0) + 1;

    await db.collection('users').doc(user.uid).update({
      sessionVersion: nextSessionVersion,
      updatedAtMs: nowMs,
    });
    await revokeTokens(user.uid);

    await writeAuditLog(
      {
        action: 'auth.logout',
        actorId: user.uid,
        actorName: user.fullName,
        details: `Signed out ${user.username}`,
        nowMs,
      },
      db,
    );

    clearDownloadSessionCookie(req, res);
    res.json({ ok: true });
  };
}

export function createHeartbeatHandler() {
  return async (req: AuthenticatedRequest, res: Response) => {
    res.json({ ok: true, user: req.staffUser });
  };
}
