import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installStaleBuildReload } from './staleBuildReload';

function fakeWindow() {
  const target = new EventTarget();
  const store = new Map<string, string>();
  const reload = vi.fn();
  const win = {
    addEventListener: target.addEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
    sessionStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    },
    location: { reload },
  } as unknown as Window;
  return { win, reload };
}

const preloadError = () => new Event('vite:preloadError', { cancelable: true });

describe('installStaleBuildReload', () => {
  beforeEach(() => vi.useRealTimers());

  it('reloads once when a chunk from an old build fails to load', () => {
    const { win, reload } = fakeWindow();
    installStaleBuildReload(win);
    const ev = preloadError();
    win.dispatchEvent(ev);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(ev.defaultPrevented).toBe(true);
  });

  it('does not loop: a second failure right after the reload surfaces the error', () => {
    const { win, reload } = fakeWindow();
    installStaleBuildReload(win);
    win.dispatchEvent(preloadError());
    const second = preloadError();
    win.dispatchEvent(second);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(second.defaultPrevented).toBe(false);
  });
});
