# Implementation Plan: Protected Installer Downloads

**Spec:** [docs/specs/003-protected-installer-downloads/spec.md](./spec.md) (Approved 2026-12-07)
**Related:** [002-staff-portal-crm](../002-staff-portal-crm/spec.md) · [001-multi-product-site](../001-multi-product-site/spec.md)
**Created:** 2026-12-11

---

## Context

Feature 002 established the Staff Portal (`portal.vyaptek.com` on Firebase Hosting + Cloud Functions v2 in `asia-south1`), Firestore user/session/role enforcement, and the `downloadEnabled` per-user toggle (default `true`) in `users/{uid}` and `UsersPage`. Feature 003 builds on that foundation so signed-in staff (`admin`, `sales`, `support`) with `downloadEnabled === true` can download the latest HMS (`Vyaptek/hms_installer`) and PMS (`Vyaptek/vyaptek-pms-installer`) Windows installers through the portal without exposing GitHub URLs, repository names, PATs, or unauthenticated/reusable links, while supporting 300+ MB files, HTTP `Range` resume, and an Admin-only Download Log.

---

## Architectural Decisions & Platform Constraints

### 1. Delivering 300+ MB Installers with Resume on Firebase (Solving the Hosting 32 MB / 60s Limit)

Firebase Hosting `/api/**` rewrites to Cloud Functions enforce a **32 MB response body cap** and **60-second request timeout**, which would reject or truncate a 300+ MB installer (which takes ~4 minutes at 10 Mbit/s).

To stay strictly on Feature 002's Firebase platform while meeting `NFR Performance` (no throughput cap, 300 MB in < 5 min on 10 Mbit/s, >= 5 concurrent downloads) and `AC-1.4` (browser & download-manager `Range` resume):

- **Dedicated `downloadStream` Cloud Function (2nd gen / Cloud Run) bypassing Hosting proxy:**
  - Export a separate HTTP function `downloadStream` (`region: 'asia-southeast1'`, `timeoutSeconds: 3600`, `memory: '512MiB'`, `concurrency: 20`, `maxInstances: 10`), while keeping `api`, Firestore, and `syncInstallerCatalog` in `asia-south1`.
  - Over HTTPS, Cloud Run's Google Front End negotiates HTTP/2 and supports **streaming responses of unlimited size** (chunked Node `Readable` -> `res` piping with backpressure, zero buffering in RAM or `/tmp`) and up to 60 minutes per request.
  - **Custom subdomain (`dl.portal.vyaptek.com`) mapped directly to the `downloadStream` Cloud Run service** (configurable via `VITE_DOWNLOAD_BASE_URL`; in local Vite dev proxied at `/dl`, and in Firebase Emulator targeted on `http://localhost:5001/.../downloadStream`). Because `asia-southeast1` supports native Cloud Run custom domain mappings at **\$0/month** (avoiding the ~\$18/month Load Balancer required in `asia-south1`), sharing `.vyaptek.com` with `portal.vyaptek.com` makes the download cookie **first-party** at zero fixed cost while bypassing Firebase Hosting's 32 MB / 60s proxy limit.
