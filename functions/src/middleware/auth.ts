import type { NextFunction, Request, Response } from 'express';
import { Timestamp } from 'firebase-admin/firestore';
import type { Role, StaffUser } from '../../../shared/types';
import { adminAuth, adminDb } from '../lib/firebaseAdmin';

export const SESSION_INACTIVITY_MS = 12 * 60 * 60 * 1000;
const ACTIVITY_TOUCH_INTERVAL_MS = 30 * 1000;

export interface AuthenticatedRequest extends Request {
  staffUser?: StaffUser;
}

export interface AuthMiddlewareDeps {
  verifyToken?: (token: string) => Promise<{ uid: string; sessionVersion?: number }>;
  db?: FirebaseFirestore.Firestore;
  now?: () => number;
}

export function createRequireAuth(
  options: { allowMustChangePassword?: boolean } = {},
  deps: AuthMiddlewareDeps = {},
) {
  const verifyToken =
    deps.verifyToken ??
    // No checkRevoked: sessionVersion vs the users doc (below) already enforces logout,
    // deactivation and password reset, and skips an extra Auth round trip per request.
    ((token: string) => adminAuth.verifyIdToken(token));
  const db = deps.db ?? adminDb;
  const now = deps.now ?? (() => Date.now());

  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ code: 'UNAUTHENTICATED', error: 'Sign in required' });
      return;
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ code: 'UNAUTHENTICATED', error: 'Sign in required' });
      return;
    }

    let decoded: { uid: string; sessionVersion?: number };
    try {
      decoded = await verifyToken(token);
    } catch {
      res.status(401).json({ code: 'SESSION_EXPIRED', error: 'Session expired. Please sign in again.' });
      return;
    }

    const snap = await db.collection('users').doc(decoded.uid).get();
    if (!snap.exists) {
      res.status(401).json({ code: 'UNAUTHENTICATED', error: 'Account not found' });
      return;
    }

    const data = snap.data() as StaffUser;
    if (!data.active) {
      res.status(403).json({
        code: 'ACCOUNT_INACTIVE',
        error: 'Your account is inactive. Contact your admin',
      });
      return;
    }

    if (decoded.sessionVersion !== data.sessionVersion) {
      res.status(401).json({
        code: 'SESSION_EXPIRED',
        error: 'Session expired. Please sign in again.',
      });
      return;
    }

    const currentMs = now();
    if (currentMs - data.lastActivityAtMs > SESSION_INACTIVITY_MS) {
      res.status(401).json({
        code: 'SESSION_EXPIRED',
        error: 'Session expired due to inactivity. Please sign in again.',
      });
      return;
    }

    if (data.mustChangePassword && !options.allowMustChangePassword) {
      res.status(403).json({
        code: 'PASSWORD_CHANGE_REQUIRED',
        error: 'Please set a new password before continuing.',
      });
      return;
    }

    if (currentMs - data.lastActivityAtMs >= ACTIVITY_TOUCH_INTERVAL_MS) {
      // Not awaited: the request doesn't need this write to finish. It still runs while the
      // handler does its own Firestore work, so it completes before the response goes out.
      void snap.ref
        .update({
          lastActivityAtMs: currentMs,
          lastActivityAt: Timestamp.fromMillis(currentMs),
        })
        .catch((err: unknown) => console.error('Failed to record session activity', err));
      data.lastActivityAtMs = currentMs;
    }

    req.staffUser = { ...data, uid: snap.id };
    next();
  };
}

export function requireRole(roles: Role[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const user = req.staffUser;
    if (!user || !roles.includes(user.role)) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Access refused' });
      return;
    }
    next();
  };
}
