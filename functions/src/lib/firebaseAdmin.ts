import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

if (getApps().length === 0) {
  initializeApp();
}

export const adminDb = getFirestore();
export const adminAuth = getAuth();

export type PasswordVerifier = (email: string, password: string) => Promise<boolean>;

export async function verifyFirebasePassword(email: string, password: string): Promise<boolean> {
  const emulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const apiKey = process.env.VYAPTEK_WEB_API_KEY || process.env.FIREBASE_WEB_API_KEY || 'fake-api-key';
  const url = emulatorHost
    ? `http://${emulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`
    : `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: false }),
  });

  return res.ok;
}

export function staffAuthEmail(uid: string): string {
  return `${uid}@staff.vyaptek.internal`;
}