- **Two-step Ticket + First-Party `HttpOnly` Session Cookie Flow:**
  1. User clicks **Download** on `/downloads` -> Portal calls `POST /api/downloads/ticket` (via Hosting `/api/**` with `Authorization: Bearer <idToken>`).
  2. Server validates active session, `downloadEnabled === true`, and catalog availability; creates an opaque random 256-bit ticket in `downloadTickets/{ticketId}` (`expiresAtMs = now + 10 min`, `logged: false`, bound to `uid`, `sessionVersion`, `product`, `version`, `fileName`); sets `vyaptek_dl_session` (`HttpOnly; Secure; SameSite=Lax; Path=/; Domain=.vyaptek.com` in prod, host-only on `localhost`); and returns `{ downloadUrl, fileName, version, expiresAtMs }`.
  3. Portal starts native browser download to `downloadUrl` (`${DOWNLOAD_BASE_URL}/download?ticket=${ticketId}`).
  4. On `GET /download?ticket=...`, `downloadStream` validates:
     - `vyaptek_dl_session` HMAC signature -> extracts `{ uid, sessionVersion }`
     - Live Firestore `users/{uid}`: `active === true`, `mustChangePassword === false`, `sessionVersion` matches, `now - lastActivityAtMs <= 12h`, `downloadEnabled === true`
     - Live Firestore `downloadTickets/{ticketId}`: exists, `ticket.uid === uid`, `ticket.sessionVersion === user.sessionVersion`, `now <= ticket.expiresAtMs` (10 min)
  5. **Refusal behavior (0 file bytes sent):**
     - Missing/invalid/expired/deactivated session -> for browser navigation (`Accept` contains `text/html`), `302` redirect to `${PORTAL_BASE_URL}/login` (`AC-2.2`, `AC-2.3`); otherwise `401` JSON.
     - `downloadEnabled === false` -> `403` HTML/JSON with `"Downloads are not enabled for your account. Contact your admin"` (`AC-2.5`).
     - Expired ticket (> 10 min) -> `410` HTML/JSON / redirect to `${PORTAL_BASE_URL}/downloads?status=expired` telling user to restart from Downloads (`AC-2.4`).

### 2. Private GitHub Asset Streaming, `Range` Resume & Sanitization (`AC-1.2`, `AC-1.4`, `AC-2.1`)

- **Backend-only GitHub Asset Fetch:**
  - Read `GITHUB_INSTALLER_TOKEN` from **Firebase Secret Manager** (`defineSecret('GITHUB_INSTALLER_TOKEN')`) — fine-grained PAT with **read-only `Contents`** scoped strictly to `Vyaptek/hms_installer` and `Vyaptek/vyaptek-pms-installer` (`FR-2`, `NFR Security`).
  - `downloadStream` calls `GET https://api.github.com/repos/Vyaptek/{repo}/releases/assets/{assetId}` with `Authorization: Bearer <token>`, `Accept: application/octet-stream`, and `redirect: 'manual'`.
  - GitHub responds with `302 Location: https://objects.githubusercontent.com/...` (short-lived signed storage URL).
  - Server fetches that signed URL **without** sending `Authorization`, forwarding the client's `Range` header if present (`Range: bytes=start-end`).
- **Response Headers & Byte-for-Byte Integrity:**
  - Wait for upstream `200` or `206` before sending any headers (`NFR Reliability`). If upstream fails (`401`/`403`/`404`/`5xx`/network error), send `503` (or redirect to `/downloads?status=unavailable`) with **0 file bytes sent**.
  - Forward `200 OK` or `206 Partial Content`, `Content-Length`, `Content-Range` (on `206`), `Accept-Ranges: bytes`, `Content-Type: application/octet-stream`, `Content-Disposition: attachment; filename="<originalAssetName>"`, and `Cache-Control: private, no-store`.
  - **Strict sanitization (`AC-2.1`):** Never forward `Location`, `Link`, `x-github-*`, `x-amz-*`, `x-ms-*`, or any GitHub/repo string to the browser. Pipe the binary stream directly without altering any byte (`AC-1.2`).
  - **Mid-stream behavior on connection drop or session expiry:**
    - In-flight stream completes even if the 12h session / 10m ticket crosses expiry mid-transfer (`Error Scenarios`).
    - On resume (`Range: bytes=...`), `downloadStream` re-validates session + 10m ticket before serving `206 Partial Content`.
    - If upstream drops mid-stream, `res.destroy()` aborts the socket so the browser does not mark a truncated file complete (`NFR Reliability`).

### 3. Catalog Sync, 30-Minute Freshness & Checksum Handling (`AC-1.3`, `AC-1.5`, `AC-3.1`–`AC-3.3`)

