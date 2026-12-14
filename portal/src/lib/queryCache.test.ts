import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { clearQueryCache, hasCachedQuery, useCachedLoad } from './queryCache';

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('useCachedLoad', () => {
  beforeEach(() => clearQueryCache());

  it('first load: shows loading, then applies and caches the result', async () => {
    const { result } = renderHook(() => useCachedLoad());
    const apply = vi.fn();
    const setLoading = vi.fn();

    await result.current('k', async () => 'fresh', apply, setLoading);

    expect(setLoading).toHaveBeenCalledWith(true);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith('fresh');
    expect(hasCachedQuery('k')).toBe(true);
  });

  it('revisit: applies the cached value immediately without loading, then the fresh one', async () => {
    const { result } = renderHook(() => useCachedLoad());
    await result.current('k', async () => 'v1', vi.fn());

    const apply = vi.fn();
    const setLoading = vi.fn();
    const gate = deferred<string>();
    const run = result.current('k', () => gate.promise, apply, setLoading);

    // Before the network answers, the cached value is already shown.
    expect(apply).toHaveBeenCalledWith('v1');
    expect(setLoading).toHaveBeenCalledWith(false);
    expect(setLoading).not.toHaveBeenCalledWith(true);

    gate.resolve('v2');
    await run;
    expect(apply).toHaveBeenLastCalledWith('v2');
  });

  it('a slower, older request does not overwrite a newer one (e.g. switching dates)', async () => {
    const { result } = renderHook(() => useCachedLoad());
    const apply = vi.fn();
    const slowA = deferred<string>();

    const runA = result.current('date-A', () => slowA.promise, apply);
    await result.current('date-B', async () => 'B', apply);
    slowA.resolve('A');
    await runA;

    expect(apply).toHaveBeenLastCalledWith('B');
    expect(apply).not.toHaveBeenCalledWith('A');
    // A's result is still cached for when the user goes back to date A.
    expect(hasCachedQuery('date-A')).toBe(true);
  });

  it('results that arrive after a sign-out are neither cached nor shown', async () => {
    const { result } = renderHook(() => useCachedLoad());
    const apply = vi.fn();
    const gate = deferred<string>();

    const run = result.current('k', () => gate.promise, apply);
    clearQueryCache();
    gate.resolve('previous user data');
    await run;

    expect(apply).not.toHaveBeenCalled();
    expect(hasCachedQuery('k')).toBe(false);
  });

  it('fetch errors propagate to the caller and leave the cache untouched', async () => {
    const { result } = renderHook(() => useCachedLoad());
    await result.current('k', async () => 'good', vi.fn());

    await expect(
      result.current('k', async () => {
        throw new Error('offline');
      }, vi.fn()),
    ).rejects.toThrow('offline');
    expect(hasCachedQuery('k')).toBe(true);
  });
});
