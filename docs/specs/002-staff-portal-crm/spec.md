# Feature 002: Staff Portal and Sales CRM

**Status:** Approved
**Created:** 2026-12-07
**Branch:** `002-staff-portal-crm`
**Related:** [001-multi-product-site](../001-multi-product-site/spec.md) · [003-protected-installer-downloads](../003-protected-installer-downloads/spec.md)

---

## Problem Statement

Vyaptek's sales and support staff have no shared place to record leads, plan their day or see who is handling which prospect. Website enquiries arrive only as emails. The owner cannot assign a prospect to a salesperson or see what each person has scheduled. As HMS and PMS both grow, leads get lost and the owner cannot see field activity.

## Goals

- Admin can create, deactivate and reset staff accounts with the roles Admin, Sales and Support.
- A salesperson can record leads for a chosen day, move them through a pipeline, and see a day agenda of meetings, calls, demos and follow-ups.
- A support person can see and manage a day agenda of installations, trainings, visits and calls.
- Admin can assign and reassign any lead to any salesperson, and can view and edit any staff member's agenda for any day.
- Every website enquiry becomes an unassigned lead within 1 minute of submission.

## Non-Goals

- Attendance, check-in/check-out, location capture and location-spoofing protection (planned for a later feature).
- Support tickets or a customer-facing help desk.
- Email, SMS or push notifications.
- Sales reports, targets, commissions or forecasting dashboards.
- Customer accounts or customer sign-in.
- Installer downloads (feature 003, which adds them to this portal).

## Users and Context

**Primary users:**
- **Salesperson (Sales role):** mostly on a phone in the field, between visits. Records new leads and checks the next meeting.
- **Admin (owner or manager):** on a desktop. Assigns leads, reviews each person's day, manages staff accounts.
**Secondary users:**
- **Support person (Support role):** plans installation and training visits.
**Usage context:** Daily. Sales check the agenda in the morning and add leads during the day. Admin reviews the team's day and assigns new web enquiries.
**User mental model:** "My leads, my day." A lead is a prospect business. The agenda is my diary for a day. Admin is the person who hands out leads.

## User Stories

### Story 1: Sign in to the staff portal

**As a** staff member
**I want** to sign in with the username and password admin gave me
**So that** only Vyaptek staff can reach the portal

**Acceptance criteria:**

- [ ] **AC-1.1** Given an active user with a temporary password When they sign in with the correct username and temporary password Then they must set a new password before any other portal page opens, and the temporary password stops working afterwards
- [ ] **AC-1.2** Given an active user When they sign in with the correct username and password Then they land on their role's home page: the day agenda for Sales and Support, the team overview for Admin
- [ ] **AC-1.3** Given a user enters a wrong password 5 times in a row When they try a 6th time within 15 minutes Then sign-in is refused with "Too many attempts. Try again in 15 minutes", even if the password is correct
- [ ] **AC-1.4** Given a signed-in user When they choose Sign out Then they return to the sign-in page, and the browser Back button does not show portal data
- [ ] **AC-1.5** Given a signed-in user has been inactive for 12 hours When they next act in the portal Then they are sent to the sign-in page
- [ ] **AC-1.6** Given a signed-in user When they change their password with the correct current password and a new password of at least 8 characters Then the new password works at the next sign-in and the old one does not
- [ ] **AC-1.7** Given someone who is not signed in When they open any portal address directly Then they see the sign-in page and no portal data

### Story 2: Admin manages staff accounts

**As an** admin
**I want** to create staff accounts with a role, and to deactivate them or reset their passwords
**So that** I control who can use the portal and what they can do

**Acceptance criteria:**

