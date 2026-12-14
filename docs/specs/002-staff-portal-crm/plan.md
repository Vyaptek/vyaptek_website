# Implementation Plan: Staff Portal and Sales CRM

**Spec:** [docs/specs/002-staff-portal-crm/spec.md](./spec.md) (Approved 2026-12-07)
**Related:** [001-multi-product-site](../001-multi-product-site/spec.md) · [003-protected-installer-downloads](../003-protected-installer-downloads/spec.md)
**Created:** 2026-12-11

---

## Context

Feature 001 established the public multi-product website (`www.vyaptek.com`, React + Vite MPA on GitHub Pages) with HMS and PMS product pages and a demo enquiry form backed by FormSubmit. Feature 002 adds an authenticated **Staff Portal and Sales CRM** on Firebase for Admin, Sales, and Support staff, and connects the website's enquiry form so every accepted enquiry becomes an unassigned lead within 1 minute. It also establishes the authentication, role, and `downloadEnabled` user foundation that Feature 003 will build on.

---

## Architectural Decisions & Global Constraints

1. **Hosting split (`www.vyaptek.com` + `portal.vyaptek.com`):**
   - **Public site** stays on GitHub Pages (`www.vyaptek.com`, built from root `src/` -> `dist/`). Only two minimal changes touch the public site: adding a small `"Staff sign-in"` link in `src/components/Footer.tsx` (`FR-7`) and routing `src/lib/enquiry.ts` through the portal's public enquiry endpoint (`FR-6`). This keeps the public bundle fast, preserves `e2e/privacy.spec.ts` isolation, and avoids shipping Firebase SDKs to public visitors.
   - **Staff Portal** lives in `portal/` (React + TypeScript + Vite SPA) and deploys to **Firebase Hosting** at `portal.vyaptek.com` (via custom domain CNAME), with SPA fallback (`** -> /index.html`), `Cache-Control: no-store` on HTML shell, and same-origin `/api/**` rewrites to **Cloud Functions (2nd gen)**.
2. **Firebase Region (`asia-south1`):**
   - Deploy Firestore, Cloud Functions, and Cloud Tasks in `asia-south1` (Mumbai) to keep latency low for Indian field staff on 4G (`NFR Performance`: <= 2s load, <= 1s p95 save).
   - **Amended 2026-12-14:** the production Firestore database had been created in `nam5` (US) by mistake, so every Firestore call from India (and from the `asia-south1` functions) crossed continents (~300 ms each). The `(default)` database was exported (`functions/scripts/firestore-backup.ts` plus a managed export to `gs://vyaptek-hospitalityos-firestore-backups`), deleted, recreated in `asia-south1` (free tier retained, delete protection on) and re-imported with all 41 documents verified. `api`, `syncInstallerCatalog` and `retryEnquiryTask` run in `asia-south1`; `downloadStream` stays in `asia-southeast1` (see feature 003). Handlers commit record + history + audit log writes as one batch or transaction, and admin pages read directly from Firestore.
3. **Server-Mediated Auth & Strict 12h Inactivity / Immediate Revocation:**
   - Firebase Auth stores non-recoverable password hashes (`scrypt`). All sign-in, sign-out, password change, and user administration pass through `/api/auth/**` and `/api/admin/users/**` Cloud Functions.
   - `users/{uid}` tracks `active`, `mustChangePassword`, `failedLoginAttempts`, `lockedUntil`, `lastActivityAt`, and `sessionVersion` (mirrored into Firebase Auth custom claims).
   - Firestore Security Rules validate `active == true`, `mustChangePassword == false`, `request.auth.token.sessionVersion == userDoc.sessionVersion`, and `request.time < userDoc.lastActivityAt + duration.value(12, 'h')`. Deactivation, password reset, or 12 hours of inactivity breaks access immediately at the data layer (`AC-1.5`, `AC-2.3`, `AC-2.5`).
4. **Explicit Offline Detection (No Silent Queuing):**
   - Initialize Firestore with `memoryLocalCache()` (do **not** enable IndexedDB offline write persistence). When offline, writes fail immediately rather than queuing silently, allowing the UI to display `"No connection. Your lead has not been saved."` and preserve form state (`Error Scenarios`).
5. **IST Timezone (`Asia/Kolkata`, UTC+05:30):**
   - All calendar dates (`YYYY-MM-DD`), agenda times (`HH:mm`), Overdue checks, and "today" boundaries are computed in IST via shared pure helpers, independent of device timezone (`FR-4`).
6. **Design System & Mobile Target:**
   - Reuse Feature 001's CSS custom property palette (`#0F766E` primary accent, `#0F172A` ink, `#F8FAFC` canvas, `#FFFFFF` surface, `#E2E8F0` border, `Inter` font), WCAG 2.1 AA contrast, >= 44×44 px touch targets, and zero horizontal scroll at `360 px` width (`FR-7`).
   - Browser `alert`, `confirm`, and `prompt` are forbidden; use accessible `<dialog>` modals (including typed confirmation for lead deletion).
7. **Spec 003 Forward Compatibility:**
   - Include `downloadEnabled: boolean` (default `true`) on `users/{uid}` and expose its toggle in the Admin Users UI/API when convenient or keep the schema field ready so Feature 003 plugs in without a user migration.

---

