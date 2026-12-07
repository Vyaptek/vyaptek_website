# Feature 003: Protected Installer Downloads

**Status:** Approved
**Created:** 2026-12-07
**Branch:** `003-protected-installer-downloads`
**Depends on:** [002-staff-portal-crm](../002-staff-portal-crm/spec.md) (sign-in and roles) · [001-multi-product-site](../001-multi-product-site/spec.md) (removes public downloads)

---

## Problem Statement

The HMS and PMS Windows installers are published as releases in Vyaptek's code repositories (`hms_installer` and `vyaptek-pms-installer`). Those repositories are becoming private. After that, nobody without repository access can download an installer, including Vyaptek's own sales and support staff who install the software at customer sites. Vyaptek also does not want repository addresses, or links that can be reused, to reach customers or the public.

## Goals

- Any signed-in staff member (Admin, Sales, Support) whose download access is on can download the latest HMS and PMS installers from the staff portal.
- The installer is delivered through the portal. The browser never receives a code-repository address, a repository access token or a download link that works without a portal session.
- A newly published release is offered in the portal within 30 minutes, with no website change.
- Admin can see who downloaded which installer and when.

## Non-Goals

- Public or customer self-service downloads.
- Licensing or activation of the installed software (handled by the license service).
- Building, signing or publishing installers (already done by each product's release process).
- Delta updates or automatic updates of installed systems.

## Users and Context

**Primary users:** Sales (demo installs on a laptop) and Support (installations at customer sites), often on a laptop at the customer's premises.
**Secondary users:** Admin, who also downloads and reviews the download log.
**Usage context:** Before or during an installation visit, sometimes on a slow or shared connection. Installers can be several hundred megabytes.
**User mental model:** "Open the portal, go to Downloads, click HMS or PMS, and get the latest setup file."

## User Stories

### Story 1: Download the latest installer

**As a** signed-in staff member
**I want** to download the latest HMS or PMS installer from the portal
**So that** I can install it for a customer or a demo

**Acceptance criteria:**

- [ ] **AC-1.1** Given a signed-in user with any role When they open Downloads Then they see one entry each for HMS and PMS, showing product name, latest version, release date and file size
- [ ] **AC-1.2** Given the Downloads page When the user clicks Download for PMS Then the browser saves the file under the release's original name (for example `VyaptekPMS-Setup-0.1.0.exe`), byte-for-byte identical to the published release file
- [ ] **AC-1.3** Given the release includes a SHA-256 checksum file (as PMS releases do) When the Downloads page is shown Then the entry shows that checksum so the user can verify the file; Given a release without a checksum file (as HMS releases are today) Then no checksum is shown and none is computed by the portal
- [ ] **AC-1.4** Given a download over a connection that drops part-way When the user's browser or download manager resumes it Then the download continues from where it stopped instead of restarting from zero, as long as the session is still valid
- [ ] **AC-1.5** Given the Downloads page When it is shown Then only the latest version of each product is offered, and no list of older versions or address for one is available

### Story 2: Never reveal the repository or a reusable link

**As** Vyaptek
**I want** downloads to go only through a signed-in portal session
**So that** private repositories and installers do not leak

**Acceptance criteria:**

- [ ] **AC-2.1** Given a signed-in user downloads an installer When the page source, all network requests and responses (including redirects) seen by the browser are inspected Then none contains "github.com", "githubusercontent.com", a repository name or an access token
- [ ] **AC-2.2** Given someone who is not signed in When they open a download address copied from a signed-in session Then the request is refused (no file bytes are sent) and they are shown the sign-in page
- [ ] **AC-2.3** Given a user whose account was deactivated When their old session requests a download Then it is refused and no file bytes are sent
- [ ] **AC-2.4** Given a download address When it is used more than 10 minutes after it was issued Then it is refused, and the user must start the download again from the Downloads page
- [ ] **AC-2.5** Given an admin turns off download access for an active user When that user opens Downloads or uses a download address Then they see "Downloads are not enabled for your account. Contact your admin", no file bytes are sent, and the rest of the portal keeps working for them
- [ ] **AC-2.6** Given a new user is created When the admin saves the user Then download access is on by default, and the admin can switch it on or off at any time from the Users page

### Story 3: Always offer the newest release

**As a** staff member
**I want** the portal to offer the newest published release
**So that** I never install an outdated version by mistake

**Acceptance criteria:**

- [ ] **AC-3.1** Given a new release with an installer is published in a product's installer repository When 30 minutes have passed Then the Downloads page shows that release's version and serves its file
- [ ] **AC-3.2** Given a release is marked as a pre-release or draft When the Downloads page is shown Then it is not offered as the latest
- [ ] **AC-3.3** Given a release has no installer file (.exe) attached When the latest version is chosen Then that release is skipped and the newest release with an installer is offered

### Story 4: Admin reviews downloads

**As an** admin
**I want** a log of installer downloads
**So that** I know who took which version and when

**Acceptance criteria:**

- [ ] **AC-4.1** Given any user starts a download When the download begins Then a log entry records user, role, product, version, file name and time
- [ ] **AC-4.2** Given an admin opens the Download Log When they filter by user, product or date range Then only matching entries are listed, newest first
- [ ] **AC-4.3** Given a Sales or Support user When they open the Download Log address Then access is refused

## Functional Requirements

### FR-1: Download catalogue

**Must:**
- Offer one entry per product: HMS from the `Vyaptek/hms_installer` releases, PMS from the `Vyaptek/vyaptek-pms-installer` releases.
- Show the latest non-draft, non-pre-release version that has a `.exe` installer attached, with its release date, file size and checksum when one is published.
- Pick up new releases within 30 minutes without a website release.

### FR-2: Protected delivery

**Must:**
- Serve the installer file to the browser only through the portal, to a signed-in, active user whose download access is on.
- Let Admin turn download access on or off per user (default on), independent of the account's active state.
- Use download addresses that expire 10 minutes after they are issued and only work with a valid session.
- Support resuming an interrupted download.
- Keep the repository access credential only on Vyaptek's side, with read-only access to the two installer repositories and nothing else.

**Must not:**
- Redirect the browser to, or reveal, any code-hosting address, repository name or access credential.
- Keep the installer files available in any public location.

### FR-3: Download log

**Must:**
- Record every download start (user, role, product, version, file name, time) and keep it visible to Admin only.

## Non-Functional Requirements

### Performance

- Download throughput is limited only by the user's connection and the release source, with no added cap. A 300 MB installer downloads in under 5 minutes on a 10 Mbit/s connection.
- At least 5 concurrent downloads are supported without failures.
- The Downloads page loads within 2 seconds.

### Security

- The repository access credential has read-only scope on exactly the two installer repositories and can be rotated without changing the website.
- Every download request is checked against the session and role, as in feature 002 FR-1.
- Download addresses cannot be guessed, and each expires after 10 minutes.

### Reliability

- If the release source is unreachable, the Downloads page still shows the last known version and file details, and a download attempt shows a clear error instead of a broken or partial file presented as complete.

## Error Scenarios

| Scenario | Expected Behavior |
|----------|-------------------|
| Release source (repository host) is down or rate-limited | Downloads page shows last known versions with "Downloads are temporarily unavailable. Try again in a few minutes"; Download buttons disabled |
| Repository access credential expired or revoked | Same message for users; Admin sees "Installer source credential is invalid" on the Downloads page |
| Session expires during a long download | The download in progress completes; a resume attempt after expiry is refused and the user is asked to sign in |
| No release with an installer exists yet for a product | Entry shows "No installer published yet"; no Download button |
| Downloaded file does not match the published checksum | Not possible to detect in the browser; the displayed checksum lets the user verify; the portal never alters file bytes |

## Open Questions

All resolved (2026-12-07):
- Versions: only the latest version of each product is offered (AC-1.5).
- HMS checksum: HMS releases do not publish one; the portal shows a checksum only when the release has one (AC-1.3).
- Per-user control: Admin can turn download access off per user without deactivating them (AC-2.5, AC-2.6).
- Platform constraint for planning: delivery runs on the same Firebase platform as feature 002. The plan must show how installers of several hundred MB are delivered through it within NFR Performance, including resume.

## Out of Scope (Future Considerations)

- Time-limited customer download links that staff can send to a customer.
- Downloads of other artefacts (user manuals, demo databases, drivers).
- Mirroring installers to a separate file store for faster delivery.