- [ ] **AC-2.1** Given an admin on the Users page When they create a user with full name, unique username, mobile number, role (Admin, Sales or Support) and a temporary password of at least 8 characters Then the user appears in the list as Active with that role and can sign in (AC-1.1)
- [ ] **AC-2.2** Given an admin creates a user with a username that already exists When they save Then the user is not created and the form shows "Username already taken"
- [ ] **AC-2.3** Given an active user is signed in When an admin deactivates them Then their next portal action sends them to the sign-in page, and signing in is refused with "Your account is inactive. Contact your admin"
- [ ] **AC-2.4** Given a deactivated user who still has assigned leads When the admin deactivates them Then the admin is told how many open leads and future agenda items the user has, and those leads appear in the Unassigned queue until reassigned
- [ ] **AC-2.5** Given an admin When they reset a user's password to a new temporary password Then the user must set a new password at next sign-in (AC-1.1)
- [ ] **AC-2.6** Given an admin When they try to deactivate their own account or remove the Admin role from the last active admin Then the change is refused with "At least one active admin is required"
- [ ] **AC-2.7** Given a Sales or Support user When they open the Users page address Then access is refused and no user data is shown

### Story 3: Sales records a lead for a day

**As a** salesperson
**I want** to add a lead with the day I met or contacted them
**So that** my pipeline reflects my field work

**Acceptance criteria:**

- [ ] **AC-3.1** Given a signed-in salesperson When they add a lead with business name, contact name, 10-digit mobile number and product interest (HMS, PMS or Both) Then the lead is saved with status New, lead date set to today, source as chosen (default Field visit) and owner set to that salesperson
- [ ] **AC-3.2** Given a salesperson adding a lead When they pick a different lead date (past, or up to 30 days ahead) Then the lead is saved with that date and appears in the leads list filtered to that date
- [ ] **AC-3.3** Given a salesperson enters a mobile number that already belongs to an existing lead When they save Then they see "A lead with this mobile number already exists (owner: <name or Unassigned>)" and can either cancel or save anyway
- [ ] **AC-3.4** Given a lead form with business name, contact name or mobile number empty, or a mobile number that is not 10 digits When the salesperson saves Then the lead is not saved and each invalid field shows its own message
- [ ] **AC-3.5** Given a lead When it is saved Then it also stores optional email, city, address and notes, plus who created it and when

### Story 4: Sales works their own pipeline

**As a** salesperson
**I want** to see and update only my leads
**So that** I can focus on my prospects without seeing other people's

**Acceptance criteria:**

- [ ] **AC-4.1** Given a salesperson owns 3 leads and another salesperson owns 5 When the first opens My Leads Then exactly their 3 leads are listed
- [ ] **AC-4.2** Given a salesperson When they open the address of a lead owned by someone else Then access is refused and none of that lead's data is shown
- [ ] **AC-4.3** Given a salesperson's leads list When they filter by lead date range, status or product, or search by business name or mobile number Then only matching leads are listed
- [ ] **AC-4.4** Given a lead in status New When the salesperson changes its status Then it can move to Contacted, Demo scheduled, Negotiation, Won or Lost, and each change is recorded in the lead's history with time and user
- [ ] **AC-4.5** Given a salesperson sets a lead to Lost When they save without a reason Then the change is refused until a reason is chosen (Price, Chose competitor, Not interested, Not reachable, Other with text)
- [ ] **AC-4.6** Given a lead When the salesperson adds a note Then it appears at the top of the lead's history with time and author, and notes cannot be edited or deleted afterwards
- [ ] **AC-4.7** Given a salesperson owns a lead When they request its release with a reason Then the lead stays theirs, shows "Release requested", and appears in the admin's Release Requests list with the reason
- [ ] **AC-4.8** Given a salesperson When they look for a way to unassign or reassign a lead themselves Then no such action is offered, and a direct attempt is refused

### Story 5: Sales day agenda

**As a** salesperson
**I want** a day agenda of my meetings, calls, demos and follow-ups
**So that** I know where to be and whom to contact

**Acceptance criteria:**