## Major Components & Dependencies

```mermaid
flowchart LR
  P0["Phase 0: Workspace & Emulators"] --> P1["Phase 1: IST Lib, Rules & Auth API"]
  P1 --> P2["Phase 2: Portal Shell, Auth UI & Footer Link"]
  P2 --> P3["Phase 3: Admin Staff Accounts"]
  P2 --> P4["Phase 4: Sales Leads & Pipeline"]
  P3 --> P4
  P4 --> P5["Phase 5: Sales & Support Agenda"]
  P4 --> P6["Phase 6: Admin Assignment, Team & Audit"]
  P5 --> P6
  P4 --> P7["Phase 7: Website Enquiry Intake"]
  P6 --> P8["Phase 8: Scale, A11y & E2E Verification"]
  P7 --> P8
```

| Component | Location | Responsibility | Depends on |
|---|---|---|---|
| Workspace & Emulator Harness | `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `portal/`, `functions/` | Build, lint, typecheck, Vitest, Rules unit tests, Playwright against emulators | — |
| Shared Domain & IST Helpers | `shared/` (imported by `portal/` and `functions/`) | Types, enums, validation, IST date/time math | Phase 0 |
| Auth, Session & Audit Backend | `functions/src/auth/`, `functions/src/audit/`, `firestore.rules` | Username login, 5-attempt lockout, 12h timeout, temp password, bootstrap admin, audit log | Phase 0, Shared |
| Portal Shell & Auth UI | `portal/src/app/`, `portal/src/auth/`, `src/components/Footer.tsx` | Design tokens, 360px responsive nav, Sign-in, Force password change, session/offline guards | Auth Backend |
| Admin User Management | `functions/src/admin/users.ts`, `portal/src/pages/admin/UsersPage.tsx` | Create/deactivate/reset staff, last-admin guard, orphan lead/agenda count | Auth Backend, Portal Shell |
| Leads & Pipeline | `functions/src/leads/`, `portal/src/pages/leads/` | Add/edit/filter leads, duplicate mobile check, immutable history, Lost reason, release request | Auth Backend, Portal Shell |
| Day Agenda (Sales & Support) | `functions/src/agenda/`, `portal/src/pages/agenda/` | IST day view, derived Overdue + earlier overdue banner, Done outcome -> lead history | Leads, Portal Shell |
| Admin CRM, Team & Audit Views | `functions/src/admin/`, `portal/src/pages/admin/` | All Leads, bulk/single assign with version conflict guard, release decisions, lead delete, Team overview, Audit viewer/purge | Users, Leads, Agenda |
| Website Enquiry Pipeline | `functions/src/enquiry/`, `src/lib/enquiry.ts` | `publicEnquiry` HTTP function, 5/10m rate limit, 24h mobile dedup, email + 24h Cloud Tasks retry | Leads |

### Parallel vs. Sequential Execution

- **Must be sequential:** Phase 0 -> Phase 1 -> Phase 2 (every feature needs auth, session guards, and shell). Phase 4 (Leads) must precede Phase 5 (Sales Agenda links to leads) and Phase 7 (Enquiries create leads).
- **Can run in parallel:**
  - Inside **Phase 1**: Firestore Rules + Indexes alongside Cloud Functions Auth/Audit handlers.
  - After **Phase 2**: **Phase 3 (Admin Users)** and **Phase 4 (Sales Leads)** can be built in parallel.
  - Inside **Phase 5**: **Sales Agenda UI** and **Support Agenda UI** can be built in parallel once the shared `AgendaItem` component/API exists.
  - After **Phase 4**: **Phase 7 (Website Enquiry Intake)** can be built in parallel with **Phase 5/6**.

---

## Data Model & Security Rules Summary

### Firestore Collections

| Collection | Key Fields | Access Rules (Client SDK) |
|---|---|---|
| `usernames/{usernameLower}` | `uid`, `username` | Deny all client access (Cloud Functions only) |
| `users/{uid}` | `username`, `usernameLower`, `fullName`, `mobile`, `role` (`admin`\|`sales`\|`support`), `active`, `mustChangePassword`, `failedLoginAttempts`, `lockedUntil`, `lastActivityAt`, `sessionVersion`, `downloadEnabled`, `createdAt` | Read: own doc, or Admin reads all. Write: deny all client writes (Cloud Functions only) |
| `leads/{leadId}` | `businessName`, `contactName`, `mobile`, `email`, `city`, `address`, `product`, `source`, `leadDate` (`YYYY-MM-DD`), `status`, `lostReason`, `lostReasonText`, `ownerId`, `ownerName`, `releaseRequested`, `releaseRequestReason`, `releaseDecision`, `version`, `lastModifiedByName`, `createdBy`, `createdAt`, `updatedAt` | Read: Admin reads all; Sales reads only `ownerId == auth.uid`; Support denied. Write: via Cloud Functions or validated owner writes (using Cloud Functions for creates/updates/status/assignments ensures atomic history + concurrency `version` + `agendaItems.leadStatus` sync!) |
| `leads/{leadId}/history/{entryId}` | `type`, `message`, `actorId`, `actorName`, `createdAt`, `meta` | Read: Admin, or Sales if parent lead `ownerId == auth.uid`. Write: immutable (`update`/`delete` denied for everyone) |
| `agendaItems/{itemId}` | `kind` (`sales`\|`support`), `ownerId`, `ownerName`, `date` (`YYYY-MM-DD`), `startTime` (`HH:mm`), `startAtUtc`, `durationMinutes`, `type`, `location`, `notes`, `state` (`Pending`\|`Done`\|`Cancelled`), `outcome`, `leadId`, `leadBusinessName`, `leadContactMobile`, `leadStatus`, `customerName`, `product`, `contactMobile`, `createdByAdmin`, `updatedByAdmin`, `createdAt`, `updatedAt` | Read: Admin reads all; Sales/Support read only `ownerId == auth.uid`. Write: Cloud Functions handle mutations so Done/Reschedule/Cancel atomically append to lead history and Admin edits stamp `createdByAdmin`/`updatedByAdmin` |
| `auditLogs/{logId}` | `action`, `actorId`, `actorName`, `targetUserId`, `targetName`, `details`, `createdAt` | Read: Admin only. Write/Delete: Cloud Functions only |
| `rateLimits/{ipHash}` | `timestamps: Timestamp[]` | Deny all client access (Cloud Functions only) |

> **Architectural note on mutations:** Routing lead and agenda mutations through Cloud Functions (while reading directly from Firestore SDK for live lists/queries) guarantees atomic history entries, `version` optimistic locking, lead-to-agenda status sync, `Overdue`/`future` boundary checks in IST, and strict FR-1 enforcement without duplicating complex transaction logic in client code.

---

## Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| **Firebase Auth ID tokens last 1h & refresh automatically**, bypassing 12h inactivity or instant deactivation | Violates `AC-1.5`, `AC-2.3` | Enforce `sessionVersion`, `active`, `mustChangePassword`, and `lastActivityAt + 12h` in **both** Firestore Security Rules and every Cloud Function middleware; client pings `/api/auth/heartbeat` at most every 5 min on active interaction (never if already expired). |
| **Firestore offline persistence silently queues writes** instead of failing | Violates Offline Error Scenario | Explicitly configure `initializeFirestore(app, { localCache: memoryLocalCache() })`. Check `navigator.onLine` and catch network errors to show `"No connection. Your lead has not been saved."` while keeping form state. |
| **Form data lost on 12h session expiry** | Violates Session Expiry Error Scenario | Wrap save handlers: on `401` / `SESSION_EXPIRED` / `permission-denied`, serialize current form draft + target route into `sessionStorage` (`vyaptek_pending_draft`), redirect to `/login?reason=expired`, and restore draft automatically after re-auth (if same user signs back in; discard on different user or explicit Sign out). |
| **Browser Back button exposes cached portal views after Sign out** | Violates `AC-1.4` | Send `Cache-Control: no-store` for `portal.vyaptek.com` HTML, clear all in-memory state on sign-out, listen to `window` `pageshow` (`e.persisted`) to re-check auth and immediately redirect to `/login` (`replace: true`) before rendering protected content. |
| **Public enquiry fails if Firestore is down or FormSubmit is blocked** | Violates `AC-9.2`, Error Scenario | `publicEnquiry` Cloud Function writes to Firestore first; if Firestore throws, it enqueues a **Cloud Tasks** retry (up to 24h) and still sends the email notification tagged `"Not added to CRM"`. If the Cloud Function itself is unreachable (5xx/network, NOT 400/429), `src/lib/enquiry.ts` falls back to FormSubmit directly with a `"Not added to CRM"` note. |
| **Two admins reassign the same lead simultaneously** | Violates Concurrency Error Scenario | Include `expectedVersion` in assign/edit requests; Cloud Function checks `lead.version === expectedVersion` inside `runTransaction` and returns `409` with `"This lead was just changed by <name>. Reload to see the latest"`. |
| **4G mobile performance with 2,000 leads / 10,000 agenda items** | Violates `NFR Performance` | Use `asia-south1`, composite Firestore indexes, paginated queries (50 leads/page), single-day agenda queries, and `React.lazy` route splitting for Admin pages. |

---

## Phased Implementation Plan

### Phase 0: Workspace, Firebase Setup & Test Harness

**Implements:** Project scaffolding, emulators, and CI test runners | **Satisfies:** Baseline for all FRs/NFRs
**Files:** `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `package.json`, `portal/package.json`, `portal/vite.config.ts`, `portal/tsconfig.json`, `portal/index.html`, `functions/package.json`, `functions/tsconfig.json`, `shared/`, `playwright.portal.config.ts`

