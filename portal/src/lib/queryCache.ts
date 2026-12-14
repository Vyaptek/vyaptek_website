import { useCallback, useRef } from 'react';

/**
 * In-memory stale-while-revalidate cache for page data.
 *
 * A revisited page renders its last result immediately, then refetches in the
 * background and swaps in fresh data. Memory only: a reload starts empty, and
 * clearQueryCache() runs on every sign-in, sign-out and session expiry so one
 * user's data is never shown to another.
 */
const cache = new Map<string, unknown>();
let generation = 0;

export function clearQueryCache(): void {
  cache.clear();
  generation += 1;
}

export function hasCachedQuery(key: string): boolean {
  return cache.has(key);
}

export type CachedLoad = <T>(
  key: string,
  fetcher: () => Promise<T>,
  apply: (value: T) => void,
  setLoading?: (loading: boolean) => void,
) => Promise<void>;

/**
 * Returns run(key, fetcher, apply, setLoading):
 * - cached value for `key`: apply it now and setLoading(false); otherwise setLoading(true)
 * - then fetch, store, and apply the fresh value, unless a newer run() from the same
 *   component has started since (e.g. the user picked another date), or the cache was
 *   cleared meanwhile (sign-out).
 * Fetch errors are thrown to the caller, which keeps its own error handling.
 */
export function useCachedLoad(): CachedLoad {
  const latestKey = useRef<string | null>(null);
  return useCallback<CachedLoad>(async (key, fetcher, apply, setLoading) => {
    latestKey.current = key;
    const startedGeneration = generation;
    if (cache.has(key)) {
      apply(cache.get(key) as Parameters<typeof apply>[0]);
      setLoading?.(false);
    } else {
      setLoading?.(true);
    }
    const fresh = await fetcher();
    if (startedGeneration !== generation) return;
    cache.set(key, fresh);
    if (latestKey.current === key) apply(fresh);
  }, []);
}
