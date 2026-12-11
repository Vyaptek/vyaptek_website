# Tasks: Protected Installer Downloads (003)

**Spec:** [spec.md](./spec.md) · **Plan:** [plan.md](./plan.md)
**Order:** Dependency-ordered across Phases 0–5. Complete and verify each task before moving to dependent tasks.

---

## Phase 0: Shared Contracts, Rules, Indexes & Proxy Config

- [ ] Task: Extend `shared/types.ts` with Feature 003 installer catalog, ticket, and download log DTOs
  - Acceptance: `shared/types.ts` defines `InstallerProduct` (`'hms' | 'pms'`), `CatalogSourceStatus` (`'ok' | 'unavailable' | 'auth_error'`), `CatalogProductDto`, `CatalogResponseDto`, `DownloadTicketResponse`, and `DownloadLogEntry`
  - Verify: `npm run typecheck && npm --prefix portal run typecheck && npm --prefix functions run typecheck` pass
  - Files: `shared/types.ts`

- [ ] Task: Update `firestore.rules`, `firestore.indexes.json`, and `portal/vite.config.ts`
  - Acceptance: `firestore.rules` denies all client read/write on `installerCatalogInternal` and `downloadTickets`, and allows `read: if isAdmin(); write: if false;` on `downloadLogs`; `firestore.indexes.json` adds `downloadLogs` indexes; `portal/vite.config.ts` proxies `/dl` to `downloadStream` in `asia-southeast1`
  - Verify: `npm --prefix functions run test:rules` passes for Admin, Sales, Support, and unauthenticated rules checks
  - Files: `firestore.rules`, `firestore.indexes.json`, `portal/vite.config.ts`, `functions/src/rules.e2e.test.ts`

---

## Phase 1: GitHub Release Sync & Catalog API

- [ ] Task: Implement GitHub private releases client with release filtering, SHA-256 parsing, and error classification
  - Acceptance: Lists releases from `Vyaptek/hms_installer` and `Vyaptek/vyaptek-pms-installer`, skips `draft` and `prerelease` (`AC-3.2`), skips releases with no `.exe` asset (`AC-3.3`), parses `.sha256`/`.sha256.txt`/`SHA256SUMS` asset when present (`AC-1.3`) without computing checksums when absent, classifies `401`/`403` as `auth_error` and `5xx`/`429`/network errors as `unavailable`, and never exposes GitHub URLs or tokens
  - Verify: `npm --prefix functions test -- downloads/catalog` passes
  - Files: `functions/src/downloads/githubClient.ts`, `functions/src/downloads/catalog.test.ts`

- [ ] Task: Implement catalog sync service, 15-minute scheduler, and `GET /api/downloads/catalog`
  - Acceptance: Syncs into `installerCatalogInternal` while preserving last known version details on upstream failure; exports `syncInstallerCatalog` scheduled every 15 minutes (`asia-south1`, cleaning expired tickets > 1h old); `GET /api/downloads/catalog` returns sanitized `CatalogResponseDto` (`credentialInvalid` included only for `admin` role) and refreshes stale (> 15 min) or missing cache
  - Verify: `npm --prefix functions test -- downloads/catalog` passes
  - Files: `functions/src/downloads/catalogSync.ts`, `functions/src/downloads/catalog.test.ts`, `functions/src/index.ts`

---

## Phase 2: Download Ticket, Session Cookie & Streaming Proxy

- [ ] Task: Implement HMAC-signed download session cookie helper and clear cookie on logout
  - Acceptance: Signs/verifies `vyaptek_dl_session` (`uid`, `sessionVersion`, `issuedAtMs`) with timing-safe HMAC comparison, sets `Domain=.vyaptek.com` + `Secure` in production and host-only on localhost, and clears cookie in `POST /api/auth/logout`
  - Verify: `npm --prefix functions test -- downloads/stream` passes
  - Files: `functions/src/downloads/sessionCookie.ts`, `functions/src/auth/logout.ts`