- [ ] Initialize `portal/` (Vite + React 19 + TypeScript + `lucide-react` + `firebase` modular SDK + Vitest + Testing Library) and `functions/` (Firebase Functions v2, TypeScript, `firebase-admin`, Vitest).
- [ ] Create `shared/` with shared TypeScript domain types (`Role`, `ProductInterest`, `LeadSource`, `LeadStatus`, `LostReason`, `AgendaItemType`, `AgendaState`, `AuditAction`), validation helpers, and IST date/time module (`shared/ist.ts`).
- [ ] Configure `firebase.json` for Hosting (`portal/dist`, SPA rewrite, `/api/**` rewrite to Cloud Functions, `Cache-Control: no-store` on `index.html`), Firestore (`asia-south1`), Functions (`asia-south1`), and Emulators (Auth :9099, Firestore :8080, Functions :5001, Hosting :5000).
- [ ] Create placeholder `firestore.rules` (deny-all default) and `firestore.indexes.json`.
- [ ] Configure unit tests for `shared/`, `portal/`, and `functions/`, plus `@firebase/rules-unit-testing` harness and `playwright.portal.config.ts`.

**Verification Checkpoint 0:**
- `npm run typecheck` passes across root, `portal/`, and `functions/`.
- `firebase emulators:exec` boots Auth, Firestore, Functions, and Hosting cleanly and runs a smoke rules test.