- **Two Collections (Public-safe Metadata vs Server-only Source Mapping):**
  - `installerCatalogInternal/{product}` (`hms` | `pms`) + `installerCatalogInternal/_meta`: **deny all client read/write** in `firestore.rules`. Stores `repo`, `assetId`, `version`, `tagName`, `publishedAtMs`, `fileName`, `fileSizeBytes`, `sha256`, `sourceStatus` (`'ok' | 'unavailable' | 'auth_error'`), `lastCheckedAtMs`, `lastSuccessAtMs`.
  - Portal reads catalog **only** through `GET /api/downloads/catalog` (authenticated Cloud Function), which projects a strictly sanitized DTO (`product`, `displayName`, `version`, `releaseDateIst`, `publishedAtMs`, `fileName`, `fileSizeBytes`, `sha256`, `available`) and never leaks repo names, GitHub URLs, or asset URLs.
- **Freshness <= 30 min + Fast Page Load (<= 2s):**
  - Scheduled Cloud Function `syncInstallerCatalog` (`onSchedule` every **15 minutes**, `region: 'asia-south1'`, `secrets: [githubTokenSecret]`) refreshes both products.
  - `GET /api/downloads/catalog` returns cached Firestore data immediately (< 100 ms); if cache is missing or older than 15 minutes, it runs a bounded refresh (or background/awaited initial sync on cold DB) so releases always appear within 30 minutes (`AC-3.1`).
- **Release Selection Rules:**
  - Query `/repos/Vyaptek/{repo}/releases?per_page=20` (ordered newest first).
  - Filter out `draft === true` and `prerelease === true` (`AC-3.2`).
  - Select the first release containing at least one `.exe` asset (`AC-3.3`). If none exists, store `available: false` (`"No installer published yet"`).
  - Checksum (`AC-1.3`): look for a `.sha256` / `.sha256.txt` / `SHA256SUMS` asset in that same release; if present, fetch its small text body and extract the 64-hex SHA-256 digest matching the `.exe` (or standalone digest). If absent (as with HMS today), store `sha256: null` and **never** compute a hash on the portal.
- **Error Reporting:**
  - If GitHub returns `401` / `403` (bad/expired credentials): keep last known version/details in catalog, set `sourceStatus = 'auth_error'`. `GET /api/downloads/catalog` flags `unavailable: true` to all users (`"Downloads are temporarily unavailable. Try again in a few minutes"` + disabled buttons) and additionally sends `credentialInvalid: true` **only when `req.staffUser.role === 'admin'`** (`"Installer source credential is invalid"`).
  - If GitHub is down or rate-limited (`5xx` / timeout / `429`): keep last known versions, set `sourceStatus = 'unavailable'`, show `"Downloads are temporarily unavailable. Try again in a few minutes"` and disable Download buttons.

### 4. Download Log (`AC-4.1`–`AC-4.3`)

- **Collection `downloadLogs/{logId}`:**
  - Fields: `uid`, `username`, `userFullName`, `role`, `product` (`'hms' | 'pms'`), `version`, `fileName`, `downloadedAtMs`, `downloadedAt` (Timestamp).
  - `firestore.rules`: `allow read: if isAdmin(); allow write: if false;` (`AC-4.3`).
  - `firestore.indexes.json`: `(downloadedAtMs DESC)`, `(uid ASC, downloadedAtMs DESC)`, `(product ASC, downloadedAtMs DESC)`, `(uid ASC, product ASC, downloadedAtMs DESC)`.
- **Exactly-once Logging on Download Start (`AC-4.1`):**
  - Inside `downloadStream`, once upstream responds `200` or `206` (download actually begins), atomically run a Firestore transaction on `downloadTickets/{ticketId}`: if `ticket.logged === false`, set `logged: true` and write a new `downloadLogs` document. Resuming the same download with `Range` within the 10-minute ticket window does not duplicate log rows.
- **Cleanup of Expired Tickets:**
  - Scheduled `syncInstallerCatalog` (every 15 min) also deletes `downloadTickets` older than 1 hour so the collection stays tiny.

---

## Major Components & Dependencies

