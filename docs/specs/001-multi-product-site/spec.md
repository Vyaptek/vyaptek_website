# Feature 001: Multi-Product Website and Visual Refresh

**Status:** Approved
**Created:** 2026-12-07
**Branch:** `001-multi-product-site`
**Related:** [002-staff-portal-crm](../002-staff-portal-crm/spec.md) · [003-protected-installer-downloads](../003-protected-installer-downloads/spec.md)

---

## Problem Statement

The Vyaptek website presents a single product, Vyaptek HMS (hospital management). Vyaptek has now built a second product, Vyaptek PMS (Property Management Software). It currently serves restaurants, sweet shops and bars through three apps: Admin, POS (counter) and Captain (table ordering on phones). The website does not mention it. The HMS page also has a public "Download" button that fetches the installer from Vyaptek's code-hosting repository. That button shows the repository's address to anyone, and it will stop working once the repositories become private. The current design is also plain, and it should present Vyaptek as a modern product company.

## Goals

- A visitor can find and read about both Vyaptek HMS and Vyaptek PMS from the website, each on its own page with its own shareable address.
- The PMS page uses the PMS brand palette (Terracotta accent, Espresso Ink text, Warm Linen surfaces), and the HMS page keeps the HMS teal palette.
- No public page offers an installer download or reveals a code-hosting address.
- Every product page leads to an enquiry with that product already selected.
- The whole site gets a cleaner, simpler and more distinctive design, with smooth animations that never block reading or input.

## Non-Goals

- Staff sign-in, the CRM, and installer downloads for staff (features 002 and 003).
- Online purchase, pricing pages or payment.
- A blog, a careers page or multi-language content.
- A content-management screen for editing site text without a release.

## Users and Context

**Primary users:** Prospective customers: hospital administrators for HMS; owners of restaurants, sweet shops and bars for PMS. They arrive from search, from a shared link, or from a salesperson.
**Secondary users:** Vyaptek sales staff, who send product links to prospects and receive enquiries.
**Usage context:** On a phone (most often) or a desktop, usually a first visit, deciding whether to ask for a demo.
**User mental model:** "Vyaptek makes software for my kind of business. Show me what it does, and let me ask for a demo."

## User Stories

### Story 1: Discover Vyaptek's products

**As a** prospective customer
**I want** a home page that introduces Vyaptek and both of its products
**So that** I can go straight to the product that fits my business

**Acceptance criteria:**

- [ ] **AC-1.1** Given a visitor opens the site's root address When the page loads Then it shows a company introduction and one card each for Vyaptek HMS and Vyaptek PMS, each card with the product name, a one-line description and a link to that product's page
- [ ] **AC-1.2** Given a visitor is on any page When they open the navigation Then it lists Home, HMS, PMS and an enquiry action, and the current page is marked as active
- [ ] **AC-1.3** Given a visitor clicks the PMS card on the home page When the PMS page opens Then the browser address is the PMS page's own address, and opening that address directly in a new tab shows the same page

### Story 2: Read about HMS

**As a** hospital administrator
**I want** an HMS page that lists its modules and strengths
**So that** I can judge whether it fits my hospital

**Acceptance criteria:**

- [ ] **AC-2.1** Given a visitor opens the HMS page When it loads Then it shows the HMS hero, the six existing modules (Patient, OPD, IPD, Pharmacy & Store, Pathology & Radiology, Billing & Finance) and the four existing strengths, in the HMS teal palette
- [ ] **AC-2.2** Given a visitor is on the HMS page When they look at the hero and the call-to-action areas Then there is a "Request a demo" action and no "Download" action

### Story 3: Read about PMS in its own look

**As a** restaurant, sweet shop or bar owner
**I want** a PMS page in PMS's own colours that explains what it does
**So that** I recognise it as the product my outlet would use

**Acceptance criteria:**

