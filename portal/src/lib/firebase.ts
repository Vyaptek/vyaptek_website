import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
} from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'demo-api-key',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'demo-vyaptek-portal.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'demo-vyaptek-portal',
};

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);

// Explicitly use in-memory cache (no IndexedDB offline write queue) so offline saves fail visibly.
export const db = initializeFirestore(firebaseApp, {
  localCache: memoryLocalCache(),
});

const useEmulators =
  import.meta.env.VITE_USE_EMULATORS === 'true' ||
  (typeof window !== 'undefined' &&
    (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') &&
    import.meta.env.VITE_USE_EMULATORS !== 'false');

if (useEmulators && typeof window !== 'undefined') {
  const win = window as unknown as { __vyaptekEmulatorsConnected?: boolean };
  if (!win.__vyaptekEmulatorsConnected) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    win.__vyaptekEmulatorsConnected = true;
  }
}