---

### Phase 1: Auth, Session, Lockout, Audit Backend & Security Rules

**Implements:** FR-1, FR-2, NFR Security | **Satisfies:** AC-1.1, AC-1.3, AC-1.4, AC-1.5, AC-1.6, AC-1.7, AC-2.7, Error Scenario (session expiry)
**Files:** `functions/src/middleware/auth.ts`, `functions/src/auth/login.ts`, `functions/src/auth/logout.ts`, `functions/src/auth/changePassword.ts`, `functions/src/auth/heartbeat.ts`, `functions/src/audit/logger.ts`, `functions/scripts/bootstrap-admin.ts`, `firestore.rules`

- [ ] Implement `functions/src/audit/logger.ts` helper to write immutable `auditLogs` entries (`actorId`, `actorName`, `action`, `targetUserId`, `targetName`, `details`, `createdAt`).
- [ ] Implement `POST /api/auth/login`:
  - Look up `usernames/{usernameLower}` -> `uid`.
  - Check `lockedUntil > now` -> return `429 "Too many attempts. Try again in 15 minutes"` + log `auth.locked`.
  - Check `!active` -> return `403 "Your account is inactive. Contact your admin"` + log `auth.failed`.
  - Verify password via Firebase Auth REST `accounts:signInWithPassword`; on failure increment `failedLoginAttempts`, set `lockedUntil = now + 15 min` on 5th consecutive failure (so 6th attempt within 15 min is rejected with `429` even if password is correct per `AC-1.3`), log `auth.failed`.
  - On success: reset failure count, increment `sessionVersion`, set `lastActivityAt = now`, mint custom token with `{ role, active: true, sessionVersion, mustChangePassword }`, log `auth.login`.
- [ ] Implement `functions/src/middleware/auth.ts` (`requireAuth`, `requireRole`): verifies Bearer ID token, reads `users/{uid}`, checks `active === true`, `token.sessionVersion === user.sessionVersion`, `!mustChangePassword` (except on `/change-password` & `/logout`), and `now - lastActivityAt <= 12 hours`; updates `lastActivityAt` when valid.
- [ ] Implement `POST /api/auth/change-password`: verifies current password, enforces `>= 8` characters (`AC-1.6`), updates Firebase Auth password (invalidating temporary password per `AC-1.1`), sets `mustChangePassword = false`, increments `sessionVersion`, mints fresh custom token, logs `auth.password_changed`.
- [ ] Implement `POST /api/auth/logout` (increments `sessionVersion`, revokes refresh tokens, logs `auth.logout`) and `POST /api/auth/heartbeat` (checks `< 12h` inactivity without reviving expired sessions, updates `lastActivityAt`).
- [ ] Implement full `firestore.rules` enforcing: authenticated + active + matching `sessionVersion` + `!mustChangePassword` + `< 12h` inactivity + strict role & `ownerId` isolation (`FR-1`).
- [ ] Implement idempotent `functions/scripts/bootstrap-admin.ts` (`FR-2`: creates single initial Admin with `mustChangePassword: true` only when zero active admins exist).

**Verification Checkpoint 1:**
- `functions` Vitest suite passes: 5 wrong attempts -> 6th blocked even with right password for 15 min; temp password rejected after change; 12h inactivity rejected; deactivated user rejected immediately.
- `@firebase/rules-unit-testing` suite proves Sales cannot read another Sales user's leads/agenda, Support cannot read any leads, and expired/deactivated tokens are denied by Firestore.

---

### Phase 2: Portal Shell, Design Language & Auth UI

**Implements:** FR-1, FR-2, FR-7 | **Satisfies:** AC-1.1–AC-1.7, public footer link
**Files:** `portal/src/styles/tokens.css`, `portal/src/styles/portal.css`, `portal/src/lib/firebase.ts`, `portal/src/lib/api.ts`, `portal/src/auth/AuthContext.tsx`, `portal/src/auth/draftRecovery.ts`, `portal/src/components/Shell.tsx`, `portal/src/components/ConfirmDialog.tsx`, `portal/src/pages/LoginPage.tsx`, `portal/src/pages/ChangePasswordPage.tsx`, `portal/src/pages/AccountPage.tsx`, `src/components/Footer.tsx`

