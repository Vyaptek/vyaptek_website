import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import type { Role, StaffUser } from '@shared/types';
import { auth, db } from '../lib/firebase';
import { apiFetch, setSessionExpiredHandler } from '../lib/api';
import { clearPendingDraft, peekPendingDraft } from './draftRecovery';
import { clearQueryCache } from '../lib/queryCache';

export interface AuthContextValue {
  user: StaffUser | null;
  loading: boolean;
  sessionNotice: string | null;
  login: (username: string, password: string) => Promise<{ redirectTo: string }>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ redirectTo: string }>;
  logout: () => Promise<void>;
  handleSessionExpired: () => void;
  clearSessionNotice: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function homePathForRole(role: Role): string {
  return role === 'admin' ? '/admin/team' : '/agenda';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<StaffUser | null>(null);
  const currentUidRef = useRef<string | null>(null);
  // Cached page data belongs to one signed-in user: drop it whenever that user changes
  // (sign-in, sign-out, session expiry), before any page of the next session renders.
  const setUser = useCallback((next: StaffUser | null) => {
    const nextUid = next?.uid ?? null;
    if (nextUid !== currentUidRef.current) {
      clearQueryCache();
      currentUidRef.current = nextUid;
    }
    setUserState(next);
  }, []);
  const [loading, setLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const lastHeartbeatRef = useRef<number>(0);
  const signingInRef = useRef(false);

  const handleSessionExpired = useCallback(() => {
    setUser(null);
    setSessionNotice('Your session expired. Please sign in again.');
    void signOut(auth).catch(() => {});
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(handleSessionExpired);
    return () => setSessionExpiredHandler(null);
  }, [handleSessionExpired]);

  // Restore signed-in session on mount if Firebase Auth still has a valid user.
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (signingInRef.current) return;
      if (!fbUser) {
        setUser(null);
        setLoading(false);
        return;
      }
      try {
        const snap = await getDoc(doc(db, 'users', fbUser.uid));
        if (!snap.exists()) {
          await signOut(auth);
          setUser(null);
        } else {
          const data = snap.data() as StaffUser;
          if (!data.active) {
            await signOut(auth);
            setUser(null);
          } else {
            setUser({ ...data, uid: snap.id });
          }
        }
      } catch {
        // Rules deny expired (>12h) or revoked sessions immediately
        await signOut(auth).catch(() => {});
        setUser(null);
      } finally {
        setLoading(false);
      }
    });
    return unsub;
  }, []);

  // AC-1.4: prevent browser Back button (bfcache) from showing portal data after sign-out.
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted && !auth.currentUser) {
        setUser(null);
      }
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  // Periodic activity heartbeat (at most once every 5 minutes on interaction).
  useEffect(() => {
    if (!user || user.mustChangePassword) return;
    const ping = () => {
      const now = Date.now();
      if (now - lastHeartbeatRef.current < 5 * 60 * 1000) return;
      lastHeartbeatRef.current = now;
      void apiFetch('/api/auth/heartbeat', { method: 'POST' }).catch(() => {});
    };
    window.addEventListener('pointerdown', ping, { passive: true });
    window.addEventListener('keydown', ping, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', ping);
      window.removeEventListener('keydown', ping);
    };
  }, [user]);

  const login = useCallback(async (username: string, password: string) => {
    signingInRef.current = true;
    try {
      const res = await apiFetch<{ customToken?: string; authEmail: string; user: StaffUser }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: { username, password },
          skipAuth: true,
          offlineMessage: 'No connection. Cannot sign in.',
        },
      );
      if (res.customToken) {
        await signInWithCustomToken(auth, res.customToken);
      } else {
        await signInWithEmailAndPassword(auth, res.authEmail, password);
      }
      setUser(res.user);
      setSessionNotice(null);
      lastHeartbeatRef.current = Date.now();

      if (res.user.mustChangePassword) {
        return { redirectTo: '/change-password' };
      }
      const draft = peekPendingDraft(res.user.uid);
      if (draft?.path) {
        return { redirectTo: draft.path };
      }
      return { redirectTo: homePathForRole(res.user.role) };
    } finally {
      signingInRef.current = false;
    }
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    signingInRef.current = true;
    try {
      const res = await apiFetch<{ customToken?: string; authEmail: string; user: StaffUser }>(
        '/api/auth/change-password',
        {
          method: 'POST',
          body: { currentPassword, newPassword },
        },
      );
      if (res.customToken) {
        await signInWithCustomToken(auth, res.customToken);
      } else {
        await signInWithEmailAndPassword(auth, res.authEmail, newPassword);
      }
      setUser(res.user);
      const draft = peekPendingDraft(res.user.uid);
      if (draft?.path) {
        return { redirectTo: draft.path };
      }
      return { redirectTo: homePathForRole(res.user.role) };
    } finally {
      signingInRef.current = false;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      if (auth.currentUser) {
        await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
      }
    } finally {
      clearPendingDraft();
      setUser(null);
      setSessionNotice(null);
      await signOut(auth).catch(() => {});
    }
  }, []);

  const clearSessionNotice = useCallback(() => setSessionNotice(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        sessionNotice,
        login,
        changePassword,
        logout,
        handleSessionExpired,
        clearSessionNotice,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