```mermaid
flowchart LR
  P0["Phase 0: Shared Types, Secret Config & Rules/Indexes"] --> P1["Phase 1: GitHub Release Sync & Catalog API"]
  P0 --> P2["Phase 2: Download Ticket, Session Cookie & Streaming Proxy"]
  P1 --> P2
  P2 --> P3["Phase 3: Portal Downloads Page & Nav"]
  P2 --> P4["Phase 4: Admin Download Log Page"]
  P3 --> P5["Phase 5: E2E, Stream/Resume, Security & Perf Verification"]
  P4 --> P5
```

| Component | Location | Responsibility | Depends on |
|---|---|---|---|
| Shared Types & Rules | `shared/types.ts`, `firestore.rules`, `firestore.indexes.json`, `portal/vite.config.ts` | `InstallerProduct`, `CatalogProductDto`, `DownloadTicketResponse`, `DownloadLogEntry`, `downloadLogs` rules & composite indexes | Feature 002 |
| GitHub Sync & Catalog | `functions/src/downloads/githubClient.ts`, `functions/src/downloads/catalogSync.ts` | Fetch/filter releases (`!draft`, `!prerelease`, `.exe`), parse `.sha256`, handle errors, 15m scheduler, `GET /api/downloads/catalog` | Phase 0 |
| Ticket & Streaming Delivery | `functions/src/downloads/sessionCookie.ts`, `functions/src/downloads/stream.ts`, `functions/src/index.ts` | `POST /api/downloads/ticket`, cookie signing/clear on logout, `downloadStream` HTTP function with `Range` `206` & exactly-once `downloadLogs` write | Phase 0, Phase 1 |
| Portal Downloads UI | `portal/src/pages/DownloadsPage.tsx`, `portal/src/components/Shell.tsx`, `portal/src/App.tsx` | Staff Downloads nav item (all roles), HMS/PMS cards, checksum copy, disabled/unavailable/auth-error banners, Download button | Phase 1, Phase 2 |
| Admin Download Log UI | `portal/src/pages/admin/DownloadLogPage.tsx`, `portal/src/components/Shell.tsx`, `portal/src/App.tsx` | Admin-only nav item + route, filters (user, product, IST date range), newest-first table/cards (`360px` mobile-safe) | Phase 2 |
| E2E & Verification Harness | `functions/src/downloads/*.test.ts`, `portal/e2e/downloads.spec.ts` | Local mock GitHub release server (serving 200/206 + `sha256` + failure modes), Playwright tests covering all ACs & NFR checks | Phase 3, Phase 4 |

### Parallel vs. Sequential Execution

- **Must be sequential:** Phase 0 (shared DTOs/rules) -> Phase 1 & Phase 2 core backend -> Phase 3 & Phase 4 frontend -> Phase 5 integration & E2E.
- **Can run in parallel:**
  - Inside **Phase 1 & Phase 2**: `githubClient` / `catalogSync` (Phase 1) and `sessionCookie` / `ticket` / `downloadLogs` schema (Phase 2) can be developed in parallel once `shared/types.ts` is ready.
  - **Phase 3 (`DownloadsPage`)** and **Phase 4 (`DownloadLogPage`)** are independent React pages and can be built in parallel after Phase 2 APIs are defined.

---

## Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| **Firebase Hosting rewrite truncates or times out > 32 MB / > 60s downloads** | Breaks 300 MB installers (`NFR Performance`) | Route `downloadStream` directly to Cloud Run (`timeoutSeconds: 3600`, custom domain `dl.portal.vyaptek.com`), never through Hosting `/api/**`. |
| **Third-party cookie blocking prevents `vyaptek_dl_session` from reaching `downloadStream`** | Breaks native browser downloads & `AC-2.2` | Map `dl.portal.vyaptek.com` to `downloadStream` so both `portal.vyaptek.com` and `dl.portal.vyaptek.com` share `.vyaptek.com` (`SameSite=Lax; HttpOnly; Secure`). In local emulator, run both on `localhost` (`:5050` / `:5001` or Vite `/dl` proxy). |
| **GitHub PAT forwarded to `objects.githubusercontent.com` signed URL** | Causes 400/401 from Azure/S3 blob storage | Use `redirect: 'manual'` on the `api.github.com` asset call, read `Location`, then fetch the signed URL **without** the `Authorization` header. |
| **GitHub URL, repo name, or PAT leaks in HTML/JSON/headers/redirects** | Violates `AC-2.1` | Store GitHub `assetId` / `repo` only in `installerCatalogInternal` (deny all client access); expose sanitized DTOs; strip upstream headers on `downloadStream`; add an explicit Playwright network/DOM scan asserting none of `github.com`, `githubusercontent.com`, `hms_installer`, `vyaptek-pms-installer`, or tokens appear anywhere. |
| **Multiple `Range` requests on resume create duplicate Download Log rows** | Pollutes `AC-4.1` log | Atomically flip `ticket.logged` from `false` -> `true` inside a Firestore transaction when upstream `200`/`206` begins streaming. |
| **Cloud Run memory spike under 5+ concurrent 300 MB downloads** | OOM crash on `downloadStream` | Stream directly using Node `Readable.fromWeb(upstreamRes.body)` piped with `stream.pipeline` (no full-file buffering); allocate `512MiB` and `concurrency: 20`. |
| **Deactivated user or disabled `downloadEnabled` uses an already-issued ticket** | Violates `AC-2.3`, `AC-2.5` | `downloadStream` reads `users/{uid}` from Firestore on every request (and every `Range` resume), checking `active`, `sessionVersion`, `lastActivityAtMs + 12h`, and `downloadEnabled`. |

---

## Phased Implementation Plan

### Phase 0: Shared Contracts, Rules, Indexes & Secret Configuration

**Implements:** Shared schema & security baseline | **Satisfies:** Foundation for `FR-1`, `FR-2`, `FR-3`
**Files:** `shared/types.ts`, `firestore.rules`, `firestore.indexes.json`, `functions/src/index.ts`, `portal/vite.config.ts`

- [ ] Extend `shared/types.ts` with `InstallerProduct` (`'hms' | 'pms'`), `CatalogProductDto`, `CatalogResponseDto`, `DownloadTicketResponse`, and `DownloadLogEntry`.
- [ ] Update `firestore.rules`: deny all client read/write on `installerCatalogInternal/{doc}` and `downloadTickets/{id}`; allow `read: if isAdmin()` and `write: if false` on `downloadLogs/{id}`.
- [ ] Update `firestore.indexes.json` with `downloadLogs` composite indexes (`downloadedAtMs DESC`, `uid + downloadedAtMs DESC`, `product + downloadedAtMs DESC`, `uid + product + downloadedAtMs DESC`).
- [ ] Configure Vite dev proxy `/dl` -> emulator `downloadStream` in `portal/vite.config.ts`.

**Verification Checkpoint 0:**
- `npm run typecheck` passes across root, `portal/`, and `functions/`.
- `@firebase/rules-unit-testing` confirms non-admins cannot read `downloadLogs` and no client can read/write `installerCatalogInternal` or `downloadTickets`.

---

### Phase 1: GitHub Release Sync & Catalog API

**Implements:** `FR-1`, `NFR Reliability`, Error Scenarios | **Satisfies:** `AC-1.1`, `AC-1.3`, `AC-1.5`, `AC-3.1`–`AC-3.3`
**Files:** `functions/src/downloads/githubClient.ts`, `functions/src/downloads/catalogSync.ts`, `functions/src/downloads/catalog.test.ts`, `functions/src/index.ts`