- [ ] Copy/sync Feature 001's CSS custom properties into `portal/src/styles/tokens.css` (HMS teal `#0F766E` primary portal palette, WCAG AA contrast, 44×44 px min hit areas, no sideways scroll at `360 px`).
- [ ] Initialize Firebase client with `initializeFirestore(app, { localCache: memoryLocalCache() })` (no offline write persistence).
- [ ] Build `portal/src/lib/api.ts` wrapper: checks `navigator.onLine`, attaches Firebase ID token, maps network failures to `OfflineError` (`"No connection. Your ... has not been saved."`), and maps `401` / `SESSION_EXPIRED` to an auth-expiry callback that saves active form drafts in `sessionStorage` and redirects to `/login?reason=expired`.
- [ ] Build `AuthContext` + route guards (`ProtectedRoute`, `RoleRoute`):
  - Redirects unauthenticated visitors on any portal URL to `/login` (`AC-1.7`).
  - Forces `mustChangePassword` users onto `/change-password` before any portal page renders (`AC-1.1`).
  - Redirects by role on login (`AC-1.2`): Sales -> `/agenda`, Support -> `/agenda`, Admin -> `/admin/team`.
  - Handles `pageshow` (`event.persisted`) and clears memory state on Sign out so browser Back button never reveals portal data (`AC-1.4`).
- [ ] Build responsive mobile-first `Shell` (bottom/drawer nav on 360px phone, sidebar/top nav on desktop) showing only role-permitted links, plus `/account` (change password `AC-1.6`).
- [ ] Add subtle `"Staff sign-in"` link in `src/components/Footer.tsx` pointing to `import.meta.env.VITE_PORTAL_URL ?? 'https://portal.vyaptek.com'` (`FR-7`). Verify `e2e/privacy.spec.ts` and `e2e/routes.spec.ts` on public site still pass.

**Verification Checkpoint 2:**
- `portal` Vitest suite passes for `AuthContext`, draft recovery on session expiry, and `360 px` navigation rendering.
- Public site `npm test && npm run test:e2e` continues to pass with the footer link added.

---

### Phase 3: Admin Staff Account Management *(parallelizable with Phase 4)*

**Implements:** FR-1, FR-2 | **Satisfies:** AC-2.1–AC-2.7
**Files:** `functions/src/admin/users.ts`, `portal/src/pages/admin/UsersPage.tsx`, `portal/src/components/admin/UserFormDialog.tsx`

- [ ] Implement Admin-only Cloud Functions:
  - `GET /api/admin/users` — list all users (active + inactive), non-admin callers get `403` (`AC-2.7`).
  - `POST /api/admin/users` — validate `fullName`, unique `username` (`"Username already taken"` per `AC-2.2`), 10-digit `mobile`, `role`, `tempPassword.length >= 8`; create Firebase Auth user + `users/{uid}` (`mustChangePassword: true`, `downloadEnabled: true`) + `usernames/{usernameLower}` in transaction; log `user.created` (`AC-2.1`).
  - `POST /api/admin/users/:uid/deactivate` — guard against self-deactivation or last active admin (`"At least one active admin is required"` per `AC-2.6`); count open leads and future Pending agenda items; move owned leads to `ownerId = null` (Unassigned) while keeping future Pending agenda items for Admin reassignment (`FR-5`, `AC-2.4`); set `active: false`, `disabled: true`, `revokeRefreshTokens`, increment `sessionVersion`; log `user.deactivated`; return counts to display to Admin.
  - `POST /api/admin/users/:uid/reactivate` — re-enable account + log `user.reactivated`.
  - `POST /api/admin/users/:uid/role` — guard against removing Admin from last active admin (`AC-2.6`).
  - `POST /api/admin/users/:uid/reset-password` — validate `>= 8` chars, update Auth password, set `mustChangePassword: true`, increment `sessionVersion`, `revokeRefreshTokens`, log `user.password_reset` (`AC-2.5`).
- [ ] Build `UsersPage.tsx` (Admin only): user table/cards, Create User dialog, Reset Password dialog, Deactivate confirmation showing impact counts afterwards, and `downloadEnabled` toggle/badge ready for Feature 003.

**Verification Checkpoint 3:**
- `functions` tests verify duplicate username, last-admin guard, deactivation lead/agenda counts, and immediate session invalidation.
- `portal` component tests verify `UsersPage` + `AC-2.7` redirect for Sales/Support.

---

### Phase 4: Sales Leads & Pipeline *(parallelizable with Phase 3)*

**Implements:** FR-1, FR-3, FR-5 (release request), NFR Reliability | **Satisfies:** AC-3.1–AC-3.5, AC-4.1–AC-4.8, Error Scenarios (offline, session expiry)
**Files:** `functions/src/leads/leads.ts`, `portal/src/pages/leads/MyLeadsPage.tsx`, `portal/src/pages/leads/LeadFormPage.tsx`, `portal/src/pages/leads/LeadDetailPage.tsx`

- [ ] Implement Cloud Functions for Leads (`requireRole(['sales', 'admin'])`):
  - `POST /api/leads/check-duplicate` — returns `{ exists, ownerLabel }` for a 10-digit mobile without leaking any other lead fields (`AC-3.3`, `FR-1`).
  - `POST /api/leads` — validates required fields (`businessName`, `contactName`, 10-digit `mobile`, `product`) and `leadDate` (past or `<= todayIst + 30 days` per `AC-3.2`), defaults `status: 'New'`, `source: chosen || 'Field visit'`, `ownerId: caller.uid` (for Sales) or chosen/null (for Admin), writes lead + initial `created` history entry.
  - `PATCH /api/leads/:id` — enforces ownership (`ownerId === caller.uid` for Sales, any for Admin) and `expectedVersion` (`409` on conflict); handles status changes (requiring `lostReason` + text if `Other` for `Lost` per `AC-4.5`), updates `leadStatus` on linked `agendaItems` when status changes (for Won/Lost agenda badge), and writes `status_change` / `edited` history.
  - `POST /api/leads/:id/notes` — appends immutable `note` entry to `leads/{id}/history` (`AC-4.6`).
  - `POST /api/leads/:id/release-request` — Sales only on own lead; requires reason; sets `releaseRequested: true` without unassigning (`AC-4.7`, `AC-4.8`), appends history.