- [ ] Task: Implement `POST /api/downloads/ticket` and `downloadStream` HTTP Cloud Function (`asia-southeast1`)
  - Acceptance: `POST /api/downloads/ticket` enforces active session + `downloadEnabled === true` (`403 "Downloads are not enabled for your account. Contact your admin"`), writes 10-min `downloadTickets/{id}`, sets `vyaptek_dl_session` cookie, and returns opaque ticket metadata; `downloadStream` (`region: 'asia-southeast1'`, `timeoutSeconds: 3600`, `memory: '512MiB'`) validates cookie + live Firestore user (`active`, `sessionVersion`, `< 12h` inactivity, `downloadEnabled`) + 10-min ticket, resolves GitHub `302` without forwarding PAT to `objects.githubusercontent.com`, pipes `200`/`206` (`Range` resume) byte-for-byte with original `Content-Disposition` filename, strips GitHub/CDN headers (`AC-2.1`), sends 0 bytes on any refusal (`AC-2.2`–`AC-2.5`), and logs once per ticket into `downloadLogs` (`AC-4.1`)
  - Verify: `npm --prefix functions test -- downloads/stream` passes against a local mock GitHub HTTP server
  - Files: `functions/src/downloads/ticket.ts`, `functions/src/downloads/stream.ts`, `functions/src/downloads/stream.test.ts`, `functions/src/index.ts`

---

## Phase 3: Portal Downloads Page & Navigation *(parallelizable with Phase 4)*

- [ ] Task: Add Downloads nav link and build `DownloadsPage`
  - Acceptance: `Shell.tsx` adds `Downloads` (`/downloads`) for all roles; `DownloadsPage` renders HMS and PMS cards (latest version, IST release date, file size, SHA-256 with copy button when present and omitted for HMS, `"No installer published yet"` if absent), shows `"Downloads are not enabled for your account. Contact your admin"` when `downloadEnabled === false`, displays outage/admin-credential banners with disabled buttons on source errors, handles `?status=expired`/`unavailable` query banners, and triggers browser download via `POST /api/downloads/ticket`
  - Verify: `npm --prefix portal test -- DownloadsPage` and `npm --prefix portal run build` pass
  - Files: `portal/src/pages/DownloadsPage.tsx`, `portal/src/pages/DownloadsPage.test.tsx`, `portal/src/components/Shell.tsx`, `portal/src/App.tsx`, `portal/src/styles/portal.css`

---

## Phase 4: Admin Download Log Page *(parallelizable with Phase 3)*

- [ ] Task: Add Admin Download Log nav link and build `DownloadLogPage`
  - Acceptance: `Shell.tsx` adds `Download Log` (`/admin/downloads`) for `admin` only; `App.tsx` lazy-loads `DownloadLogPage` inside `RequireRole roles={['admin']}` (`AC-4.3`); `DownloadLogPage` queries `downloadLogs` newest first and filters by user, product (`HMS`/`PMS`), and IST date range (`AC-4.2`) cleanly at `360px` width
  - Verify: `npm --prefix portal test -- DownloadLogPage` passes
  - Files: `portal/src/pages/admin/DownloadLogPage.tsx`, `portal/src/pages/admin/DownloadLogPage.test.tsx`, `portal/src/components/Shell.tsx`, `portal/src/App.tsx`

---

## Phase 5: E2E, Streaming Resume, Security & Accessibility Verification

- [ ] Task: Build Feature 003 Playwright E2E acceptance suite against Firebase Emulators and mock GitHub server
  - Acceptance: Automated E2E verifies `AC-1.1`–`AC-4.3` and all Error Scenarios (byte-for-byte download, `Range` resume, zero `github.com`/`githubusercontent.com`/repo/token leakage in DOM & network, unauthenticated URL -> `/login` with 0 bytes, deactivated user / `downloadEnabled` off / >10m expired ticket refused with 0 bytes, draft/no-exe skipped, outage/credential banners, Admin Download Log filtering & Sales/Support refusal, 5 concurrent stream requests, `< 2s` page load, `360px` layout & axe WCAG 2.1 AA)
  - Verify: Full test suite across root (`001`), `shared/`, `portal/`, `functions/`, Firestore rules, and Playwright portal E2E passes
  - Files: `portal/e2e/downloads.spec.ts`, `portal/e2e/a11y-layout.spec.ts`, `scripts/run-portal-e2e.sh`
