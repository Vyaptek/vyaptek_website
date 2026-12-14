/**
 * A tab opened before a deploy still runs the previous build. When it navigates to a
 * lazily loaded page, that build's chunk no longer exists on the server and the page
 * would render blank. Vite reports this as `vite:preloadError`: reload once to pick up
 * the current build. A timestamp in sessionStorage prevents a reload loop if the
 * failure is something else (e.g. offline).
 */
const KEY = 'vyaptek:stale-build-reload-at';
const MIN_INTERVAL_MS = 30_000;

export function installStaleBuildReload(win: Window = window): void {
  win.addEventListener('vite:preloadError', (event) => {
    const last = Number(win.sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < MIN_INTERVAL_MS) return; // already tried: let the error surface
    win.sessionStorage.setItem(KEY, String(Date.now()));
    event.preventDefault();
    win.location.reload();
  });
}
