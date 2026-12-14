import { collection, getDocs } from 'firebase/firestore';
import type { StaffUser } from '@shared/types';
import { db } from './firebase';

/**
 * Admin-only: reads staff users directly from Firestore (allowed by firestore.rules
 * for admins) instead of going through the `api` Cloud Function. Same shape and
 * ordering as GET /api/admin/users.
 */
export async function listStaffUsers(): Promise<{ users: StaffUser[] }> {
  const snap = await getDocs(collection(db, 'users'));
  const users = snap.docs
    .map((d): StaffUser => {
      const data = d.data() as Partial<StaffUser>;
      return {
        uid: d.id,
        username: data.username ?? '',
        usernameLower: data.usernameLower ?? '',
        fullName: data.fullName ?? '',
        mobile: data.mobile ?? '',
        role: data.role as StaffUser['role'],
        active: Boolean(data.active),
        mustChangePassword: Boolean(data.mustChangePassword),
        downloadEnabled: data.downloadEnabled ?? true,
        sessionVersion: data.sessionVersion ?? 0,
        lastActivityAtMs: data.lastActivityAtMs ?? 0,
        createdAtMs: data.createdAtMs ?? 0,
        updatedAtMs: data.updatedAtMs ?? 0,
      };
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
  return { users };
}