- [ ] **AC-3.1** Given a visitor opens the PMS page When it loads Then its primary buttons, active navigation item and accent elements use the PMS Terracotta accent (#B54424 in light mode), headings use Espresso Ink (#1E1915), and no HMS teal colour appears in the page body
- [ ] **AC-3.2** Given a visitor is on the PMS page When they scroll through it Then it names the product "Vyaptek PMS — Property Management Software", states that it serves restaurants, sweet shops and bars, presents its three apps (Admin, POS, Captain), and shows at least these modules: counter billing and POS, kitchen order tickets (KOT), captain ordering from Android phones, menu and masters, billing and settlement, and reports
- [ ] **AC-3.3** Given a visitor is on the PMS page When they read the strengths section Then it states that PMS runs on the outlet's own PC and local network and keeps billing when the internet is down
- [ ] **AC-3.4** Given a visitor moves from the PMS page to the HMS page When the HMS page loads Then the HMS teal palette is shown and no PMS Terracotta remains in the page body
- [ ] **AC-3.5** Given a visitor views the PMS apps section When it scrolls into view Then it shows real screenshots of the Admin, POS and Captain apps, taken from the running apps, presented with animation (for example screens sliding inside device frames); with reduce-motion on (AC-6.2) the screenshots are shown still

### Story 4: Ask for a demo of a specific product

**As a** prospective customer
**I want** the enquiry form to know which product I came from
**So that** I don't have to explain it, and the right salesperson can follow up

**Acceptance criteria:**

- [ ] **AC-4.1** Given a visitor is on the PMS page When they click "Request a demo" Then the enquiry form opens with Product set to PMS, and the visitor can change it to HMS or "Both"
- [ ] **AC-4.2** Given a visitor opens the enquiry form from the home page When the form appears Then Product has no preselection and must be chosen before submitting
- [ ] **AC-4.3** Given a visitor has filled in business name, city, name, a 10-digit mobile number and a product When they submit Then the form shows an in-page success message (not a browser alert), and the notification email sent to Vyaptek includes the selected product
- [ ] **AC-4.4** Given a visitor submits the form with an empty mobile number or one that is not 10 digits When they press Submit Then the form is not sent and the mobile field shows "Enter a 10-digit mobile number"

### Story 5: Keep installers and repositories private

**As** Vyaptek
**I want** no public page to link to an installer or a code-hosting repository
**So that** installers go only to customers through staff, and private repository addresses are never revealed

**Acceptance criteria:**

- [ ] **AC-5.1** Given the published site When every public page is loaded and its page content, links and network requests are inspected Then none contains the text "github.com", "api.github.com" or a link to an installer file (.exe, .msi, .zip)
- [ ] **AC-5.2** Given a visitor on any public page When they look for a way to get the software Then the only path offered is "Request a demo" or the enquiry form

### Story 6: A clean, modern, animated design

**As a** prospective customer
**I want** a site that looks clean and current and moves smoothly
**So that** I trust Vyaptek as a serious software company

**Acceptance criteria:**

- [ ] **AC-6.1** Given a visitor scrolls a product page When a section enters the viewport Then its content appears with an entrance animation of 600 ms or less, and the content is readable and clickable before the animation finishes
- [ ] **AC-6.2** Given a visitor's device has "reduce motion" turned on When any page loads or scrolls Then no entrance, parallax or looping animation plays, and all content is shown at once
- [ ] **AC-6.3** Given the site is viewed at widths of 360 px, 768 px and 1440 px When each page is loaded Then no content is cut off, nothing scrolls sideways, and every button is at least 44 × 44 px
- [ ] **AC-6.4** Given any page When an automated contrast audit runs Then all text meets WCAG 2.1 AA contrast (4.5:1 for body text, 3:1 for large text) in both product palettes
- [ ] **AC-6.5** Given a keyboard-only visitor When they tab through any page Then every interactive element receives a visible focus indicator in tab order, and the enquiry form can be opened, filled, submitted and closed without a mouse
- [ ] **AC-6.6** Given a visitor on the home page When they choose HMS or PMS in the product switcher Then the showcase area switches to that product's headline, key modules and screenshots, the home page's accent colours change to that product's palette with a transition of 400 ms or less, and a "View <product>" link goes to that product's page
- [ ] **AC-6.7** Given the product switcher When it is operated with the keyboard (arrow keys, or Tab and Enter) Then it switches products the same way, and a screen reader announces the selected product

## Functional Requirements

### FR-1: Product pages

**Must:**
- Give each product (HMS, PMS) its own page with a stable, shareable address that loads correctly when opened directly or refreshed.
- Keep each product's page content in one place per product: name, hero text, apps, modules, strengths, palette and demo media (screenshots), so that a third product can be added without changing the shared page layout.
- Give each page its own title, description and share preview (title, description and image) so a link sent on WhatsApp or email shows the right product.
- Show each product page in that product's palette: HMS teal (current), PMS Terracotta / Espresso Ink / Warm Linen, as defined in the PMS design system (vyaptek-pms-server `docs/specs/008-ui-design-system/SPEC-pms-ui.md`).

**Must not:**
- Mix one product's accent colour into the other product's page body.

### FR-2: Home page

**Must:**
- Introduce Vyaptek and show both products with links to their pages.
- Feature a product switcher (AC-6.6, AC-6.7) that previews either product in its own palette.
- Show the contact email info@vyaptek.com in the footer. No phone number is shown.
- Offer "Request a demo" with no product preselected.

### FR-3: Enquiry

**Must:**
- Collect business name, city, contact name, 10-digit mobile number, email (optional), product (HMS, PMS or Both) and message (optional).
- Preselect the product when the form is opened from a product page.
- Keep sending each enquiry as an email notification to Vyaptek, delivered to info@vyaptek.com. Feature 002 adds creating a CRM lead.
- Show success and failure messages inside the page.

**Must not:**
- Use browser alert dialogs.
- Put any personal or internal email address in the code shipped to visitors' browsers (the notification service is addressed by an alias).

### FR-4: No public downloads

**Must:**
- Remove every download button, installer link and code-hosting reference from public pages and from the code shipped to visitors' browsers.

**Must not:**
- Call any code-hosting service from a visitor's browser.

### FR-5: Visual refresh

**Must:**
- Apply one consistent design language (type scale, spacing, radius, shadows, motion) across the home page, both product pages, the footer and the enquiry form. Only the palette differs between products.
- Respect the device's reduce-motion setting.
- Support widths from 360 px to 1920 px.

## Non-Functional Requirements

### Performance

- On a mid-range phone over a simulated 4G connection, each page's largest content appears within 2.5 s and the layout shift score stays at or below 0.1.
- Animations run without visible stutter: no frame takes longer than 50 ms during scroll on a mid-range phone.

### Security

- Public pages contain no installer links, repository addresses or access tokens (AC-5.1).

### Reliability

- If the enquiry email service is unreachable, the visitor sees "We couldn't send your enquiry. Please email us at info@vyaptek.com or try again." Everything the visitor typed stays in the form.

## Error Scenarios

| Scenario | Expected Behavior |
|----------|-------------------|
| Visitor opens an address that matches no page | A "Page not found" page in the site's design, with links to Home, HMS and PMS |
| Enquiry submission fails (network or service error) | In-page error message with info@vyaptek.com; form contents kept; Submit enabled again |
| Visitor double-clicks Submit | Only one enquiry is sent; the button is disabled while sending |
| A product screenshot is missing or fails to load | The device frame stays in place without the image; the page layout does not break |

## Open Questions

All resolved (2026-12-07; revised 2026-12-08 after review: demo video deferred, enquiries go to info@vyaptek.com via an alias, share previews added):
- Product name: "Vyaptek PMS — Property Management Software", currently for restaurants, sweet shops and bars. The HMS product is named "Vyaptek HMS".
- PMS media: screenshots are captured from the running Admin, POS and Captain apps (vyaptek-repos) and presented with animation (AC-3.5).
- Contact: show only info@vyaptek.com.
- Signature home-page element: a product switcher (AC-6.6, AC-6.7).

## Out of Scope (Future Considerations)

- Demo videos on product pages (screenshots only for now; revisit once videos are recorded).

- Pricing, plans and online purchase.
- Customer testimonials and case studies (can be added once there is content).
- A dark-mode toggle for the public site.
- Multi-language pages (Hindi and others).
