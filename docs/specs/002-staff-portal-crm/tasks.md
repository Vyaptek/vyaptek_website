# Tasks: Staff Portal and Sales CRM (002)

**Spec:** [spec.md](./spec.md) · **Plan:** [plan.md](./plan.md)
**Order:** Dependency-ordered across Phases 0–8. Complete and verify each task before moving to dependent tasks.

---

## Phase 0: Workspace, Firebase Setup & Test Harness

- [x] Task: Initialize Firebase project config, Hosting rewrites, and Emulator settings
  - Acceptance: `firebase.json` configures Hosting (`portal/dist`, SPA rewrite, `/api/**` rewrite to functions, `Cache-Control: no-store` on `index.html`), `asia-south1` Firestore/Functions, and Auth/Firestore/Functions/Hosting emulators; default deny-all `firestore.rules` and `firestore.indexes.json` exist
  - Verify: `XDG_CONFIG_HOME=/tmp firebase --version` and `firebase emulators:exec --only auth,firestore "echo ok"` succeed
  - Files: `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `.firebaserc`

- [x] Task: Scaffold `portal/` React + Vite + TypeScript app and `functions/` TypeScript package
  - Acceptance: `portal/` builds with Vite and runs Vitest + Testing Library; `functions/` compiles with `tsc` and runs Vitest; root `package.json` includes convenience scripts (`portal:dev`, `portal:build`, `portal:test`, `functions:test`, `emulators:start`)
  - Verify: `npm --prefix portal run build && npm --prefix functions run build`
  - Files: `package.json`, `portal/package.json`, `portal/vite.config.ts`, `portal/tsconfig.json`, `portal/index.html`

- [x] Task: Configure `functions/` TypeScript build and test runner + Playwright portal config
  - Acceptance: `functions/` has `firebase-admin`, `firebase-functions`, and Vitest configured; `playwright.portal.config.ts` targets the portal emulator/dev server at `360×800` and `1440×900`
  - Verify: `npm --prefix functions test && npx playwright --version`
  - Files: `functions/package.json`, `functions/tsconfig.json`, `functions/vitest.config.ts`, `playwright.portal.config.ts`

- [x] Task: Create `shared/` domain types, validation rules, and IST date/time library
  - Acceptance: `shared/types.ts` defines `Role`, `ProductInterest`, `LeadSource`, `LeadStatus`, `LostReason`, `AgendaItemType`, `AgendaState`, `AuditAction`, and DTOs; `shared/ist.ts` computes IST `YYYY-MM-DD`, `HH:mm`, `istToUtcDate`, `isValidLeadDate` (past or up to +30 days), and `shared/validation.ts` validates 10-digit mobiles, passwords >= 8 chars, and lead/agenda fields
  - Verify: `npx vitest run shared/` passes 100% of IST timezone and validation unit tests
  - Files: `shared/types.ts`, `shared/ist.ts`, `shared/validation.ts`, `shared/ist.test.ts`, `shared/validation.test.ts`

---

## Phase 1: Auth, Session, Lockout, Audit Backend & Security Rules

- [x] Task: Implement `auditLogs` writer and auth/role verification middleware
  - Acceptance: `writeAuditLog` writes immutable audit records; `requireAuth` and `requireRole` verify Bearer ID tokens, check `active === true`, `mustChangePassword === false`, `token.sessionVersion === user.sessionVersion`, and `now - lastActivityAt <= 12h`, updating `lastActivityAt` on valid calls
  - Verify: `npm --prefix functions test -- auth.middleware` passes
  - Files: `functions/src/audit/logger.ts`, `functions/src/middleware/auth.ts`, `functions/src/middleware/auth.test.ts`

- [x] Task: Implement `POST /api/auth/login` with 5-attempt / 15-minute lockout and custom token minting
  - Acceptance: Resolves `usernames/{usernameLower}`, enforces `lockedUntil` (`429 "Too many attempts. Try again in 15 minutes"` on 6th attempt within 15 min even with valid password), rejects inactive users (`403 "Your account is inactive. Contact your admin"`), verifies password via Firebase Auth REST, resets failure counter, increments `sessionVersion`, mints custom token, and writes audit entries
  - Verify: `npm --prefix functions test -- login` passes
  - Files: `functions/src/auth/login.ts`, `functions/src/auth/login.test.ts`, `functions/src/index.ts`

- [x] Task: Implement `/api/auth/change-password`, `/api/auth/logout`, `/api/auth/heartbeat`, and `bootstrap-admin` script
  - Acceptance: `change-password` verifies current password, requires >= 8 chars, updates Auth password (invalidating temp password), clears `mustChangePassword`, rotates `sessionVersion`; `logout` rotates `sessionVersion` and revokes tokens; `heartbeat` refreshes `lastActivityAt` only when `< 12h`; `bootstrap-admin.ts` creates initial Admin iff zero active admins exist
  - Verify: `npm --prefix functions test -- auth` passes; `bootstrap-admin` creates admin once and refuses duplicate run
  - Files: `functions/src/auth/changePassword.ts`, `functions/src/auth/logout.ts`, `functions/src/auth/heartbeat.ts`, `functions/scripts/bootstrap-admin.ts`, `functions/src/auth/session.test.ts`

- [x] Task: Write and verify `firestore.rules` and `firestore.indexes.json`
  - Acceptance: Rules enforce `active`, `sessionVersion`, `!mustChangePassword`, `lastActivityAt + 12h`, role & `ownerId` isolation on `users`, `leads`, `leads/history`, `agendaItems`, and `auditLogs`, and deny all client writes to `usernames`, `users`, `auditLogs`, `rateLimits`, and `history` updates/deletes; composite indexes cover all filtered queries
  - Verify: Rules unit tests using `@firebase/rules-unit-testing` against Firestore emulator pass for Admin, Sales, Support, inactive, and expired sessions
  - Files: `firestore.rules`, `firestore.indexes.json`, `functions/src/rules.test.ts`

---

## Phase 2: Portal Shell, Design Language & Auth UI

- [x] Task: Add design tokens, Firebase memory-cache client, API wrapper, and draft recovery
  - Acceptance: `portal/src/styles/tokens.css` mirrors Feature 001 palette & 44×44 px / 360px constraints; `firebase.ts` uses `memoryLocalCache()`; `api.ts` detects offline (`OfflineError`) and `401`/expired sessions, preserving form drafts in `sessionStorage`
  - Verify: `npm --prefix portal test -- api draftRecovery` passes
  - Files: `portal/src/styles/tokens.css`, `portal/src/styles/portal.css`, `portal/src/lib/firebase.ts`, `portal/src/lib/api.ts`, `portal/src/auth/draftRecovery.ts`

- [x] Task: Build `AuthContext`, route guards, and back-button cache protection
  - Acceptance: Unauthenticated requests to any route land on `/login`; `mustChangePassword` users are forced to `/change-password`; login routes Sales/Support to `/agenda` and Admin to `/admin/team`; Sign out clears memory/storage and `pageshow` (`persisted`) prevents Back button from revealing portal data
  - Verify: `npm --prefix portal test -- AuthContext` passes
  - Files: `portal/src/auth/AuthContext.tsx`, `portal/src/auth/Guards.tsx`, `portal/src/auth/AuthContext.test.tsx`

- [x] Task: Build `Shell`, `ConfirmDialog`, `LoginPage`, `ChangePasswordPage`, and `AccountPage`
  - Acceptance: Responsive shell (360px mobile drawer/bottom nav + desktop nav) renders role-scoped items; Sign-in, forced password change, and voluntary password change (`AC-1.6`) work end-to-end without `window.alert`/`confirm`
  - Verify: `npm --prefix portal test -- LoginPage ChangePasswordPage` and `npm --prefix portal run build` pass
  - Files: `portal/src/components/Shell.tsx`, `portal/src/components/ConfirmDialog.tsx`, `portal/src/pages/LoginPage.tsx`, `portal/src/pages/ChangePasswordPage.tsx`, `portal/src/pages/AccountPage.tsx`

- [x] Task: Wire portal entry router and add `"Staff sign-in"` link in public site footer
  - Acceptance: `portal/src/App.tsx` wires public & role-protected routes with lazy-loaded admin pages; `src/components/Footer.tsx` adds a subtle `"Staff sign-in"` link to `VITE_PORTAL_URL` (`FR-7`) with no regression to Feature 001 tests
  - Verify: Root `npm test && npm run test:e2e` passes (`privacy.spec.ts` and `routes.spec.ts` green)
  - Files: `portal/src/App.tsx`, `portal/src/main.tsx`, `src/components/Footer.tsx`

---

## Phase 3: Admin Staff Account Management *(parallelizable with Phase 4)*

- [x] Task: Implement Admin user management Cloud Functions
  - Acceptance: `GET /api/admin/users`, `POST /api/admin/users` (unique username check, temp password >= 8 chars, `downloadEnabled: true`), `POST /api/admin/users/:uid/deactivate` (blocks self or last active admin, counts open leads & future pending agenda items, moves owned leads to Unassigned), `reactivate`, `role`, and `reset-password` (`mustChangePassword: true` + session revocation) all enforce Admin role (`403` otherwise) and write audit logs
  - Verify: `npm --prefix functions test -- admin.users` passes
  - Files: `functions/src/admin/users.ts`, `functions/src/admin/users.test.ts`, `functions/src/index.ts`

- [x] Task: Build Admin `UsersPage` and `UserFormDialog` UI
  - Acceptance: Admin can list active/inactive staff, create user (`"Username already taken"` shown inline), reset password, change role, deactivate with impact count feedback (`AC-2.4`), and toggle `downloadEnabled`; Sales/Support visiting `/admin/users` see Access Refused
  - Verify: `npm --prefix portal test -- UsersPage` passes
  - Files: `portal/src/pages/admin/UsersPage.tsx`, `portal/src/components/admin/UserFormDialog.tsx`, `portal/src/pages/admin/UsersPage.test.tsx`

---

## Phase 4: Sales Leads & Pipeline *(parallelizable with Phase 3)*

- [x] Task: Implement Leads Cloud Functions (create, duplicate check, update, notes, release request)
  - Acceptance: `check-duplicate` returns only `{ exists, ownerLabel }`; `create` validates fields + `leadDate` (`<= today + 30d` IST) and writes `created` history; `patch` checks `ownerId` + `expectedVersion` (`409` conflict), enforces Lost reason, syncs `leadStatus` on linked `agendaItems`; `notes` appends immutable history; `release-request` flags lead without unassigning
  - Verify: `npm --prefix functions test -- leads` passes
  - Files: `functions/src/leads/leads.ts`, `functions/src/leads/leads.test.ts`, `functions/src/index.ts`

- [x] Task: Build `MyLeadsPage` with Firestore filters, search, and pagination
  - Acceptance: Lists only `ownerId == uid` leads (`50`/page), supports IST `leadDate` range, status, product filters, and business name / mobile search (`AC-4.1`, `AC-4.3`), usable at `360 px`
  - Verify: `npm --prefix portal test -- MyLeadsPage` passes
  - Files: `portal/src/pages/leads/MyLeadsPage.tsx`, `portal/src/pages/leads/MyLeadsPage.test.tsx`

- [x] Task: Build `LeadFormPage` with duplicate mobile warning, offline guard, and draft recovery
  - Acceptance: Per-field validation messages (`AC-3.4`), duplicate mobile modal with Cancel / Save anyway (`AC-3.3`), offline save shows `"No connection. Your lead has not been saved."` keeping form values, and expired session restores unsaved draft after re-login
  - Verify: `npm --prefix portal test -- LeadFormPage` passes
  - Files: `portal/src/pages/leads/LeadFormPage.tsx`, `portal/src/pages/leads/LeadFormPage.test.tsx`

- [x] Task: Build `LeadDetailPage` with status workflow, immutable notes, and release request
  - Acceptance: Displays lead details + newest-first immutable history timeline, Lost-reason modal (`AC-4.5`), Add Note (`AC-4.6`), Request Release modal (`AC-4.7`), no unassign/reassign for Sales (`AC-4.8`), and Access Refused with zero data on unowned lead IDs (`AC-4.2`)
  - Verify: `npm --prefix portal test -- LeadDetailPage` passes
  - Files: `portal/src/pages/leads/LeadDetailPage.tsx`, `portal/src/pages/leads/LeadDetailPage.test.tsx`

---

## Phase 5: Sales & Support Day Agenda

- [x] Task: Implement Agenda Cloud Functions (create, edit/reschedule, done, cancel)
  - Acceptance: Enforces Sales lead ownership (`AC-5.7`) and Support customer/product fields (`AC-6.1`), computes `startAtUtc` in IST, stamps `createdByAdmin`/`updatedByAdmin` (`AC-8.3`), writes Done outcome and Reschedule/Cancel events to linked lead history (`AC-5.4`, `AC-5.6`)
  - Verify: `npm --prefix functions test -- agenda` passes
  - Files: `functions/src/agenda/agenda.ts`, `functions/src/agenda/agenda.test.ts`, `functions/src/index.ts`

- [x] Task: Build `MyAgendaPage` and `AgendaList` with IST day navigation and derived Overdue
  - Acceptance: Prev/Next/Date picker in IST (`AC-5.3`), Today shows `"Overdue from earlier days"` at top (`AC-5.5`), derives `Overdue` badge in UI without storing it (`FR-4`), displays linked lead status (`Won`/`Lost`) on Sales items, and blocks Support from `/leads` (`AC-6.3`)
  - Verify: `npm --prefix portal test -- MyAgendaPage` passes
  - Files: `portal/src/pages/agenda/MyAgendaPage.tsx`, `portal/src/components/agenda/AgendaList.tsx`, `portal/src/pages/agenda/MyAgendaPage.test.tsx`

- [x] Task: Build `AgendaFormDialog` (Sales + Support variants) and `DoneOutcomeDialog`
  - Acceptance: Sales variant offers only owned leads (`AC-5.7`); Support variant captures customer name, product (HMS/PMS), and type (Installation/Training/Visit/Call) (`AC-6.1`); Done modal requires/captures outcome note (`AC-5.4`, `AC-6.2`)
  - Verify: `npm --prefix portal test -- AgendaDialogs` passes
  - Files: `portal/src/components/agenda/AgendaFormDialog.tsx`, `portal/src/components/agenda/DoneOutcomeDialog.tsx`, `portal/src/components/agenda/AgendaDialogs.test.tsx`

---

## Phase 6: Admin Lead Assignment, Team Agenda & Audit Log

- [x] Task: Implement Admin Lead Assignment, Release Decision, and Permanent Delete Cloud Functions
  - Acceptance: `assign` supports single/bulk to active Sales only (`AC-7.5`), enforces `expectedVersion` (`409 "This lead was just changed by <name>. Reload to see the latest"`), moves only future `Pending` agenda items to new owner leaving Done/Cancelled/past items (`AC-7.3`, `FR-5`), writes history + audit log; `release-decision` approves/declines (`AC-7.7`); `delete` checks typed `businessName`, deletes lead + history + agenda items, and logs `lead.deleted` (`AC-7.8`)
  - Verify: `npm --prefix functions test -- admin.leads` passes
  - Files: `functions/src/admin/leads.ts`, `functions/src/admin/leads.test.ts`, `functions/src/index.ts`

- [x] Task: Implement Admin Team Summary and Audit Log Purge Cloud Functions
  - Acceptance: `team-summary` returns active Sales & Support counts (`Done`, `Pending`, `Overdue`) for any IST date (`AC-8.1`); `audit-logs/purge` deletes logs older than chosen IST date in batches and writes an `audit.purged` log entry (`NFR Security`)
  - Verify: `npm --prefix functions test -- admin.team admin.audit` passes
  - Files: `functions/src/admin/team.ts`, `functions/src/admin/audit.ts`, `functions/src/admin/teamAudit.test.ts`, `functions/src/index.ts`

- [x] Task: Build Admin `AllLeadsPage` and `ReleaseRequestsPage`
  - Acceptance: Filterable by owner/Unassigned, status, product, source, date range (`AC-7.1`); single/bulk assign to active Sales (`AC-7.2`, `AC-7.4`); reload prompt on `409` conflict; typed-name Delete confirmation dialog (`AC-7.8`); Release Requests approve/decline UI (`AC-7.7`)
  - Verify: `npm --prefix portal test -- AllLeadsPage ReleaseRequestsPage` passes
  - Files: `portal/src/pages/admin/AllLeadsPage.tsx`, `portal/src/pages/admin/ReleaseRequestsPage.tsx`, `portal/src/pages/admin/AdminLeads.test.tsx`

- [x] Task: Build Admin `TeamPage`, `PersonAgendaPage`, and `AuditLogPage`
  - Acceptance: `TeamPage` shows per-staff `Done/Pending/Overdue` for picked IST date (`AC-8.1`); `PersonAgendaPage` renders person's agenda (`AC-8.2`) and lets Admin create/edit/reschedule/cancel with lead picker scoped to that salesperson's leads (`AC-8.3`, `AC-8.4`); `AuditLogPage` filters by user/date and purges older entries
  - Verify: `npm --prefix portal test -- TeamPage AuditLogPage` passes
  - Files: `portal/src/pages/admin/TeamPage.tsx`, `portal/src/pages/admin/PersonAgendaPage.tsx`, `portal/src/pages/admin/AuditLogPage.tsx`, `portal/src/pages/admin/TeamAudit.test.tsx`

---

## Phase 7: Website Enquiry Intake

- [x] Task: Implement `publicEnquiry` and `retryEnquiry` Cloud Functions
  - Acceptance: CORS restricted to `www.vyaptek.com` & localhost; rate-limits >5 enquiries per source IP in 10 min (`429`, `AC-9.4`); deduplicates by mobile within 24h adding `"Repeat website enquiry: <message>"` note (`AC-9.3`); creates unassigned Website lead (`AC-9.1`); forwards email notification via FormSubmit alias (`AC-9.2`); enqueues 24h Cloud Tasks retry + marks email `"Not added to CRM"` when Firestore fails
  - Verify: `npm --prefix functions test -- enquiry` passes
  - Files: `functions/src/enquiry/publicEnquiry.ts`, `functions/src/enquiry/retryEnquiry.ts`, `functions/src/enquiry/enquiry.test.ts`, `functions/src/index.ts`

- [x] Task: Update public website `src/lib/enquiry.ts` to submit via portal endpoint with safe fallback
  - Acceptance: Posts to `VITE_PORTAL_ENQUIRY_URL`, surfaces `429` rate-limit message cleanly, falls back to FormSubmit with `"Not added to CRM"` only on `5xx`/endpoint-unreachable errors, and keeps all Feature 001 tests passing
  - Verify: Root `npm test && npm run test:e2e -- enquiry privacy` passes
  - Files: `src/lib/enquiry.ts`, `src/lib/enquiry.test.ts`, `e2e/enquiry.spec.ts`

---

## Phase 8: Integration, Scale, Accessibility & Acceptance Verification

- [x] Task: Write Playwright E2E acceptance suite covering Stories 1–9 and all Error Scenarios
  - Acceptance: Automated E2E tests against Firebase Emulators verify all ACs (`AC-1.1`–`AC-9.4`), Back button after sign-out, session-expiry draft restoration, offline save error, concurrent reassignment `409`, and public enquiry -> CRM flow
  - Verify: `npm run test:e2e:portal` passes with 0 failures
  - Files: `portal/e2e/auth.spec.ts`, `portal/e2e/admin-users.spec.ts`, `portal/e2e/leads-agenda.spec.ts`, `portal/e2e/admin-crm.spec.ts`, `portal/e2e/enquiry-crm.spec.ts`

- [x] Task: Seed 2,000 leads / 10,000 agenda items and verify 4G performance, 360px layout, and WCAG 2.1 AA
  - Acceptance: `My Agenda` & `My Leads` load in <= 2s under simulated 4G, saves confirm <= 1s p95, `0` horizontal overflow at `360 px`, all buttons >= 44×44 px, `0` axe WCAG 2.1 AA violations, and Feature 001 `npm test && npm run test:e2e` remains green
  - Verify: Seed script + Playwright performance/a11y/layout suite + root `npm run typecheck && npm test && npm run test:e2e` all pass
  - Files: `functions/scripts/seed-scale.ts`, `portal/e2e/a11y-layout.spec.ts`, `portal/e2e/perf.spec.ts`
