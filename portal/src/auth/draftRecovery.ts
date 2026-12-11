const DRAFT_KEY = 'vyaptek_pending_draft';

export interface PendingDraft<T = Record<string, unknown>> {
  path: string;
  formId: string;
  uid: string;
  data: T;
  savedAtMs: number;
}

export function savePendingDraft<T>(draft: Omit<PendingDraft<T>, 'savedAtMs'>): void {
  try {
    sessionStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ ...draft, savedAtMs: Date.now() }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function peekPendingDraft<T = Record<string, unknown>>(
  uid: string,
): PendingDraft<T> | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingDraft<T>;
    if (!parsed || parsed.uid !== uid) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function consumePendingDraft<T = Record<string, unknown>>(
  formId: string,
  uid: string,
): T | null {
  const draft = peekPendingDraft<T>(uid);
  if (!draft || draft.formId !== formId) return null;
  clearPendingDraft();
  return draft.data;
}

export function clearPendingDraft(): void {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // Ignore
  }
}