- [ ] Build `githubClient.ts` (injectable `fetch` + `GITHUB_INSTALLER_TOKEN` secret, plus configurable base URL env var `GITHUB_API_BASE_URL` for local mock testing):
  - `fetchLatestInstallerRelease(repo)`: lists releases, ignores `draft`/`prerelease` (`AC-3.2`), finds newest release with `.exe` asset (`AC-3.3`).
  - Fetches matching `.sha256` / `.sha256.txt` / `SHA256SUMS*` asset text if present and parses 64-hex digest (`AC-1.3`); returns `null` if absent.
  - Classifies errors: `401`/`403` bad credentials -> `'auth_error'`; `5xx`/`429`/network -> `'unavailable'`.
- [ ] Build `catalogSync.ts`:
  - Refreshes `hms` (`Vyaptek/hms_installer`) and `pms` (`Vyaptek/vyaptek-pms-installer`) into `installerCatalogInternal`.
  - Preserves last known release metadata when source is `'unavailable'` or `'auth_error'` (`NFR Reliability`).
  - Export scheduled Cloud Function `syncInstallerCatalog` (`every 15 minutes`, `asia-south1`) that also prunes expired `downloadTickets` (> 1h old).
- [ ] Implement `GET /api/downloads/catalog` (authenticated via `authMw`):
  - If catalog missing or stale (> 15 min), refreshes (with short timeout so `< 2s` NFR holds).
  - Returns `{ downloadEnabled, sourceStatus, credentialInvalid (admin only), products: [hms, pms] }` with zero repo/GitHub strings (`AC-2.1`).

**Verification Checkpoint 1:**
- `functions` Vitest suite verifies: draft/pre-release skipped, release without `.exe` skipped, PMS `.sha256` parsed, HMS `null` checksum preserved, `401` credential error flagged only to Admin while retaining last known versions, and zero `github.com`/`repo` strings in API output.

---

### Phase 2: Download Ticket, Session Cookie & Streaming Proxy

**Implements:** `FR-2`, `FR-3`, `NFR Performance`, `NFR Security` | **Satisfies:** `AC-1.2`, `AC-1.4`, `AC-2.1`–`AC-2.5`, `AC-4.1`
**Files:** `functions/src/downloads/sessionCookie.ts`, `functions/src/downloads/ticket.ts`, `functions/src/downloads/stream.ts`, `functions/src/downloads/stream.test.ts`, `functions/src/auth/logout.ts`, `functions/src/index.ts`

- [ ] Build `sessionCookie.ts`: HMAC-SHA256 signed `vyaptek_dl_session` (`uid`, `sessionVersion`, `issuedAtMs`) using `DOWNLOAD_SIGNING_SECRET`; clear cookie on `POST /api/auth/logout`.
- [ ] Implement `POST /api/downloads/ticket` (`authMw`):
  - Rejects `downloadEnabled === false` with `403` `"Downloads are not enabled for your account. Contact your admin"` (`AC-2.5`).
  - Verifies product has an available installer; creates `downloadTickets/{randomId}` (`expiresAtMs = now + 10 * 60 * 1000`, `logged: false`).
  - Sets `vyaptek_dl_session` cookie (`HttpOnly; SameSite=Lax; Secure` when HTTPS; `Domain=.vyaptek.com` on `*.vyaptek.com`).
  - Returns `{ downloadUrl, fileName, version, expiresAtMs }`.
- [ ] Implement `downloadStream` HTTP Cloud Function (`region: 'asia-southeast1'`, `timeoutSeconds: 3600`, `memory: '512MiB'`, `concurrency: 20`):
  - Validates `vyaptek_dl_session` cookie + Firestore `users/{uid}` (`active`, `!mustChangePassword`, `sessionVersion`, `< 12h` inactivity, `downloadEnabled`) + `downloadTickets/{ticketId}` (`uid`, `sessionVersion`, `<= 10m` expiry).
  - Resolves GitHub asset `302` redirect on server (never forwarding PAT to `objects.githubusercontent.com`), forwards client `Range` header, waits for upstream `200`/`206` before writing response headers.
  - On first `200`/`206`, atomically sets `ticket.logged = true` and writes `downloadLogs` (`uid`, `username`, `userFullName`, `role`, `product`, `version`, `fileName`, `downloadedAtMs`).
  - Pipes stream byte-for-byte with `Content-Disposition: attachment; filename="..."`, `Accept-Ranges: bytes`, `Content-Length`, `Content-Range`, stripping all GitHub/CDN headers.