- [ ] Build mobile-first (360px) `MyLeadsPage.tsx`:
  - Direct Firestore query scoped to `ownerId == uid` (`AC-4.1`), paginated (50/page) with filters (`leadDate` range, `status`, `product`) and search (`businessName` / `mobile` client/prefix filter) (`AC-4.3`).
- [ ] Build `LeadFormPage.tsx`: field-level validation (`AC-3.4`), duplicate mobile warning dialog with Cancel / Save anyway (`AC-3.3`), optional email/city/address/notes (`AC-3.5`), offline error banner keeping form inputs (`"No connection. Your lead has not been saved."`), and session-expiry draft restoration.
- [ ] Build `LeadDetailPage.tsx`: full details, status picker with Lost-reason modal (`AC-4.4`, `AC-4.5`), append-only history timeline newest-first (`AC-4.6`), Request Release modal (`AC-4.7`), and no unassign/reassign button for Sales (`AC-4.8`). Accessing another owner's lead ID shows Access Refused with zero lead data (`AC-4.2`).

**Verification Checkpoint 4:**
- `functions` tests verify ownership enforcement, Lost reason enforcement, duplicate mobile privacy, immutable history, and release request flow.
- `portal` tests verify field validation, duplicate modal, offline error keeping form state, and draft recovery on session expiry.

---

### Phase 5: Sales & Support Day Agenda

**Implements:** FR-1, FR-4 | **Satisfies:** AC-5.1–AC-5.7, AC-6.1–AC-6.3, Error Scenario (lead marked Won/Lost)
**Files:** `functions/src/agenda/agenda.ts`, `portal/src/pages/agenda/MyAgendaPage.tsx`, `portal/src/components/agenda/AgendaList.tsx`, `portal/src/components/agenda/AgendaFormDialog.tsx`, `portal/src/components/agenda/DoneOutcomeDialog.tsx`

- [ ] Implement Cloud Functions for Agenda:
  - `POST /api/agenda` — for Sales: requires `leadId` owned by `ownerId` (`AC-5.7`), type in `Meeting | Call | Demo | Follow-up`; for Support: requires `customerName` and `product` (`HMS | PMS`), type in `Installation | Training | Visit | Call` (`AC-6.1`). Computes `startAtUtc` from IST `date` + `startTime`. Stamps `createdByAdmin` when caller is Admin (`AC-8.3`).
  - `PATCH /api/agenda/:id` — reschedule or edit; enforces owner (or Admin); appends `agenda_rescheduled` to linked lead's history (`AC-5.6`) and stamps `updatedByAdmin` if Admin.
  - `POST /api/agenda/:id/done` — sets `state: 'Done'`, stores `outcome`, appends `agenda_outcome` to linked lead's history for Sales (`AC-5.4`) or on item for Support (`AC-6.2`).
  - `POST /api/agenda/:id/cancel` — sets `state: 'Cancelled'`, appends `agenda_cancelled` to linked lead's history (`AC-5.6`).
- [ ] Build `MyAgendaPage.tsx` (360px phone-first):
  - IST date switcher (Prev / Next / Date picker, default Today IST) (`AC-5.3`).
  - Today's view shows an **"Overdue from earlier days"** section at the top (`state == 'Pending' && date < todayIst`) (`AC-5.5`), followed by the selected day's items in `startTime` order (`AC-5.2`).
  - Derives `Overdue` badge in UI whenever `state === 'Pending' && startAtUtc < now` (`FR-4`).
  - Displays lead's current status badge (including `Won` / `Lost`) next to Sales items (`Error Scenarios`).
  - Support users see Support form fields (no lead picker) and are blocked from all `/leads` routes (`AC-6.3`).

**Verification Checkpoint 5:**
- `functions` + `portal` tests verify Sales lead-ownership check on agenda creation, Support isolation from leads, derived Overdue logic in IST, Done outcome writing to lead history, and Reschedule/Cancel history logging.

---

### Phase 6: Admin Lead Assignment, Team Agenda & Audit Log

**Implements:** FR-1, FR-3, FR-5, NFR Security | **Satisfies:** AC-7.1–AC-7.8, AC-8.1–AC-8.4, Error Scenario (concurrent reassignment)
**Files:** `functions/src/admin/leads.ts`, `functions/src/admin/team.ts`, `functions/src/admin/audit.ts`, `portal/src/pages/admin/AllLeadsPage.tsx`, `portal/src/pages/admin/ReleaseRequestsPage.tsx`, `portal/src/pages/admin/TeamPage.tsx`, `portal/src/pages/admin/PersonAgendaPage.tsx`, `portal/src/pages/admin/AuditLogPage.tsx`

