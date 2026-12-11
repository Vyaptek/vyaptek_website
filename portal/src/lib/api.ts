import { auth } from './firebase';

export class OfflineError extends Error {
  constructor(message = 'No connection. Your changes have not been saved.') {
    super(message);
    this.name = 'OfflineError';
  }
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let sessionExpiredHandler: (() => void) | null = null;

export function setSessionExpiredHandler(fn: (() => void) | null): void {
  sessionExpiredHandler = fn;
}

export interface ApiFetchOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  skipAuth?: boolean;
  offlineMessage?: string;
}

export async function apiFetch<T>(path: string, opts: ApiFetchOptions = {}): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new OfflineError(opts.offlineMessage);
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (!opts.skipAuth && auth.currentUser) {
    const token = await auth.currentUser.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new OfflineError(opts.offlineMessage);
  }

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
  };

  if (!res.ok) {
    if (
      !opts.skipAuth &&
      (res.status === 401 ||
        payload.code === 'SESSION_EXPIRED' ||
        payload.code === 'ACCOUNT_INACTIVE')
    ) {
      sessionExpiredHandler?.();
    }
    throw new ApiError(res.status, payload.error ?? 'Request failed', payload.code);
  }

  return payload as T;
}

export function isOfflineError(err: unknown): boolean {
  if (err instanceof OfflineError) return true;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code);
    return code === 'unavailable' || code === 'network-request-failed';
  }
  return false;
}