**Verification Checkpoint 2:**
- `functions` integration tests against a local mock GitHub HTTP server verify: byte-for-byte binary equality, `Range: bytes=1024-` returning `206 Content-Range`, missing cookie redirected to `/login` with 0 bytes, deactivated user & `downloadEnabled: false` refused with 0 bytes, >10m ticket refused with 0 bytes, `downloadLogs` written once across resume requests, and no GitHub headers/URLs in response.

---

### Phase 3: Portal Downloads Page & Navigation *(parallelizable with Phase 4)*

**Implements:** `FR-1`, `FR-2` UI | **Satisfies:** `AC-1.1`–`AC-1.5`, `AC-2.4`, `AC-2.5`, `AC-2.6` (already in `UsersPage`)
**Files:** `portal/src/pages/DownloadsPage.tsx`, `portal/src/pages/DownloadsPage.test.tsx`, `portal/src/components/Shell.tsx`, `portal/src/App.tsx`

- [ ] Add `{ to: '/downloads', label: 'Downloads', ... }` to `Shell.tsx` for all roles (`sales`, `support`, `admin`).
- [ ] Wire `/downloads` route in `App.tsx` under `RequireAuth` -> `ShellOutlet`.
- [ ] Build `DownloadsPage.tsx`:
  - If `downloadEnabled === false`: display `"Downloads are not enabled for your account. Contact your admin"` and hide/disable download actions (`AC-2.5`).
  - Show warning banners for `unavailable` (`"Downloads are temporarily unavailable. Try again in a few minutes"`) and Admin-only `credentialInvalid` (`"Installer source credential is invalid"`), disabling Download buttons while still displaying last known versions.
  - Render one card each for **HMS** and **PMS**: product name, latest version, release date (IST), file size (human-readable MB), SHA-256 checksum with copy button when present (omitted for HMS) (`AC-1.3`), or `"No installer published yet"` if none (`Error Scenarios`).
  - Clicking Download calls `POST /api/downloads/ticket` and triggers browser download (`<a href={downloadUrl} download={fileName}>`), handling `403`/`503`/expired-query states cleanly at `360px` mobile width.

**Verification Checkpoint 3:**
- `portal` Vitest tests verify rendering for enabled/disabled download access, HMS (no checksum) vs PMS (with checksum), unavailable/admin-credential-error banners, and ticket download trigger.

---

### Phase 4: Admin Download Log Page *(parallelizable with Phase 3)*

**Implements:** `FR-3` UI | **Satisfies:** `AC-4.1`, `AC-4.2`, `AC-4.3`
**Files:** `portal/src/pages/admin/DownloadLogPage.tsx`, `portal/src/pages/admin/DownloadLogPage.test.tsx`, `portal/src/components/Shell.tsx`, `portal/src/App.tsx`

- [ ] Add `{ to: '/admin/downloads', label: 'Download Log', ... }` to `Shell.tsx` under `user.role === 'admin'` only.
- [ ] Lazy-load `DownloadLogPage` at `/admin/downloads` inside `<RequireRole roles={['admin']} />` in `App.tsx` (`AC-4.3`).
- [ ] Build `DownloadLogPage.tsx`:
  - Queries `downloadLogs` ordered by `downloadedAtMs desc` (`limit(200)` with Load more / date & user/product filters) plus `/api/admin/users` for user filter dropdown.
  - Filters: User, Product (`All` / `HMS` / `PMS`), Date range (`from` / `to` IST) (`AC-4.2`).
  - Displays Date/Time (IST), User, Role, Product, Version, File Name cleanly on both desktop and `360px` mobile viewport.

**Verification Checkpoint 4:**
- `portal` Vitest tests verify Admin filtering by user, product, and IST date range (newest first) and confirm Sales/Support visiting `/admin/downloads` see Access Refused.