- [ ] **AC-5.1** Given a salesperson viewing one of their leads When they schedule an agenda item with type (Meeting, Call, Demo, Follow-up), date, start time, optional duration, optional location and optional notes Then the item appears on their agenda for that date, linked to the lead
- [ ] **AC-5.2** Given a salesperson opens My Agenda When the page loads Then it shows today's items in start-time order, each with time, type, lead business name, contact mobile number and location
- [ ] **AC-5.3** Given a salesperson's agenda When they move to the previous or next day or pick any date Then the agenda shows that date's items
- [ ] **AC-5.4** Given an agenda item When the salesperson marks it Done with an outcome note Then it shows as Done, and the outcome is added to the linked lead's history
- [ ] **AC-5.5** Given an agenda item whose start time has passed and is not Done or Cancelled When the agenda is shown Then the item is marked Overdue, and today's agenda also lists overdue items from earlier days at the top
- [ ] **AC-5.6** Given an agenda item When the salesperson reschedules or cancels it Then the change is recorded in the linked lead's history
- [ ] **AC-5.7** Given a salesperson creating an agenda item When they try to link it to a lead they do not own Then that lead is not offered and cannot be selected
- [ ] **AC-5.8** Given a salesperson marking a lead-linked agenda item Done (e.g. a visit where the customer asked them to come back) When they tick "Schedule a follow-up" and choose a future date and time Then a new Pending item (default type Follow-up) is created on the same lead and owner, the outcome history entry notes the follow-up, and no new lead is created

### Story 6: Support day agenda

**As a** support person
**I want** a day agenda of installations, trainings, visits and calls
**So that** I can plan my customer work

**Acceptance criteria:**

- [ ] **AC-6.1** Given a signed-in support person When they create an agenda item with customer name, product (HMS or PMS), type (Installation, Training, Visit, Call), date, start time, optional duration, optional location, optional contact mobile and optional notes Then it appears on their agenda for that date
- [ ] **AC-6.2** Given a support person's agenda When they navigate days, mark items Done with an outcome, reschedule or cancel Then it behaves as AC-5.3 to AC-5.6, with the outcome stored on the item itself
- [ ] **AC-6.3** Given a support person When they open any leads page or lead address Then access is refused and no lead data is shown

### Story 7: Admin assigns and reassigns leads

**As an** admin
**I want** to assign any lead to any salesperson
**So that** every prospect has an owner and work is balanced

**Acceptance criteria:**

- [ ] **AC-7.1** Given an admin When they open All Leads Then every lead is listed with owner (or Unassigned), status, product, lead date and source, filterable by owner, status, product, source and date range
- [ ] **AC-7.2** Given an unassigned lead When the admin assigns it to an active salesperson Then it appears in that salesperson's My Leads, and the lead's history records "Assigned to <name> by <admin>"
- [ ] **AC-7.3** Given a lead owned by salesperson A with 2 future agenda items not Done or Cancelled and 1 Done item When the admin reassigns it to salesperson B Then the 2 future items move to B's agenda, the Done item stays with A, and A can no longer open the lead
- [ ] **AC-7.4** Given an admin selects several leads When they assign them all to one salesperson Then every selected lead is reassigned as in AC-7.3
- [ ] **AC-7.5** Given an admin assigning a lead When they open the list of people to choose from Then only active Sales users are offered
- [ ] **AC-7.6** Given an admin When they add or edit a lead Then they have every capability a salesperson has on their own leads, for any lead
- [ ] **AC-7.7** Given a pending release request When the admin approves it Then the lead moves to the Unassigned queue (or to the salesperson the admin picks) as in FR-5, and the history records the request and decision; When the admin declines it Then the lead stays with the salesperson, the "Release requested" mark is cleared, and the salesperson sees "Release declined" on the lead
- [ ] **AC-7.8** Given an admin When they delete a lead and confirm by typing the business name Then the lead, its history and its agenda items are permanently removed, no Sales user can see it any more, and the audit log records the deletion with business name, admin and time

### Story 8: Admin sees and edits each person's agenda

**As an** admin
**I want** to see the agenda of any salesperson or support person, and add items for them
**So that** I know what my team is doing and can schedule work for them