- [ ] Implement Admin Lead & Assignment Cloud Functions:
  - `POST /api/admin/leads/assign` — supports single or bulk `leadIds` (`AC-7.2`, `AC-7.4`), target `salesUserId | null`, and `expectedVersion` (on single assign). Verifies target is an active Sales user (`AC-7.5`). Inside `runTransaction`: checks `version`, moves all `Pending` `agendaItems` with `startAtUtc > now` to `newOwnerId` (leaving `Done`, `Cancelled`, and past items with original owner per `AC-7.3` & `FR-5`), appends lead history, increments `version`, writes `auditLogs`. Returns `409` with `"This lead was just changed by <name>. Reload to see the latest"` on version mismatch.
  - `POST /api/admin/leads/:id/release-decision` — `approve` (to Unassigned or selected active Sales user, moving future Pending items) or `decline` (clears `releaseRequested`, sets `releaseDecision: 'declined'`) + history + `auditLogs` (`AC-7.7`).
  - `DELETE /api/admin/leads/:id` — requires `confirmBusinessName === lead.businessName` (`AC-7.8`); permanently deletes lead, history subcollection, and linked `agendaItems`, and writes `lead.deleted` audit log.
- [ ] Implement Admin Team & Audit Cloud Functions:
  - `GET /api/admin/team-summary?date=YYYY-MM-DD` (or Firestore query + client/server aggregation) — active Sales & Support users with `Done`, `Pending`, `Overdue` counts for that date (`AC-8.1`).
  - `POST /api/admin/audit-logs/purge` — deletes `auditLogs` older than chosen IST date in batches and records an `audit.purged` log entry (`NFR Security`).
- [ ] Build Admin UI pages (`React.lazy` code-split):
  - `AllLeadsPage.tsx`: filters by owner (incl. Unassigned), status, product, source, date range; single/bulk Assign modal (active Sales only); Admin can open/edit/add any lead (`AC-7.1`, `AC-7.6`); Delete confirmation modal requiring typed business name (`AC-7.8`).
  - `ReleaseRequestsPage.tsx`: list pending release requests with reasons + Approve / Decline actions (`AC-7.7`).
  - `TeamPage.tsx` & `PersonAgendaPage.tsx`: date picker + per-person `Done / Pending / Overdue` breakdown (`AC-8.1`), drill into any person's agenda (`AC-8.2`), create/edit/reschedule/cancel items (`AC-8.3`), filtering lead dropdown to only leads owned by that salesperson (`AC-8.4`).
  - `AuditLogPage.tsx`: filter by user and date range + Purge older than date dialog (`NFR Security`).

**Verification Checkpoint 6:**
- `functions` transaction tests verify bulk/single reassignment agenda-split (`future Pending` vs `Done/past`), `409` concurrent edit conflict, typed-name lead deletion cascade, and audit purge self-logging.
- `portal` tests verify `AllLeadsPage`, `TeamPage`, and `AuditLogPage` access control.

---

### Phase 7: Website Enquiry Intake

**Implements:** FR-6 | **Satisfies:** AC-9.1–AC-9.4, Error Scenario (portal data store unavailable)
**Files:** `functions/src/enquiry/publicEnquiry.ts`, `functions/src/enquiry/retryEnquiry.ts`, `src/lib/enquiry.ts`, `src/lib/enquiry.test.ts`, `e2e/enquiry.spec.ts`

- [ ] Implement `POST /api/public/enquiry` (unauthenticated, strict CORS for `https://www.vyaptek.com` and localhost):
  - Rate limit (`AC-9.4`): check source IP hash in `rateLimits/{ipHash}` (with short-lived in-memory fallback if Firestore is down); > 5 requests in 10 minutes -> return `429` without creating a lead or sending email.
  - Validate payload (`businessName`, `city`, `name`, 10-digit `mobile`, `product`, optional `email`/`message`).
  - De-duplicate (`AC-9.3`): query `leads` where `mobile == payload.mobile` created/updated within last 24h; if found, add `"Repeat website enquiry: <message>"` to its history instead of creating a new lead; otherwise create unassigned lead (`ownerId: null`, `source: 'Website'`, `status: 'New'`, `leadDate: todayIst()`, `createdBy: 'website'`) (`AC-9.1`).
  - Email notification (`AC-9.2`): forward enquiry to existing FormSubmit alias (server-side POST) so `info@vyaptek.com` still receives the email without exposing any personal email in shipped code.
  - **Firestore unavailable resilience (`Error Scenarios`):** if the Firestore write throws, enqueue a **Cloud Tasks** task (`retryEnquiry`, max retry duration 24 hours) and still send the email notification marked `"Not added to CRM"`.
- [ ] Update `src/lib/enquiry.ts` on the public website (`www.vyaptek.com`):
  - Submit to `VITE_PORTAL_ENQUIRY_URL` (default `https://portal.vyaptek.com/api/public/enquiry`).
  - On `429`: surface `"Too many enquiries sent. Please try again in a few minutes."`.
  - On `5xx`/network failure of the endpoint itself (not `400`/`429`), fall back to FormSubmit with `crmStatus: 'Not added to CRM'` so enquiries are never silently lost.
  - Keep all existing `001` tests (`src/components/EnquiryForm.test.tsx`, `e2e/enquiry.spec.ts`) green.