---

### Phase 5: End-to-End, Streaming Performance & Security Verification

**Implements:** Full acceptance & NFR verification | **Satisfies:** All ACs (`AC-1.1`–`AC-4.3`), `NFR Performance`, `NFR Security`, `NFR Reliability`
**Files:** `portal/e2e/downloads.spec.ts`, `scripts/run-portal-e2e.sh`

- [ ] Spin up a local mock GitHub Releases HTTP server in Playwright E2E harness serving realistic `.exe` payloads (supporting `Range: bytes=...` `206`), `.sha256` for PMS, no checksum for HMS, draft/prerelease/no-exe releases, and toggling `401`/`503` error modes.
- [ ] E2E verify all acceptance criteria against Firebase Emulators:
  - `AC-1.1`–`AC-1.5`: HMS/PMS single latest entry, byte-for-byte filename & content match, checksum present/absent, interrupted partial `Range` resume.
  - `AC-2.1`–`AC-2.6`: Inspect full DOM + all Playwright requests/responses/redirects for zero occurrences of `github.com`, `githubusercontent.com`, `hms_installer`, `vyaptek-pms-installer`, or PAT; unauthenticated copied URL redirects to `/login` with 0 bytes; deactivated user & disabled `downloadEnabled` & >10m expired ticket all refused with 0 bytes; new user defaults `downloadEnabled: true`.
  - `AC-3.1`–`AC-3.3`: Draft/prerelease/no-exe skipped; newly published release appears after catalog refresh.
  - `AC-4.1`–`AC-4.3`: Download log recorded on start, filtered by Admin, refused for Sales/Support.
- [ ] Performance & concurrency check: stream a large test file (e.g. 100 MB synthetic payload in local harness) across 5 concurrent requests verifying zero errors, constant memory, and `< 2s` Downloads page load.
- [ ] Accessibility & 360px layout check on `/downloads` and `/admin/downloads`, plus Feature 001 & 002 regression run (`npm run typecheck && npm test && npm run test:e2e`).

---

## Quickstart & Deployment Notes (Post-Implementation)

1. Provision Firebase Secrets (`GITHUB_INSTALLER_TOKEN` fine-grained read-only PAT for `Vyaptek/hms_installer` & `Vyaptek/vyaptek-pms-installer`; `DOWNLOAD_SIGNING_SECRET` random 32+ byte secret).
2. Map `dl.portal.vyaptek.com` in Cloud Run Domain Mapping (`asia-southeast1`, \$0/month native mapping) to the `downloadStream` service and set `VITE_DOWNLOAD_BASE_URL=https://dl.portal.vyaptek.com` in the portal production build.
3. Deploy Firestore rules/indexes, Cloud Functions (`api`, `downloadStream`, `syncInstallerCatalog`), and Portal Hosting.

---

## Spec Coverage Matrix

| Spec Item | Covered in Phase |
|---|---|
| Story 1 (`AC-1.1`–`AC-1.5`) | Phase 1, Phase 2, Phase 3, Phase 5 |
| Story 2 (`AC-2.1`–`AC-2.6`) | Feature 002 (`AC-2.6`), Phase 2, Phase 3, Phase 5 |
| Story 3 (`AC-3.1`–`AC-3.3`) | Phase 1, Phase 5 |
| Story 4 (`AC-4.1`–`AC-4.3`) | Phase 0, Phase 2, Phase 4, Phase 5 |
| `FR-1` Download catalogue | Phase 1, Phase 3 |
| `FR-2` Protected delivery | Phase 2, Phase 3 |
| `FR-3` Download log | Phase 0, Phase 2, Phase 4 |
| `NFR Performance` (300 MB, 5 concurrent, <= 2s load) | Phase 1, Phase 2, Phase 5 |
| `NFR Security` (secret rotation, session/ticket expiry) | Phase 1, Phase 2, Phase 5 |
| `NFR Reliability` & Error Scenarios | Phase 1, Phase 2, Phase 3, Phase 5 |