**Acceptance criteria:**

- [ ] **AC-8.1** Given an admin on the Team page When they pick a date Then they see each active Sales and Support user with their number of items that day, broken down into Done, Pending and Overdue
- [ ] **AC-8.2** Given an admin When they open one person's agenda for a date Then they see the same view that person sees (AC-5.2 / AC-6.1)
- [ ] **AC-8.3** Given an admin When they create, edit, reschedule or cancel an agenda item on a person's agenda Then the item shows on that person's agenda and records "Created by <admin>" or "Changed by <admin>"
- [ ] **AC-8.4** Given an admin creating a sales agenda item for salesperson A When they choose the lead Then only leads owned by A are offered

### Story 9: Website enquiries become leads

**As an** admin
**I want** every website enquiry to appear as an unassigned lead
**So that** none is lost in an inbox

**Acceptance criteria:**

- [ ] **AC-9.1** Given a visitor submits the website enquiry form (feature 001) When it is accepted Then within 1 minute a lead appears in the admin's Unassigned queue with source Website, status New, lead date of submission, and the business name, city, contact name, mobile, email, product and message from the form
- [ ] **AC-9.2** Given a website enquiry When it is accepted Then the email notification is still sent as before
- [ ] **AC-9.3** Given the same mobile number is submitted again within 24 hours When the second enquiry is accepted Then no new lead is created, and a note "Repeat website enquiry: <message>" is added to the existing lead's history
- [ ] **AC-9.4** Given a single source sends more than 5 enquiries within 10 minutes When the 6th arrives Then it is rejected and no lead is created

## Functional Requirements

### FR-1: Roles and access

**Must:**
- Support three roles: Admin, Sales, Support. Each user has exactly one role.
- Admin: everything in this spec.
- Sales: their own profile and password; leads they own (view, add, edit, status, notes); agenda items on their own agenda.
- Support: their own profile and password; agenda items on their own agenda.
- Enforce every access rule wherever the data is served, not only by hiding menu items.

**Must not:**
- Show Sales or Support users any lead, agenda item or user record outside their own scope, including through direct addresses, search, counts or exports.

### FR-2: Accounts and passwords

**Must:**
- Let only Admin create accounts, with a temporary password that must be changed at first sign-in.
- Require passwords of at least 8 characters.
- Lock sign-in for 15 minutes after 5 consecutive failures.
- End sessions after 12 hours of inactivity, and immediately when a user is deactivated or their password is reset.
- Have exactly one Admin account at first launch, whose credentials are set during deployment and must be changed at first sign-in.

**Must not:**
- Allow self-registration.
- Allow deleting a user. Deactivation keeps their history.
- Leave the system without an active Admin.

### FR-3: Leads

**Must:**
- Store business name, contact name, mobile (10 digits), email, city, address, product interest (HMS, PMS, Both), source (Field visit, Referral, Phone call, Website, Other), lead date, status, lost reason, owner, notes, created by and created at.
- Use the statuses New, Contacted, Demo scheduled, Negotiation, Won, Lost. Any status can change to any other, and a Lost reason is required for Lost.
- Keep a history for every lead: status changes, assignments, notes, agenda outcomes, reschedules and cancellations, each with time and user.
- Warn about a duplicate mobile number without blocking.

- Keep lead data until an Admin deletes it. There is no automatic expiry.
- Let only Admin permanently delete a lead, after confirmation (AC-7.8).

**Must not:**
- Let Sales or Support delete leads.

### FR-4: Agenda

**Must:**
- Store each item's owner (a Sales or Support user), date, start time, optional duration, type, location, notes and state (Pending, Done, Cancelled), plus outcome when Done.
- Link every Sales item to exactly one lead owned by the item's owner.
- Give every Support item a customer name and a product.
- Derive Overdue from Pending items whose start time has passed. Do not store it as a state.
- Show times in India Standard Time.

### FR-5: Assignment