**Verification Checkpoint 7:**
- `functions` tests verify 24h mobile dedup, 5-per-10-min rate limit, email forwarding, and Cloud Tasks retry enqueueing when Firestore fails.
- Public site `npm test && npm run test:e2e` passes.

---

### Phase 8: Integration, Scale, Accessibility & Acceptance Verification

**Implements:** All FRs | **Satisfies:** All ACs, NFR Performance, NFR Security, NFR Reliability

- [ ] **Full E2E Acceptance Suite (Playwright against Firebase Emulators):**
  - Story 1: first-time temp password force-change, role landing pages, 5-attempt 15-min lockout, sign-out + browser Back button check, 12h inactivity timeout simulation, direct URL unauthenticated redirect.
  - Story 2: admin create, duplicate username, deactivation kicking active session + orphan counts, password reset, last-admin guard, Sales/Support refused on `/admin/users`.
  - Story 3 & 4: add lead, +30d date filter, duplicate mobile warning + cancel/save anyway, cross-salesperson isolation, status + Lost reason, immutable notes, release request.
  - Story 5 & 6: Sales vs Support agendas, IST day nav, Overdue + earlier overdue banner, Done -> lead history, Support refused on `/leads`.
  - Story 7 & 8: All Leads filters, bulk/single assign moving future Pending items only, concurrent 409 conflict, release approve/decline, typed-name delete, Team page counts, Admin scheduling on Sales agenda (`AC-8.4`), Audit log filter & purge.
  - Story 9: public enquiry -> unassigned lead, 24h repeat dedup, 6th request rate-limited.
  - Error scenarios: offline save error retaining form, session-expiry draft restoration.
- [ ] **Scale & Mobile Performance Check (`NFR Performance`):**
  - Seed local Firestore emulator with **2,000 leads** and **10,000 agenda items**; verify `My Agenda` and `My Leads` render within 2s under simulated 4G throttling and saves complete within 1s p95.
- [ ] **Mobile Layout & Accessibility Audit (`FR-7`):**
  - Run Playwright + `@axe-core/playwright` across all portal routes at `360×800` and `1440×900`; verify 0 WCAG 2.1 AA violations, 0 horizontal overflow, and >= 44×44 px touch targets.
- [ ] **Public Site Regression Check:**
  - Run `npm run typecheck && npm test && npm run test:e2e` on the public website (`001`) to ensure zero regressions.

---

## Quickstart Validation (Post-Implementation)

1. Start emulators & seed bootstrap admin: `npm run emulators:start` and run `bootstrap-admin` script.
2. Sign in on `http://localhost:5173` (or emulator hosting `:5000`) with bootstrap admin temp credentials -> verify forced password change -> land on Team overview.
3. Create one Sales user and one Support user -> sign in as Sales on a `360 px` mobile viewport -> add a lead, schedule a meeting, mark it Done with outcome -> verify history updated.
4. Submit the enquiry form on the public website (`www.vyaptek.com` dev server) -> verify unassigned lead appears in Admin's All Leads -> assign to Sales -> verify lead & future agenda move cleanly.
5. Run `npm run typecheck && npm test && npm run test:e2e` across root, `portal/`, and `functions/` -> all green.

---

## Spec Coverage Matrix

| Spec Item | Covered in Phase |
|---|---|
| Story 1 (`AC-1.1`–`AC-1.7`) | Phase 1, Phase 2, Phase 8 |
| Story 2 (`AC-2.1`–`AC-2.7`) | Phase 1, Phase 3, Phase 8 |
| Story 3 (`AC-3.1`–`AC-3.5`) | Phase 4, Phase 8 |
| Story 4 (`AC-4.1`–`AC-4.8`) | Phase 4, Phase 8 |
| Story 5 (`AC-5.1`–`AC-5.7`) | Phase 5, Phase 8 |
| Story 6 (`AC-6.1`–`AC-6.3`) | Phase 5, Phase 8 |
| Story 7 (`AC-7.1`–`AC-7.8`) | Phase 6, Phase 8 |
| Story 8 (`AC-8.1`–`AC-8.4`) | Phase 6, Phase 8 |
| Story 9 (`AC-9.1`–`AC-9.4`) | Phase 7, Phase 8 |
| `FR-1` Roles & access | Phase 1 (Rules + middleware), Phase 2–6 |
| `FR-2` Accounts & passwords | Phase 1, Phase 2, Phase 3 |
| `FR-3` Leads | Phase 4, Phase 6 |
| `FR-4` Agenda & IST | Phase 1 (`shared/ist.ts`), Phase 5 |
| `FR-5` Assignment | Phase 3 (deactivation), Phase 4, Phase 6 |
| `FR-6` Website enquiry intake | Phase 7 |
| `FR-7` Portal front end & footer link | Phase 2, Phase 8 |
| `NFR Performance` (2k leads, 10k agenda, 4G) | Phase 0 (indexes), Phase 4–5 (bounded queries), Phase 8 |
| `NFR Security` (audit log, purge, isolation) | Phase 1, Phase 6, Phase 8 |
| `NFR Reliability` (backups, error preservation) | Phase 2, Phase 4, Phase 7 |
| All 6 Error Scenarios | Phase 2, Phase 4, Phase 5, Phase 6, Phase 7, Phase 8 |