**Must:**
- Let Admin assign, reassign or unassign any lead, singly or in bulk, only to active Sales users.
- Let Sales request the release of a lead they own; only Admin can approve or decline it (AC-4.7, AC-7.7).
- On reassignment, move the lead's Pending items whose start is in the future to the new owner, and leave Done, Cancelled and past items with the original owner.
- On unassignment, or when the owner is deactivated, put the lead in the Unassigned queue. Its future Pending items are kept for Admin to reassign.

### FR-6: Website enquiry intake

**Must:**
- Create an unassigned lead from each accepted website enquiry, de-duplicated by mobile number within 24 hours.
- Rate-limit enquiries to 5 per source per 10 minutes.

### FR-7: Portal front end

**Must:**
- Be reachable from the Vyaptek website at its own address, separate from the public pages, and not linked from public navigation except as a small "Staff sign-in" link in the footer.
- Be fully usable on a phone 360 px wide, especially My Agenda and Add Lead.
- Use the Vyaptek site's design language from feature 001.

## Non-Functional Requirements

### Performance

- My Agenda and My Leads load within 2 seconds on a mid-range phone over 4G with up to 2,000 leads and 10,000 agenda items in the system.
- Saving a lead or agenda item is confirmed within 1 second at the 95th percentile.

### Security

- All portal traffic is encrypted in transit.
- Passwords are stored only in a form from which the password cannot be recovered.
- Every request is authorised by the signed-in user's role and ownership (FR-1).
- Sign-in, sign-out, failed sign-in, user creation, deactivation, password reset, lead assignment, release decisions and lead deletion are written to an audit log that Admin can view, filtered by user and date. Audit entries are kept until an Admin deletes them. Admin can delete entries older than a date they choose, and that deletion is itself recorded as a new audit entry.
- Lead contact data (names, mobile numbers, emails) is never sent to any third-party service except the existing enquiry email notification.

### Reliability

- Portal data is backed up at least daily, and a backup can be restored with at most 24 hours of data lost.
- If a save fails, the user sees an error, and what they entered stays on screen so they can retry.

## Error Scenarios

| Scenario | Expected Behavior |
|----------|-------------------|
| Session expires while the user is filling in a form | On save, the user is asked to sign in again; after sign-in, the unsaved form content is restored |
| Two admins reassign the same lead at the same moment | One change wins; the other admin sees "This lead was just changed by <name>. Reload to see the latest" and nothing is overwritten silently |
| Salesperson is offline (no network) and taps Save | "No connection. Your lead has not been saved." Form content kept; no silent loss |
| Admin deactivates the only salesperson who owns leads | Leads move to Unassigned (AC-2.4); admin sees the count |
| Website enquiry arrives while the portal's data store is unavailable | The email notification is still sent; the enquiry is retried as a lead for up to 24 hours; if it still fails, the email is marked "Not added to CRM" |
| Agenda item scheduled for a lead that is then marked Won or Lost | The item stays; the agenda shows the lead's current status next to it |

## Open Questions

All resolved (2026-12-07):
- Multiple Admins: allowed. An Admin can create other Admin accounts (AC-2.1, AC-2.6).
- Releasing a lead: only Admin unassigns. A salesperson can request release (AC-4.7, AC-7.7).
- Retention: lead and audit data is kept until an Admin deletes it (FR-3, NFR Security).
- Platform constraint for planning: the portal's sign-in, data and server-side logic run on Firebase (user decision). The website's public pages may stay where they are hosted today; sdd-plan decides that.

## Out of Scope (Future Considerations)

- Attendance with location capture and spoofing protection for field staff.
- Support tickets, and linking support items to Won leads or customer records.
- Notifications (email, SMS, WhatsApp, push) for assignments and upcoming meetings.
- Calendar sync (Google or Outlook).
- Pipeline reports, conversion metrics and sales targets.
- Lead import from or export to spreadsheets.
- More roles (for example Manager or Accounts).
