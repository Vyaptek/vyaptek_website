# Implementation Plan: Multi-Product Website and Visual Refresh

**Spec:** docs/specs/001-multi-product-site/spec.md (Approved 2026-12-07)
**Decisions:** none (no ADRs; technical choices recorded per phase below)
**Created:** 2026-12-07

## Context

Today the site is a one-page React + Vite app on GitHub Pages (www.vyaptek.com) that shows only Vyaptek HMS. Its "Download for Windows" button calls the public GitHub API for `Vyaptek/hms_installer`, which reveals the repository's address and will break once the repository goes private. Spec 001 adds a Vyaptek PMS page in the PMS palette, gives each product its own address, removes every public download, adds the product to the enquiry, and refreshes the design: clean, animated, accessible, with a product switcher on the home page.

## Global Constraints

- Product names: "Vyaptek HMS — Hospital Management System", "Vyaptek PMS — Property Management Software". PMS serves restaurants, sweet shops and bars.
- Addresses: `/` (home), `/hms/`, `/pms/`. GitHub Pages serves `404.html` for any other address.
- PMS palette (light): accent `#B54424`, hover `#96361B`, ink `#1E1915`, secondary `#5A4F45`, canvas `#FAF7F2`, soft `#FCECE7`, border `#DED4C5`, control border `#8F8273`.
- HMS palette: accent `#0F766E` (current teal), hover `#115E59`, ink `#0F172A`, secondary `#475569`, canvas `#F8FAFC`, soft `#E6F4F1`.
- Contact: only `info@vyaptek.com`. No phone number or address anywhere. Enquiry notifications go to `info@vyaptek.com` through a FormSubmit alias; no personal or internal email address ships to the browser.
- No public page or shipped file may contain `github.com`, `api.github.com`, `githubusercontent` or a link to an `.exe`, `.msi` or `.zip`.
- Entrance animation of 600 ms or less (0.45 s duration plus at most 0.15 s delay). Theme transition of 400 ms or less (0.3 s). With reduce-motion on: no entrance, parallax or looping animation.
- Widths 360–1920 px with no sideways scroll. Every button, tab and nav or footer link is at least 44 × 44 px.
- WCAG 2.1 AA contrast in both palettes. Visible focus indicator on every interactive element.
- No browser `alert`, `confirm` or `prompt`.
- Hosting stays GitHub Pages (`npm run deploy`). No new runtime dependencies; dev dependencies only for testing.

---

## Goal

A multi-page static site with a home page, an HMS page and a PMS page in their own palettes, a product-aware enquiry dialog, no public downloads, and a consistent animated design that passes an automated acceptance suite.

**Technical approach (traceable to spec):**
- **Multi-page Vite build** (FR-1, AC-1.3): `index.html`, `hms/index.html`, `pms/index.html` and `404.html` each mount the same React entry with a `data-page` attribute. Real files per address load directly on GitHub Pages with HTTP 200 and their own `<title>`, with no router dependency. GitHub Pages serves `404.html` for unknown addresses (Error Scenarios).
- **Themes as CSS custom properties** (FR-1, FR-5): `[data-theme="hms" | "pms"]` blocks. Product pages fix the theme. The home switcher changes it (AC-6.6).
- **Native `<dialog>`** for the enquiry (AC-6.5): built-in focus containment, Escape to close and focus return, with no new library.
- **framer-motion (already a dependency)** wrapped once in `Reveal`, which renders a plain `div` when reduce-motion is on (AC-6.1, AC-6.2).
- **Tests:** Vitest + Testing Library for units. Playwright + axe for the acceptance suite. Lighthouse (via npx, nothing installed) for NFR Performance.

**Pre-implementation gates:**
- Simplicity: three units of work (site shell and pages, enquiry, design system). No new runtime dependencies. ✅
- Anti-abstraction: framer-motion, `<dialog>` and CSS variables used directly. One `ProductConfig` model feeds every page. `Reveal` is the only wrapper, and it exists because of the reduce-motion requirement. ✅
- Integration-first: there is no API. The only external contract is the enquiry POST, written as a test in Phase 2. The acceptance suite is written first, in Phase 0. ✅

---

## Phase 0: Tooling and Acceptance Suite First

**Implements:** test harness for all FRs | **Satisfies:** sets up the checks for AC-1.1–AC-6.7
**Files:** `package.json`, `vite.config.ts`, `hms/index.html`, `pms/index.html`, `404.html` (stubs, replaced in Phase 3), `playwright.config.ts`, `src/test/setup.ts`, `e2e/helpers.ts`, `e2e/routes.spec.ts`, `e2e/privacy.spec.ts`, `e2e/theme.spec.ts`, `e2e/a11y.spec.ts`, `e2e/layout.spec.ts`, `e2e/motion.spec.ts`, `e2e/enquiry.spec.ts`, `e2e/media.spec.ts`, `.gitignore`
**Interfaces:** Consumes: nothing. Produces: `npm test` (Vitest), `npm run test:e2e` (Playwright against `vite preview` on :4173), `npm run typecheck`. The e2e suite relies on these DOM hooks, which later phases must provide: `data-page` root, `nav[aria-label="Main"]`, `aria-current="page"`, `.hero .btn-primary`, `[data-testid="product-card"|"module-card"|"feature-card"|"device-frame"]`, `[data-reveal]`, `#modules`, `#apps`, `role=tablist/tab/tabpanel` for the switcher, `.sr-only[aria-live]`, `dialog[aria-label="Request a demo"]`, form labels "Business name", "City", "Your name", "Mobile number", "Email (optional)", "Message (optional)", radios "Vyaptek HMS" / "Vyaptek PMS" / "Both", ids `enquiry-<field>`, button "Send enquiry", `.enquiry-done`.

Lock down every acceptance criterion as an executable check before any feature code changes.

- [ ] Install dev dependencies:
  ```bash
  npm i -D vitest@^2.1.9 jsdom@^25 @testing-library/react@^16 @testing-library/dom@^10 @testing-library/user-event@^14 @testing-library/jest-dom@^6 @playwright/test@^1 @axe-core/playwright@^4
  npx playwright install chromium
  ```
- [ ] Add scripts to `package.json` (keep the existing ones):
  ```json
  "typecheck": "tsc --noEmit -p tsconfig.json",
  "test": "vitest run",
  "test:watch": "vitest",
  "test:e2e": "playwright test",
  "capture:screenshots": "node scripts/capture-screenshots.mjs"
  ```
- [ ] Replace `vite.config.ts`:
  ```ts
  /// <reference types="vitest" />
  import { resolve } from 'node:path'
  import { defineConfig } from 'vite'
  import react from '@vitejs/plugin-react'
  import tsconfigPaths from 'vite-tsconfig-paths'

  // One HTML file per public address so each loads directly on GitHub Pages (spec 001 FR-1, AC-1.3).
  export default defineConfig({
    plugins: [react(), tsconfigPaths()],
    base: '/',
    appType: 'mpa',
    build: {
      rollupOptions: {
        input: {
          main: resolve(__dirname, 'index.html'),
          hms: resolve(__dirname, 'hms/index.html'),
          pms: resolve(__dirname, 'pms/index.html'),
          notFound: resolve(__dirname, '404.html'),
        },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
    },
  })
  ```
- [ ] Create stub entries so the multi-page build succeeds from this phase on (Phase 3 replaces them):
  ```bash
  mkdir -p hms pms
  sed 's|<div id="root"></div>|<div id="root" data-page="hms"></div>|' index.html > hms/index.html
  sed 's|<div id="root"></div>|<div id="root" data-page="pms"></div>|' index.html > pms/index.html
  sed 's|<div id="root"></div>|<div id="root" data-page="not-found"></div>|' index.html > 404.html
  npm run build
  ```
  Expect: the build succeeds and `dist/` contains `index.html`, `hms/index.html`, `pms/index.html` and `404.html` (each still shows the old single-page site until Phase 3).
- [ ] Create `src/test/setup.ts`:
  ```ts
  import '@testing-library/jest-dom/vitest';
  import { afterEach } from 'vitest';
  import { cleanup } from '@testing-library/react';

  afterEach(() => cleanup());

  if (!window.matchMedia) {
    window.matchMedia = (query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList;
  }

  if (!('IntersectionObserver' in window)) {
    class NoopIntersectionObserver {
      root = null;
      rootMargin = '';
      thresholds: number[] = [];
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() { return []; }
    }
    Object.assign(window, { IntersectionObserver: NoopIntersectionObserver });
  }
  ```
- [ ] Create `playwright.config.ts`:
  ```ts
  import { defineConfig, devices } from '@playwright/test';

  export default defineConfig({
    testDir: 'e2e',
    fullyParallel: true,
    reporter: 'list',
    use: { baseURL: 'http://localhost:4173', trace: 'retain-on-failure' },
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
    webServer: {
      command: 'npm run build && npx vite preview --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  });
  ```
- [ ] Create `e2e/helpers.ts`:
  ```ts
  import type { Page } from '@playwright/test';

  export const PAGES = ['/', '/hms/', '/pms/', '/404.html'] as const;
  export const HMS_MARKERS = ['15, 118, 110', '17, 94, 89', '20, 184, 166', '230, 244, 241'];
  export const PMS_MARKERS = ['181, 68, 36', '150, 54, 27', '224, 113, 79', '252, 236, 231'];

  /** Every computed colour value used by `selector` and its descendants. */
  export async function colorsIn(page: Page, selector: string): Promise<string[]> {
    return page.evaluate((sel) => {
      const out = new Set<string>();
      for (const el of document.querySelectorAll(`${sel}, ${sel} *`)) {
        const cs = getComputedStyle(el);
        for (const v of [cs.color, cs.backgroundColor, cs.backgroundImage, cs.borderTopColor, cs.borderRightColor,
          cs.borderBottomColor, cs.borderLeftColor, cs.outlineColor, cs.fill, cs.stroke, cs.boxShadow]) {
          if (v && v !== 'none') out.add(v);
        }
      }
      return [...out];
    }, selector);
  }

  export function findMarkers(colors: string[], markers: string[]): string[] {
    return colors.filter((c) => markers.some((m) => c.includes(m)));
  }

  export async function scrollThrough(page: Page): Promise<void> {
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 400) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 50));
      }
      window.scrollTo(0, 0);
    });
  }

  export async function tabTo(page: Page, selector: string, max = 60): Promise<void> {
    for (let i = 0; i < max; i++) {
      await page.keyboard.press('Tab');
      if (await page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector)) return;
    }
    throw new Error(`Could not reach ${selector} with Tab`);
  }

  export async function mockEnquiry(page: Page, opts: { status?: number; delayMs?: number } = {}): Promise<unknown[]> {
    const bodies: unknown[] = [];
    await page.route('https://formsubmit.co/**', async (route) => {
      bodies.push(route.request().postDataJSON());
      if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
      const failed = (opts.status ?? 200) >= 400;
      await route.fulfill({
        status: opts.status ?? 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: failed ? 'false' : 'true' }),
      });
    });
    return bodies;
  }
  ```
- [ ] Create `e2e/routes.spec.ts`:
  ```ts
  import { test, expect } from '@playwright/test';

  test('AC-1.1 home introduces Vyaptek and shows both product cards', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const cards = page.getByTestId('product-card');
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(0)).toContainText('Vyaptek HMS');
    await expect(cards.nth(1)).toContainText('Vyaptek PMS');
    await expect(cards.nth(0).getByRole('link')).toHaveAttribute('href', '/hms/');
    await expect(cards.nth(1).getByRole('link')).toHaveAttribute('href', '/pms/');
  });

  test('AC-1.2 navigation lists pages and marks the active one', async ({ page }) => {
    for (const [path, active] of [['/', 'Home'], ['/hms/', 'HMS'], ['/pms/', 'PMS']] as const) {
      await page.goto(path);
      const nav = page.getByRole('navigation', { name: 'Main' });
      for (const label of ['Home', 'HMS', 'PMS']) {
        await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
      }
      await expect(nav.getByRole('button', { name: 'Request a demo' })).toBeVisible();
      await expect(nav.getByRole('link', { name: active, exact: true })).toHaveAttribute('aria-current', 'page');
    }
  });

  test('AC-1.3 PMS card opens /pms/, which also loads directly', async ({ page, context }) => {
    await page.goto('/');
    await page.getByTestId('product-card').nth(1).getByRole('link').click();
    await expect(page).toHaveURL(/\/pms\/$/);
    const fresh = await context.newPage();
    const res = await fresh.goto('/pms/');
    expect(res?.status()).toBe(200);
    await expect(fresh.getByText('Vyaptek PMS — Property Management Software')).toBeVisible();
  });

  test('AC-2.1 HMS page shows six modules and four strengths in teal', async ({ page }) => {
    await page.goto('/hms/');
    await expect(page.getByTestId('module-card')).toHaveCount(6);
    for (const t of ['Patient Management', 'OPD Management', 'IPD Management', 'Pharmacy & Store', 'Pathology & Radiology', 'Billing & Finance']) {
      await expect(page.getByTestId('module-card').filter({ hasText: t })).toHaveCount(1);
    }
    await expect(page.getByTestId('feature-card')).toHaveCount(4);
    await expect(page.locator('.hero .btn-primary')).toHaveCSS('background-color', 'rgb(15, 118, 110)');
  });

  test('AC-2.2 HMS hero offers Request a demo and no Download', async ({ page }) => {
    await page.goto('/hms/');
    await expect(page.locator('.hero').getByRole('button', { name: 'Request a demo' })).toBeVisible();
    await expect(page.getByText(/download/i)).toHaveCount(0);
  });

  test('AC-3.2 PMS page names the product, audience, apps and modules', async ({ page }) => {
    await page.goto('/pms/');
    await expect(page.getByText('Vyaptek PMS — Property Management Software')).toBeVisible();
    await expect(page.locator('.hero')).toContainText('restaurants, sweet shops and bars');
    for (const app of ['Admin', 'POS', 'Captain']) {
      await expect(page.locator('#apps').getByRole('heading', { name: app, exact: true })).toBeVisible();
    }
    for (const t of ['Counter billing & POS', 'Kitchen order tickets (KOT)', 'Captain ordering', 'Menu & masters', 'Billing & settlement', 'Reports']) {
      await expect(page.getByTestId('module-card').filter({ hasText: t })).toHaveCount(1);
    }
  });

  test('AC-3.3 PMS strengths mention own PC, local network and offline billing', async ({ page }) => {
    await page.goto('/pms/');
    const features = page.locator('#features');
    await expect(features).toContainText('own PC and local network');
    await expect(features).toContainText('internet is down');
  });

  test('Error scenario: unknown address shows Page not found with links', async ({ page }) => {
    await page.goto('/404.html');
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    const main = page.locator('main');
    await expect(main.getByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/');
    await expect(main.getByRole('link', { name: 'Vyaptek HMS' })).toHaveAttribute('href', '/hms/');
    await expect(main.getByRole('link', { name: 'Vyaptek PMS' })).toHaveAttribute('href', '/pms/');
  });
  ```
- [ ] Create `e2e/privacy.spec.ts`:
  ```ts
  import { readdirSync, readFileSync, statSync } from 'node:fs';
  import { join } from 'node:path';
  import { test, expect } from '@playwright/test';
  import { PAGES, scrollThrough } from './helpers';

  const FORBIDDEN = /github\.com|githubusercontent|\.exe\b|\.msi\b|\.zip\b/i;

  function filesIn(dir: string): string[] {
    return readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? filesIn(p) : [p];
    });
  }

  for (const path of PAGES) {
    test(`AC-5.1 ${path} has no repository or installer references`, async ({ page }) => {
      const urls: string[] = [];
      page.on('request', (r) => urls.push(r.url()));
      await page.goto(path);
      await scrollThrough(page);
      await page.waitForLoadState('networkidle');
      expect(await page.content()).not.toMatch(FORBIDDEN);
      expect(urls.filter((u) => FORBIDDEN.test(u))).toEqual([]);
    });

    test(`AC-5.2 ${path} offers only Request a demo`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByText(/download/i)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Request a demo' }).first()).toBeVisible();
    });
  }

  test('AC-5.1 shipped files contain no repository address', () => {
    const hits = filesIn('dist')
      .filter((f) => /\.(html|js|css|json|txt)$/.test(f))
      .filter((f) => /github\.com|githubusercontent/i.test(readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });

  test('FR-3 shipped files contain no personal mailbox', () => {
    const hits = filesIn('dist')
      .filter((f) => /\.(html|js|css|json|txt)$/.test(f))
      .filter((f) => /@(gmail|yahoo|outlook|hotmail)\./i.test(readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });
  ```
- [ ] Create `e2e/theme.spec.ts`:
  ```ts
  import { test, expect } from '@playwright/test';
  import { colorsIn, findMarkers, HMS_MARKERS, PMS_MARKERS } from './helpers';

  test.beforeEach(async ({ page }) => { await page.emulateMedia({ reducedMotion: 'reduce' }); });

  test('AC-3.1 PMS page uses Terracotta and Espresso Ink, no teal in the body', async ({ page }) => {
    await page.goto('/pms/');
    await expect(page.locator('.hero .btn-primary')).toHaveCSS('background-color', 'rgb(181, 68, 36)');
    await expect(page.locator('h1')).toHaveCSS('color', 'rgb(30, 25, 21)');
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'PMS', exact: true }))
      .toHaveCSS('color', 'rgb(181, 68, 36)');
    expect(findMarkers(await colorsIn(page, 'main'), HMS_MARKERS)).toEqual([]);
  });

  test('AC-3.4 moving from PMS to HMS drops every Terracotta colour', async ({ page }) => {
    await page.goto('/pms/');
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'HMS', exact: true }).click();
    await expect(page).toHaveURL(/\/hms\/$/);
    await expect(page.locator('.hero .btn-primary')).toHaveCSS('background-color', 'rgb(15, 118, 110)');
    expect(findMarkers(await colorsIn(page, 'main'), PMS_MARKERS)).toEqual([]);
  });

  test('AC-6.6 product switcher swaps showcase and palette within 400 ms', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    await expect(page.locator('.home-hero .btn-primary')).toHaveCSS('background-color', 'rgb(15, 118, 110)');
    await page.getByRole('tab', { name: 'Vyaptek PMS' }).click();
    const panel = page.getByRole('tabpanel');
    await expect(panel.getByRole('heading', { name: 'Vyaptek PMS' })).toBeVisible();
    await expect(panel.getByRole('link', { name: 'View Vyaptek PMS' })).toHaveAttribute('href', '/pms/');
    await expect(panel.getByRole('img')).toHaveAttribute('alt', /Vyaptek PMS/);
    await page.waitForTimeout(400);
    // Read once: toHaveCSS would keep retrying for 5 s and hide a slow transition.
    expect(await page.locator('.home-hero .btn-primary').evaluate((el) => getComputedStyle(el).backgroundColor))
      .toBe('rgb(181, 68, 36)');
  });
  ```
- [ ] Create `e2e/a11y.spec.ts`:
  ```ts
  import AxeBuilder from '@axe-core/playwright';
  import { test, expect, type Page } from '@playwright/test';
  import { mockEnquiry, PAGES, tabTo } from './helpers';

  async function violations(page: Page, include?: string) {
    let builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
    if (include) builder = builder.include(include);
    const r = await builder.analyze();
    return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  }

  test.beforeEach(async ({ page }) => { await page.emulateMedia({ reducedMotion: 'reduce' }); });

  for (const path of PAGES) {
    test(`AC-6.4 ${path} passes WCAG 2.1 AA checks`, async ({ page }) => {
      await page.goto(path);
      expect(await violations(page)).toEqual([]);
    });
  }

  test('AC-6.4 home in PMS palette passes WCAG 2.1 AA checks', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('tab', { name: 'Vyaptek PMS' }).click();
    expect(await violations(page)).toEqual([]);
  });

  test('AC-6.4 enquiry dialog passes WCAG 2.1 AA checks', async ({ page }) => {
    await page.goto('/pms/');
    await page.locator('.hero').getByRole('button', { name: 'Request a demo' }).click();
    expect(await violations(page, 'dialog')).toEqual([]);
  });

  for (const path of ['/', '/hms/', '/pms/']) {
    test(`AC-6.5 ${path} every tab stop shows a focus indicator`, async ({ page }) => {
      await page.goto(path);
      const seen = new Set<string>();
      for (let i = 0; i < 80; i++) {
        await page.keyboard.press('Tab');
        const f = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return null;
          const cs = getComputedStyle(el);
          return { html: el.outerHTML.slice(0, 80), style: cs.outlineStyle, width: cs.outlineWidth };
        });
        // Stop once focus leaves the page or wraps back to an element already checked.
        if (!f || seen.has(f.html)) break;
        seen.add(f.html);
        expect(f.style, f.html).not.toBe('none');
        expect(f.width, f.html).not.toBe('0px');
      }
      expect(seen.size).toBeGreaterThan(5);
    });
  }

  test('AC-6.5 enquiry can be opened, filled, sent and closed by keyboard', async ({ page }) => {
    const bodies = await mockEnquiry(page);
    await page.goto('/hms/');
    await tabTo(page, '.hero .btn-primary');
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Request a demo' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Vyaptek HMS')).toBeChecked();
    for (const [id, value] of [['businessName', 'City Care'], ['city', 'Kanpur'], ['name', 'Ravi'], ['mobile', '9876543210']]) {
      await tabTo(page, `#enquiry-${id}`);
      await page.keyboard.type(value);
    }
    await tabTo(page, 'button[type="submit"]');
    await page.keyboard.press('Enter');
    await expect(dialog.locator('.enquiry-done')).toBeVisible();
    expect(bodies).toHaveLength(1);
    await tabTo(page, '.enquiry-done button');
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(page.locator('.hero .btn-primary')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('AC-6.7 product switcher works by keyboard and announces the product', async ({ page }) => {
    await page.goto('/');
    await tabTo(page, '[role="tab"][aria-selected="true"]');
    await page.keyboard.press('ArrowRight');
    const pms = page.getByRole('tab', { name: 'Vyaptek PMS' });
    await expect(pms).toHaveAttribute('aria-selected', 'true');
    await expect(pms).toBeFocused();
    await expect(page.locator('.sr-only[aria-live="polite"]')).toHaveText('Showing Vyaptek PMS');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('tab', { name: 'Vyaptek HMS' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.sr-only[aria-live="polite"]')).toHaveText('Showing Vyaptek HMS');
  });
  ```
- [ ] Create `e2e/layout.spec.ts`:
  ```ts
  import { test, expect } from '@playwright/test';
  import { PAGES } from './helpers';

  for (const width of [360, 768, 1440]) {
    for (const path of PAGES) {
      test(`AC-6.3 ${path} at ${width}px has no overflow and 44px targets`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto(path);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBe(0);
        const small = await page.$$eval('button, .btn, [role="tab"], a.nav-link, footer a', (els) =>
          els
            .filter((el) => {
              const r = el.getBoundingClientRect();
              const cs = getComputedStyle(el);
              return cs.visibility !== 'hidden' && r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44);
            })
            .map((el) => el.outerHTML.slice(0, 120)));
        expect(small).toEqual([]);
      });
    }
  }
  ```
- [ ] Create `e2e/motion.spec.ts`:
  ```ts
  import { test, expect } from '@playwright/test';
  import { scrollThrough } from './helpers';

  test('AC-6.1 sections animate in within 600 ms and stay clickable', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/pms/');
    const reveals = page.locator('#modules [data-reveal]');
    expect(await reveals.last().evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
    await page.locator('#modules').evaluate((el) => el.scrollIntoView({ behavior: 'instant', block: 'start' }));
    expect(await reveals.first().evaluate((el) => getComputedStyle(el).pointerEvents)).not.toBe('none');
    await page.waitForTimeout(700);
    // Only elements at least 20% visible have crossed Reveal's `amount: 0.2` threshold.
    const opacities = await reveals.evaluateAll((els) =>
      els
        .filter((el) => {
          const r = el.getBoundingClientRect();
          const visible = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
          return r.height > 0 && visible / r.height >= 0.2;
        })
        .map((el) => getComputedStyle(el).opacity));
    expect(opacities.length).toBeGreaterThan(0);
    expect(opacities.every((o) => o === '1')).toBe(true);
  });

  for (const path of ['/', '/hms/', '/pms/']) {
    test(`AC-6.2 ${path} shows everything at once with reduce motion`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(path);
      const states = await page.locator('[data-reveal]').evaluateAll((els) =>
        els.map((el) => ({ o: getComputedStyle(el).opacity, t: getComputedStyle(el).transform })));
      expect(states.length).toBeGreaterThan(0);
      expect(states.every((s) => s.o === '1' && s.t === 'none')).toBe(true);
      await scrollThrough(page);
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    });
  }
  ```
- [ ] Create `e2e/enquiry.spec.ts`:
  ```ts
  import { test, expect, type Locator, type Page } from '@playwright/test';
  import { mockEnquiry } from './helpers';

  async function fillRequired(dialog: Locator, mobile = '9876543210') {
    await dialog.getByLabel('Business name').fill('Spice Route');
    await dialog.getByLabel('City').fill('Kanpur');
    await dialog.getByLabel('Your name').fill('Asha Verma');
    await dialog.getByLabel('Mobile number').fill(mobile);
  }

  const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Request a demo' });

  test('AC-4.1 PMS page preselects PMS and allows changing it', async ({ page }) => {
    await page.goto('/pms/');
    await page.locator('.hero').getByRole('button', { name: 'Request a demo' }).click();
    const dialog = dialogOf(page);
    await expect(dialog.getByLabel('Vyaptek PMS')).toBeChecked();
    await dialog.getByLabel('Vyaptek HMS').check();
    await expect(dialog.getByLabel('Vyaptek HMS')).toBeChecked();
    await dialog.getByLabel('Both').check();
    await expect(dialog.getByLabel('Both')).toBeChecked();
  });

  test('AC-4.2 home enquiry has no product and requires one', async ({ page }) => {
    const bodies = await mockEnquiry(page);
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Request a demo' }).click();
    const dialog = dialogOf(page);
    for (const label of ['Vyaptek HMS', 'Vyaptek PMS', 'Both']) await expect(dialog.getByLabel(label)).not.toBeChecked();
    await fillRequired(dialog);
    await dialog.getByRole('button', { name: 'Send enquiry' }).click();
    await expect(dialog.getByText('Choose a product')).toBeVisible();
    expect(bodies).toHaveLength(0);
  });

  test('AC-4.3 valid enquiry shows in-page success and sends the product', async ({ page }) => {
    const browserDialogs: string[] = [];
    page.on('dialog', async (d) => { browserDialogs.push(d.message()); await d.dismiss(); });
    const bodies = await mockEnquiry(page);
    await page.goto('/pms/');
    await page.locator('.hero').getByRole('button', { name: 'Request a demo' }).click();
    const dialog = dialogOf(page);
    await fillRequired(dialog);
    await dialog.getByRole('button', { name: 'Send enquiry' }).click();
    await expect(dialog.getByRole('status')).toContainText('Thank you');
    expect((bodies[0] as { product: string }).product).toBe('Vyaptek PMS');
    expect(browserDialogs).toEqual([]);
    await dialog.getByRole('button', { name: 'Close', exact: true }).first().click();
    await expect(dialog).toBeHidden();
  });

  for (const mobile of ['', '12345', '98765432101']) {
    test(`AC-4.4 mobile "${mobile}" is rejected`, async ({ page }) => {
      const bodies = await mockEnquiry(page);
      await page.goto('/pms/');
      await page.locator('.hero').getByRole('button', { name: 'Request a demo' }).click();
      const dialog = dialogOf(page);
      await fillRequired(dialog, mobile);
      await dialog.getByRole('button', { name: 'Send enquiry' }).click();
      await expect(dialog.getByText('Enter a 10-digit mobile number')).toBeVisible();
      expect(bodies).toHaveLength(0);
    });
  }

  test('Error scenario: failed submission keeps input and shows the email', async ({ page }) => {
    await mockEnquiry(page, { status: 500 });
    await page.goto('/pms/');
    await page.locator('.hero').getByRole('button', { name: 'Request a demo' }).click();
    const dialog = dialogOf(page);
    await fillRequired(dialog);
    await dialog.getByRole('button', { name: 'Send enquiry' }).click();
    await expect(dialog.getByRole('alert')).toContainText('info@vyaptek.com');
    await expect(dialog.getByLabel('Business name')).toHaveValue('Spice Route');
    await expect(dialog.getByRole('button', { name: 'Send enquiry' })).toBeEnabled();
  });

  test('Error scenario: double-click sends one enquiry', async ({ page }) => {
    const bodies = await mockEnquiry(page, { delayMs: 800 });
    await page.goto('/pms/');
    await page.locator('.hero').getByRole('button', { name: 'Request a demo' }).click();
    const dialog = dialogOf(page);
    await fillRequired(dialog);
    await dialog.getByRole('button', { name: 'Send enquiry' }).dblclick();
    await expect(dialog.getByRole('status')).toContainText('Thank you');
    expect(bodies).toHaveLength(1);
  });
  ```
- [ ] Create `e2e/media.spec.ts`:
  ```ts
  import { test, expect } from '@playwright/test';

  test('AC-3.5 PMS apps section shows real Admin, POS and Captain screenshots', async ({ page }) => {
    await page.goto('/pms/');
    const apps = page.locator('#apps');
    await apps.scrollIntoViewIfNeeded();
    for (const name of ['Admin', 'POS', 'Captain']) {
      const img = apps.getByRole('img', { name: new RegExp(`^Vyaptek PMS ${name} app`) });
      await expect(img).toBeVisible();
      await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
    }
  });

  test('Error scenario: a missing screenshot does not break the layout', async ({ page }) => {
    await page.route('**/products/pms/admin.jpg', (r) => r.abort());
    await page.goto('/pms/');
    const apps = page.locator('#apps');
    await apps.scrollIntoViewIfNeeded();
    await expect(apps.getByTestId('device-frame')).toHaveCount(3);
    await expect(apps.getByRole('img', { name: /^Vyaptek PMS Admin app/ })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
  ```
- [ ] Append to `.gitignore`:
  ```
  # Playwright and screenshot capture
  test-results/
  playwright-report/
  .screenshots-profile/
  ```
- [ ] Run: `npm run test:e2e` — expect: the server starts and tests run, then FAIL. Most tests fail because hooks such as `product-card`, the `/hms/` content and the dialog don't exist yet. `AC-5.1 shipped files` fails because `useLatestRelease.ts` ships `github.com`. `FR-3 shipped files contain no personal mailbox` fails because the old `EnquiryForm.tsx` ships a Gmail address (fixed in Phase 2).
- [ ] Commit: `test(001): add acceptance suite and test tooling for multi-product site`

---

## Phase 1: Product Screenshots (user-assisted)

**Implements:** FR-1 (demo media) | **Satisfies:** AC-3.5 (assets), AC-6.6 (screenshots)
**Files:** `scripts/capture-screenshots.mjs`, `scripts/screenshots.json`, `public/products/hms/dashboard.jpg`, `public/products/pms/{pos,admin,captain}.jpg`
**Interfaces:** Consumes: `@playwright/test` from Phase 0. Produces: `/products/hms/dashboard.jpg` (1440×900), `/products/pms/pos.jpg` (1440×900), `/products/pms/admin.jpg` (1440×900), `/products/pms/captain.jpg` (390×844). Phase 3's `products.tsx` references these exact paths and sizes.

Capture real app screens. Signing in to the apps needs the user's credentials and device approval, so the script opens a visible browser. The user arranges each screen and presses Enter. Use demo outlet or demo hospital data only, never real customer data.

- [ ] Create `scripts/screenshots.json`:
  ```json
  [
    { "file": "public/products/pms/pos.jpg", "url": "https://pms.vyaptek.com/", "width": 1440, "height": 900,
      "note": "POS: open a table order with several items (demo outlet data only)." },
    { "file": "public/products/pms/admin.jpg", "url": "https://pms.vyaptek.com/admin/", "width": 1440, "height": 900,
      "note": "Admin panel: reports dashboard or catalogue items list." },
    { "file": "public/products/pms/captain.jpg", "url": "https://pms.vyaptek.com/captain/", "width": 390, "height": 844,
      "note": "Captain app: a table order with items added." },
    { "file": "public/products/hms/dashboard.jpg", "url": "http://localhost:5173/", "width": 1440, "height": 900,
      "note": "HMS dashboard. Stop this site's dev server, then start ~/hms/hms_webapp (npm run dev) against a demo database. If it uses another port, edit this URL." }
  ]
  ```
- [ ] Create `scripts/capture-screenshots.mjs`:
  ```js
  // Captures product screenshots for the public site (spec 001 AC-3.5).
  // A visible browser opens each app; sign in and arrange the screen, then press Enter.
  // Use demo data only. The browser profile is kept in .screenshots-profile/ (git-ignored).
  import { mkdir, readFile } from 'node:fs/promises';
  import { dirname, resolve } from 'node:path';
  import { createInterface } from 'node:readline/promises';
  import { chromium } from '@playwright/test';

  const root = resolve(import.meta.dirname, '..');
  const shots = JSON.parse(await readFile(resolve(root, 'scripts/screenshots.json'), 'utf8'));
  const only = process.argv[2];
  const context = await chromium.launchPersistentContext(resolve(root, '.screenshots-profile'), {
    headless: false,
  });
  const rl = createInterface({ input: process.stdin, output: process.stdout });

  for (const shot of shots.filter((s) => !only || s.file.includes(only))) {
    const page = await context.newPage();
    await page.setViewportSize({ width: shot.width, height: shot.height });
    await page.goto(shot.url, { waitUntil: 'domcontentloaded' });
    await rl.question(`\n${shot.file}\n  ${shot.note}\n  Arrange the screen, then press Enter to capture… `);
    const out = resolve(root, shot.file);
    await mkdir(dirname(out), { recursive: true });
    await page.screenshot({ path: out, type: 'jpeg', quality: 82 });
    console.log(`  saved ${shot.file}`);
    await page.close();
  }

  rl.close();
  await context.close();
  ```
- [ ] Run with the user: `npm run capture:screenshots`. Expect: four files saved. To redo one: `npm run capture:screenshots -- captain`.
- [ ] Verify: `sips -g pixelWidth -g pixelHeight public/products/*/*.jpg`. Expect 1440×900 for the three desktop files and 390×844 for `captain.jpg`. Each file should be under 350 KB (`ls -lh public/products/*/`). If one is larger, re-capture it with `quality: 72`.
- [ ] Review each image with the user and confirm it contains no real customer data.
- [ ] Delete the signed-in browser profile: `rm -rf .screenshots-profile`.
- [ ] Commit: `chore(001): add product screenshots and capture script`

---

## Phase 2: Product-Aware Enquiry Form and Dialog

**Implements:** FR-3 | **Satisfies:** AC-4.1, AC-4.2, AC-4.3, AC-4.4, Error Scenarios (submission failure, double submit)
**Files:** `src/types/index.ts`, `src/data/site.tsx`, `src/lib/enquiry.ts`, `src/lib/enquiry.test.ts`, `src/components/EnquiryForm.tsx`, `src/components/EnquiryForm.css`, `src/components/EnquiryForm.test.tsx`, `src/components/Modal.tsx`, `src/components/Modal.css`
**Interfaces:** Consumes: nothing. Produces: `type ProductId = 'hms' | 'pms'`, `type EnquiryProduct = ProductId | 'both'`, `CONTACT_EMAIL`, `validateEnquiry(d: EnquiryData): EnquiryErrors`, `buildEnquiryPayload(d: EnquiryData)`, `submitEnquiry(d: EnquiryData, fetchImpl?: typeof fetch): Promise<void>`, `<EnquiryForm initialProduct={EnquiryProduct | null} onDone={() => void} />`, `<Modal open onClose label>{children}</Modal>`.

**External contract:** `POST https://formsubmit.co/ajax/<alias>`, where `<alias>` is the random string FormSubmit issues for `info@vyaptek.com` (the address itself never ships to the browser), with JSON `{ _subject, _template: "table", product, businessName, city, name, mobile, email, message }`. Success is a 2xx response whose JSON `success` is not `"false"`. Anything else is a failure.

- [ ] One-time setup with the user (needs access to the info@vyaptek.com inbox):
  1. Send one test enquiry: `curl -X POST https://formsubmit.co/ajax/info@vyaptek.com -H 'Content-Type: application/json' -d '{"name":"activation test"}'`.
  2. Click the activation link FormSubmit emails to info@vyaptek.com. The confirmation page and email show a random alias string for that address.
  3. Use that alias as `FORMSUBMIT_ALIAS` in `src/lib/enquiry.ts` below. Send one more test enquiry through the alias and confirm it arrives at info@vyaptek.com.
- [ ] Replace `src/types/index.ts` (the whole model, used from here on):
  ```ts
  import type { ReactNode } from 'react';

  export type ProductId = 'hms' | 'pms';
  export type PageId = 'home' | ProductId | 'not-found';
  export type EnquiryProduct = ProductId | 'both';

  export interface FeatureItem {
    icon: ReactNode;
    title: string;
    desc: string;
  }

  export interface Screenshot {
    src: string;
    alt: string;
    width: number;
    height: number;
    device: 'desktop' | 'phone';
  }

  export interface ProductApp {
    name: string;
    desc: string;
    screenshot: Screenshot;
  }

  export interface ProductConfig {
    id: ProductId;
    name: string;
    fullName: string;
    audience: string;
    tagline: string;
    path: string;
    hero: { title: string; subtitle: string; screenshot: Screenshot };
    highlights: string[];
    apps: ProductApp[];
    modulesTitle: string;
    modulesSubtitle: string;
    modules: FeatureItem[];
    featuresSubtitle: string;
    features: FeatureItem[];
    cta: { title: string; description: string };
  }
  ```
- [ ] Create `src/data/site.tsx`:
  ```tsx
  import { Headset, Settings, ShieldCheck } from 'lucide-react';
  import type { FeatureItem } from '../types';

  export const CONTACT_EMAIL = 'info@vyaptek.com';

  export const whyVyaptek: FeatureItem[] = [
    { icon: <ShieldCheck size={22} />, title: 'Stable, safe and secure', desc: 'Role-based access, audit trails and regular backups protect your data.' },
    { icon: <Settings size={22} />, title: 'Fits how you work', desc: 'Configurable workflows, masters and reports for your teams.' },
    { icon: <Headset size={22} />, title: 'Support that shows up', desc: 'Our team installs, trains your staff and supports you after go-live.' },
  ];
  ```
- [ ] Write the failing test `src/lib/enquiry.test.ts`:
  ```ts
  import { describe, expect, it, vi } from 'vitest';
  import { buildEnquiryPayload, EMPTY_ENQUIRY, EnquiryError, submitEnquiry, validateEnquiry, type EnquiryData } from './enquiry';

  const valid: EnquiryData = { ...EMPTY_ENQUIRY, product: 'pms', businessName: 'Spice Route', city: 'Kanpur', name: 'Asha', mobile: '9876543210' };

  describe('validateEnquiry', () => {
    it('accepts a complete enquiry with optional fields empty', () => {
      expect(validateEnquiry(valid)).toEqual({});
    });
    it('requires product, business, city, name and a 10-digit mobile', () => {
      expect(validateEnquiry(EMPTY_ENQUIRY)).toEqual({
        product: 'Choose a product',
        businessName: 'Enter your business name',
        city: 'Enter your city',
        name: 'Enter your name',
        mobile: 'Enter a 10-digit mobile number',
      });
    });
    it.each(['12345', '98765432101', '98765abcde', ' '])('rejects mobile %j', (mobile) => {
      expect(validateEnquiry({ ...valid, mobile }).mobile).toBe('Enter a 10-digit mobile number');
    });
    it('checks email only when given', () => {
      expect(validateEnquiry({ ...valid, email: 'nope' }).email).toBe('Enter a valid email address');
      expect(validateEnquiry({ ...valid, email: 'a@b.in' }).email).toBeUndefined();
    });
  });

  describe('buildEnquiryPayload', () => {
    it('labels the product and trims values', () => {
      const p = buildEnquiryPayload({ ...valid, businessName: '  Spice Route ' });
      expect(p.product).toBe('Vyaptek PMS');
      expect(p._subject).toBe('New Vyaptek PMS enquiry from Spice Route');
      expect(p.businessName).toBe('Spice Route');
    });
  });

  describe('submitEnquiry', () => {
    it('resolves on a successful response', async () => {
      const f = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: 'true' }), { status: 200 }));
      await expect(submitEnquiry(valid, f)).resolves.toBeUndefined();
      expect(JSON.parse(f.mock.calls[0][1].body).product).toBe('Vyaptek PMS');
    });
    it('rejects on HTTP errors, service rejection and network failure', async () => {
      await expect(submitEnquiry(valid, vi.fn().mockResolvedValue(new Response('{}', { status: 500 })))).rejects.toBeInstanceOf(EnquiryError);
      await expect(submitEnquiry(valid, vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: 'false' }), { status: 200 })))).rejects.toBeInstanceOf(EnquiryError);
      await expect(submitEnquiry(valid, vi.fn().mockRejectedValue(new TypeError('offline')))).rejects.toBeInstanceOf(EnquiryError);
    });
  });
  ```
- [ ] Run: `npx vitest run src/lib/enquiry.test.ts` — expect: FAIL (module not found).
- [ ] Implement `src/lib/enquiry.ts`:
  ```ts
  import type { EnquiryProduct } from '../types';

  export interface EnquiryData {
    product: EnquiryProduct | '';
    businessName: string;
    city: string;
    name: string;
    mobile: string;
    email: string;
    message: string;
  }

  export type EnquiryErrors = Partial<Record<keyof EnquiryData, string>>;

  /** FormSubmit alias for info@vyaptek.com (spec FR-3: no mailbox address in shipped code). Set during the one-time setup above. */
  const FORMSUBMIT_ALIAS = 'REPLACE_WITH_ALIAS_FROM_SETUP';
  export const ENQUIRY_ENDPOINT = `https://formsubmit.co/ajax/${FORMSUBMIT_ALIAS}`;

  export const ENQUIRY_PRODUCTS: { id: EnquiryProduct; label: string }[] = [
    { id: 'hms', label: 'Vyaptek HMS' },
    { id: 'pms', label: 'Vyaptek PMS' },
    { id: 'both', label: 'Both' },
  ];

  export const EMPTY_ENQUIRY: EnquiryData = { product: '', businessName: '', city: '', name: '', mobile: '', email: '', message: '' };

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  export function validateEnquiry(d: EnquiryData): EnquiryErrors {
    const e: EnquiryErrors = {};
    if (!d.product) e.product = 'Choose a product';
    if (!d.businessName.trim()) e.businessName = 'Enter your business name';
    if (!d.city.trim()) e.city = 'Enter your city';
    if (!d.name.trim()) e.name = 'Enter your name';
    if (!/^\d{10}$/.test(d.mobile.trim())) e.mobile = 'Enter a 10-digit mobile number';
    if (d.email.trim() && !EMAIL_RE.test(d.email.trim())) e.email = 'Enter a valid email address';
    return e;
  }

  export function productLabel(p: EnquiryProduct): string {
    return ENQUIRY_PRODUCTS.find((x) => x.id === p)?.label ?? p;
  }

  export function buildEnquiryPayload(d: EnquiryData) {
    const product = d.product ? productLabel(d.product) : '';
    const businessName = d.businessName.trim();
    return {
      _subject: `New ${product} enquiry from ${businessName}`,
      _template: 'table',
      product,
      businessName,
      city: d.city.trim(),
      name: d.name.trim(),
      mobile: d.mobile.trim(),
      email: d.email.trim(),
      message: d.message.trim(),
    };
  }

  export class EnquiryError extends Error {}

  export async function submitEnquiry(d: EnquiryData, fetchImpl: typeof fetch = fetch): Promise<void> {
    let res: Response;
    try {
      res = await fetchImpl(ENQUIRY_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(buildEnquiryPayload(d)),
      });
    } catch {
      throw new EnquiryError('network');
    }
    if (!res.ok) throw new EnquiryError(`status ${res.status}`);
    const body = (await res.json().catch(() => null)) as { success?: string | boolean } | null;
    if (body && (body.success === 'false' || body.success === false)) throw new EnquiryError('rejected');
  }
  ```
- [ ] Run: `npx vitest run src/lib/enquiry.test.ts` — expect: PASS.
- [ ] Write the failing test `src/components/EnquiryForm.test.tsx`:
  ```tsx
  import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
  import { render, screen } from '@testing-library/react';
  import userEvent from '@testing-library/user-event';
  import EnquiryForm from './EnquiryForm';

  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); });
  afterEach(() => vi.unstubAllGlobals());

  async function fill(user: ReturnType<typeof userEvent.setup>, mobile = '9876543210') {
    await user.type(screen.getByLabelText('Business name'), 'Spice Route');
    await user.type(screen.getByLabelText('City'), 'Kanpur');
    await user.type(screen.getByLabelText('Your name'), 'Asha');
    if (mobile) await user.type(screen.getByLabelText('Mobile number'), mobile);
  }
  const send = () => screen.getByRole('button', { name: 'Send enquiry' });

  describe('EnquiryForm', () => {
    it('AC-4.1 preselects the product it was opened from', () => {
      render(<EnquiryForm initialProduct="pms" onDone={vi.fn()} />);
      expect(screen.getByLabelText('Vyaptek PMS')).toBeChecked();
    });

    it('AC-4.2 requires a product when none is preselected', async () => {
      const user = userEvent.setup();
      render(<EnquiryForm initialProduct={null} onDone={vi.fn()} />);
      for (const l of ['Vyaptek HMS', 'Vyaptek PMS', 'Both']) expect(screen.getByLabelText(l)).not.toBeChecked();
      await fill(user);
      await user.click(send());
      expect(screen.getByText('Choose a product')).toBeVisible();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('AC-4.4 rejects a mobile number that is not 10 digits', async () => {
      const user = userEvent.setup();
      render(<EnquiryForm initialProduct="hms" onDone={vi.fn()} />);
      await fill(user, '12345');
      await user.click(send());
      expect(screen.getByText('Enter a 10-digit mobile number')).toBeVisible();
      expect(screen.getByLabelText('Mobile number')).toHaveAttribute('aria-invalid', 'true');
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('AC-4.3 shows an in-page success message and sends the product', async () => {
      fetchMock.mockResolvedValue(new Response(JSON.stringify({ success: 'true' }), { status: 200 }));
      const onDone = vi.fn();
      const user = userEvent.setup();
      render(<EnquiryForm initialProduct="pms" onDone={onDone} />);
      await fill(user);
      await user.click(send());
      expect(await screen.findByRole('status')).toHaveTextContent('Thank you');
      expect(JSON.parse(fetchMock.mock.calls[0][1].body).product).toBe('Vyaptek PMS');
      await user.click(screen.getByRole('button', { name: 'Close' }));
      expect(onDone).toHaveBeenCalledOnce();
    });

    it('keeps the input and shows the contact email when sending fails', async () => {
      fetchMock.mockRejectedValue(new TypeError('offline'));
      const user = userEvent.setup();
      render(<EnquiryForm initialProduct="pms" onDone={vi.fn()} />);
      await fill(user);
      await user.click(send());
      expect(await screen.findByRole('alert')).toHaveTextContent('info@vyaptek.com');
      expect(screen.getByLabelText('Business name')).toHaveValue('Spice Route');
      expect(send()).toBeEnabled();
    });

    it('sends only once on a double click', async () => {
      fetchMock.mockReturnValue(new Promise(() => {}));
      const user = userEvent.setup();
      render(<EnquiryForm initialProduct="pms" onDone={vi.fn()} />);
      await fill(user);
      await user.dblClick(send());
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });
  ```
- [ ] Run: `npx vitest run src/components/EnquiryForm.test.tsx` — expect: FAIL (the old form has no product field and uses `alert`).
- [ ] Replace `src/components/EnquiryForm.tsx`:
  ```tsx
  import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
  import { CheckCircle2 } from 'lucide-react';
  import { CONTACT_EMAIL } from '../data/site';
  import { EMPTY_ENQUIRY, ENQUIRY_PRODUCTS, submitEnquiry, validateEnquiry, type EnquiryData, type EnquiryErrors } from '../lib/enquiry';
  import type { EnquiryProduct } from '../types';
  import './EnquiryForm.css';

  interface EnquiryFormProps {
    initialProduct: EnquiryProduct | null;
    onDone: () => void;
  }

  type Status = 'idle' | 'sending' | 'sent' | 'failed';
  type TextField = 'businessName' | 'city' | 'name' | 'mobile' | 'email';

  const TEXT_FIELDS: { name: TextField; label: string; type: string; autoComplete: string; inputMode?: 'tel' | 'email'; required: boolean }[] = [
    { name: 'businessName', label: 'Business name', type: 'text', autoComplete: 'organization', required: true },
    { name: 'city', label: 'City', type: 'text', autoComplete: 'address-level2', required: true },
    { name: 'name', label: 'Your name', type: 'text', autoComplete: 'name', required: true },
    { name: 'mobile', label: 'Mobile number', type: 'tel', autoComplete: 'tel-national', inputMode: 'tel', required: true },
    { name: 'email', label: 'Email (optional)', type: 'email', autoComplete: 'email', inputMode: 'email', required: false },
  ];

  export default function EnquiryForm({ initialProduct, onDone }: EnquiryFormProps) {
    const [data, setData] = useState<EnquiryData>({ ...EMPTY_ENQUIRY, product: initialProduct ?? '' });
    const [errors, setErrors] = useState<EnquiryErrors>({});
    const [status, setStatus] = useState<Status>('idle');
    const sending = useRef(false);

    const update = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { name, value } = e.target;
      setData((d) => ({ ...d, [name]: value }));
      setErrors((er) => ({ ...er, [name]: undefined }));
    };

    const onSubmit = async (e: FormEvent) => {
      e.preventDefault();
      if (sending.current) return;
      const found = validateEnquiry(data);
      setErrors(found);
      const first = Object.keys(found)[0];
      if (first) {
        document.getElementById(first === 'product' ? 'enquiry-product-hms' : `enquiry-${first}`)?.focus();
        return;
      }
      sending.current = true;
      setStatus('sending');
      try {
        await submitEnquiry(data);
        setStatus('sent');
      } catch {
        setStatus('failed');
      } finally {
        sending.current = false;
      }
    };

    if (status === 'sent') {
      return (
        <div className="enquiry-done" role="status">
          <CheckCircle2 size={44} aria-hidden="true" />
          <h2>Thank you!</h2>
          <p>Your enquiry has been sent. Our team will contact you soon.</p>
          <button type="button" className="btn btn-primary" onClick={onDone}>Close</button>
        </div>
      );
    }

    return (
      <div className="enquiry">
        <h2 id="enquiry-title">Request a demo</h2>
        <p className="enquiry-sub">Tell us about your business and we'll set up a demo.</p>
        <form noValidate onSubmit={onSubmit} aria-labelledby="enquiry-title" className="enquiry-form">
          <fieldset className="field full" aria-describedby={errors.product ? 'enquiry-product-error' : undefined}>
            <legend>Product</legend>
            <div className="choices">
              {ENQUIRY_PRODUCTS.map((p) => (
                <label key={p.id} className="choice">
                  <input type="radio" id={`enquiry-product-${p.id}`} name="product" value={p.id} checked={data.product === p.id} onChange={update} />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
            {errors.product && <p className="field-error" id="enquiry-product-error">{errors.product}</p>}
          </fieldset>

          {TEXT_FIELDS.map((f) => (
            <div key={f.name} className={`field${f.name === 'email' ? ' full' : ''}`}>
              <label htmlFor={`enquiry-${f.name}`}>{f.label}</label>
              <input
                id={`enquiry-${f.name}`}
                name={f.name}
                type={f.type}
                autoComplete={f.autoComplete}
                inputMode={f.inputMode}
                value={data[f.name]}
                onChange={update}
                aria-required={f.required}
                aria-invalid={errors[f.name] ? true : undefined}
                aria-describedby={errors[f.name] ? `enquiry-${f.name}-error` : undefined}
              />
              {errors[f.name] && <p className="field-error" id={`enquiry-${f.name}-error`}>{errors[f.name]}</p>}
            </div>
          ))}

          <div className="field full">
            <label htmlFor="enquiry-message">Message (optional)</label>
            <textarea id="enquiry-message" name="message" rows={3} value={data.message} onChange={update} />
          </div>

          {status === 'failed' && (
            <p className="form-alert full" role="alert">
              We couldn't send your enquiry. Please email us at <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> or try again.
            </p>
          )}

          <div className="full">
            <button type="submit" className="btn btn-primary btn-block" disabled={status === 'sending'}>
              {status === 'sending' ? 'Sending…' : 'Send enquiry'}
            </button>
          </div>
        </form>
      </div>
    );
  }
  ```
- [ ] Replace `src/components/EnquiryForm.css`:
  ```css
  .enquiry h2 { font-size: 1.75rem; margin-bottom: 6px; padding-right: 48px; }
  .enquiry-sub { margin-bottom: 24px; }
  .enquiry-form { display: grid; gap: 16px; grid-template-columns: 1fr; }
  @media (min-width: 560px) {
    .enquiry-form { grid-template-columns: 1fr 1fr; }
    .enquiry-form .full { grid-column: 1 / -1; }
  }
  .field { display: flex; flex-direction: column; gap: 6px; border: 0; min-width: 0; }
  .field label, .field legend { font-size: 0.875rem; font-weight: 600; color: var(--ink); }
  .field input, .field textarea {
    width: 100%; min-height: 48px; padding: 12px 14px; border: 1.5px solid var(--border-control);
    border-radius: 12px; font: inherit; color: var(--ink); background: var(--surface);
  }
  .field textarea { resize: vertical; }
  .field input:focus-visible, .field textarea:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 1px; border-color: var(--accent); }
  .field input[aria-invalid='true'] { border-color: #B91C1C; }
  .field-error { font-size: 0.8125rem; color: #B91C1C; }
  .choices { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
  .choice {
    display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px;
    border: 1.5px solid var(--border-control); border-radius: 999px; cursor: pointer; font-weight: 550; color: var(--ink);
  }
  .choice:has(input:checked) { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
  .choice input { accent-color: var(--accent); width: 18px; height: 18px; }
  .form-alert { padding: 12px 14px; border-radius: 12px; background: #FEF2F2; color: #991B1B; border: 1px solid #FECACA; }
  .form-alert a { color: inherit; font-weight: 600; }
  .btn-block { width: 100%; }
  .enquiry-done { text-align: center; display: grid; justify-items: center; gap: 12px; padding: 12px 0; }
  .enquiry-done svg { color: var(--accent); }
  ```
- [ ] Replace `src/components/Modal.tsx` (native `<dialog>`: the browser handles focus containment, Escape and focus return, AC-6.5):
  ```tsx
  import { useEffect, useRef, type ReactNode } from 'react';
  import { X } from 'lucide-react';
  import './Modal.css';

  interface ModalProps {
    open: boolean;
    onClose: () => void;
    label: string;
    children: ReactNode;
  }

  export default function Modal({ open, onClose, label, children }: ModalProps) {
    const ref = useRef<HTMLDialogElement>(null);

    useEffect(() => {
      const dialog = ref.current;
      if (!dialog) return;
      if (open && !dialog.open) dialog.showModal();
      if (!open && dialog.open) dialog.close();
    }, [open]);

    return (
      <dialog
        ref={ref}
        className="modal"
        aria-label={label}
        onClose={onClose}
        onClick={(e) => { if (e.target === ref.current) onClose(); }}
      >
        {/* Children stay mounted while closing so focus is still inside the dialog and the browser
            returns it to the opener; Site remounts the form per open via its `key`. */}
        <div className="modal-body">{children}</div>
        <button type="button" className="modal-close" aria-label="Close dialog" onClick={onClose}>
          <X size={22} aria-hidden="true" />
        </button>
      </dialog>
    );
  }
  ```
- [ ] Replace `src/components/Modal.css`:
  ```css
  .modal {
    margin: auto; width: min(640px, calc(100% - 24px)); max-height: calc(100dvh - 24px);
    border: 0; border-radius: var(--radius-lg); padding: 0; background: var(--surface); color: var(--ink);
    box-shadow: var(--shadow-lg); overflow: hidden;
  }
  .modal::backdrop { background: rgb(15 23 42 / 0.55); backdrop-filter: blur(4px); }
  .modal[open] { animation: modal-in 0.25s var(--ease); }
  @keyframes modal-in { from { opacity: 0; transform: translateY(12px) scale(0.98); } }
  .modal-body { padding: 28px 20px 24px; overflow: auto; max-height: calc(100dvh - 24px); }
  @media (min-width: 640px) { .modal-body { padding: 36px; } }
  .modal-close {
    position: absolute; top: 10px; right: 10px; width: 44px; height: 44px; display: inline-flex;
    align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent;
    color: var(--ink-secondary); cursor: pointer;
  }
  .modal-close:hover { background: var(--subtle); color: var(--ink); }
  ```
- [ ] Run: `npx vitest run` — expect: PASS (all enquiry tests). Also run `npm run typecheck`. Expect errors only from files Phase 3 replaces (`App.tsx`, `data/products.tsx`, `Hero.tsx`, `ProductPage.tsx`) because of the new types. Phase 3 fixes them.
- [ ] Check `grep -n REPLACE_WITH_ALIAS src/lib/enquiry.ts` prints nothing.
- [ ] Commit: `feat(001): product-aware enquiry form with in-page messages and native dialog`

  Note: after this commit the old `App.tsx` still passes `isOpen`/`onClose` to the new `Modal` and `EnquiryForm`, so the enquiry dialog does not open until Phase 3 replaces `App.tsx`. Do not run `npm run deploy` between Phase 2 and Phase 3.

---

## Phase 3: Multi-Page Site, Themes, Design System and Download Removal

**Implements:** FR-1, FR-2, FR-4, FR-5 | **Satisfies:** AC-1.1, AC-1.2, AC-1.3, AC-2.1, AC-2.2, AC-3.1, AC-3.2 (except apps section), AC-3.3, AC-3.4, AC-5.1, AC-5.2, AC-6.1, AC-6.2, AC-6.3, AC-6.4, AC-6.5, Error Scenario (unknown address)
**Files:** `index.html`, `hms/index.html`, `pms/index.html`, `404.html`, `src/main.tsx`, `src/pageId.ts`, `src/pageId.test.ts`, `src/Site.tsx`, `src/styles/index.css` (replaces `src/index.css`), `src/data/products.tsx`, `src/data/products.test.ts`, `src/components/{Reveal,DeviceFrame,Navbar,Navbar.test,Footer,Hero,CallToAction}.tsx` + `.css`, `src/sections/{Modules,Features}.tsx` + `.css`, `src/pages/{HomePage,ProductPage,NotFoundPage}.tsx`, `src/pages/pages.css`. **Delete:** `src/App.tsx`, `src/App.css`, `src/index.css`, `src/components/DownloadButton.tsx`, `src/components/DownloadButton.css`, `src/hooks/useLatestRelease.ts`, `src/assets/react.svg`, `public/vite.svg`, `public/dummy-asset-video.mp4`.
**Interfaces:** Consumes: `EnquiryForm`, `Modal`, `CONTACT_EMAIL`, `whyVyaptek`, types (Phase 2), screenshots (Phase 1). Produces: `parsePageId(v?: string): PageId`, `products: ProductConfig[]`, `getProduct(id: ProductId): ProductConfig`, `<Reveal className? delay? from?: 'up'|'left'|'right'>`, `<DeviceFrame shot priority? className?>`, `<Site page>`, `<HomePage selected onSelect onOpenEnquiry>`, `<ProductPage product onOpenEnquiry>`. Phase 4 adds a line to `ProductPage`; Phase 5 adds a section to `HomePage`.

- [ ] Delete the download code and unused assets:
  ```bash
  git rm src/App.tsx src/App.css src/index.css src/components/DownloadButton.tsx src/components/DownloadButton.css src/hooks/useLatestRelease.ts src/assets/react.svg public/vite.svg public/dummy-asset-video.mp4
  ```
- [ ] Write the failing tests `src/pageId.test.ts` and `src/data/products.test.ts`:
  ```ts
  // src/pageId.test.ts
  import { describe, expect, it } from 'vitest';
  import { parsePageId } from './pageId';

  describe('parsePageId', () => {
    it.each(['home', 'hms', 'pms'] as const)('reads %s', (id) => expect(parsePageId(id)).toBe(id));
    it('falls back to not-found', () => {
      expect(parsePageId(undefined)).toBe('not-found');
      expect(parsePageId('admin')).toBe('not-found');
    });
  });
  ```
  ```ts
  // src/data/products.test.ts
  import { describe, expect, it } from 'vitest';
  import { getProduct, products } from './products';

  describe('products', () => {
    it('lists HMS then PMS at their own addresses', () => {
      expect(products.map((p) => [p.id, p.path])).toEqual([['hms', '/hms/'], ['pms', '/pms/']]);
    });
    it('keeps the six HMS modules and four strengths', () => {
      const hms = getProduct('hms');
      expect(hms.modules.map((m) => m.title)).toEqual(['Patient Management', 'OPD Management', 'IPD Management', 'Pharmacy & Store', 'Pathology & Radiology', 'Billing & Finance']);
      expect(hms.features).toHaveLength(4);
    });
    it('names PMS, its audience, apps and modules', () => {
      const pms = getProduct('pms');
      expect(pms.fullName).toBe('Vyaptek PMS — Property Management Software');
      expect(pms.hero.subtitle).toContain('restaurants, sweet shops and bars');
      expect(pms.apps.map((a) => a.name)).toEqual(['Admin', 'POS', 'Captain']);
      expect(pms.modules.map((m) => m.title)).toEqual(['Counter billing & POS', 'Kitchen order tickets (KOT)', 'Captain ordering', 'Menu & masters', 'Billing & settlement', 'Reports']);
      expect(pms.features.map((f) => f.desc).join(' ')).toMatch(/own PC and local network.*internet is down/);
    });
    it('uses only local screenshots', () => {
      for (const p of products) {
        for (const s of [p.hero.screenshot, ...p.apps.map((a) => a.screenshot)]) {
          expect(s.src).toMatch(/^\/products\/(hms|pms)\/[a-z-]+\.jpg$/);
        }
      }
    });
  });
  ```
- [ ] Write the failing test `src/components/Navbar.test.tsx`:
  ```tsx
  import { describe, expect, it, vi } from 'vitest';
  import { render, screen, within } from '@testing-library/react';
  import userEvent from '@testing-library/user-event';
  import Navbar from './Navbar';

  describe('Navbar', () => {
    it('marks the current page, offers Request a demo and no download', async () => {
      const onOpen = vi.fn();
      render(<Navbar current="pms" onOpenEnquiry={onOpen} />);
      const nav = screen.getByRole('navigation', { name: 'Main' });
      expect(within(nav).getByRole('link', { name: 'PMS' })).toHaveAttribute('aria-current', 'page');
      expect(within(nav).getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
      expect(within(nav).getByRole('link', { name: 'HMS' })).toHaveAttribute('href', '/hms/');
      expect(screen.queryByText(/download/i)).toBeNull();
      await userEvent.setup().click(within(nav).getByRole('button', { name: 'Request a demo' }));
      expect(onOpen).toHaveBeenCalledOnce();
    });

    it('toggles the mobile menu with an accessible button', async () => {
      render(<Navbar current="home" onOpenEnquiry={vi.fn()} />);
      const toggle = screen.getByRole('button', { name: 'Open menu' });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await userEvent.setup().click(toggle);
      expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true');
    });
  });
  ```
- [ ] Run: `npx vitest run src/pageId.test.ts src/data/products.test.ts src/components/Navbar.test.tsx` — expect: FAIL.
- [ ] Create `src/pageId.ts`:
  ```ts
  import type { PageId } from './types';

  export function parsePageId(value: string | undefined): PageId {
    return value === 'home' || value === 'hms' || value === 'pms' ? value : 'not-found';
  }
  ```
- [ ] Replace `src/data/products.tsx`:
  ```tsx
  import {
    Activity, Bed, BookOpen, ChartColumn, ChefHat, CreditCard, FlaskConical, Headset, Pill, Printer,
    ReceiptText, Server, Settings, ShieldCheck, Smartphone, Smile, Users, Wallet, WifiOff,
  } from 'lucide-react';
  import type { ProductConfig, ProductId } from '../types';

  export const products: ProductConfig[] = [
    {
      id: 'hms',
      name: 'Vyaptek HMS',
      fullName: 'Vyaptek HMS — Hospital Management System',
      audience: 'For hospitals and clinics',
      tagline: 'Hospital operations from registration to discharge, in one secure system.',
      path: '/hms/',
      hero: {
        title: 'Run your entire hospital from one system',
        subtitle: 'Vyaptek HMS brings patients, OPD, IPD, pharmacy, diagnostics and billing together in one secure, easy-to-use system your staff can learn in days.',
        screenshot: { src: '/products/hms/dashboard.jpg', alt: 'Vyaptek HMS dashboard', width: 1440, height: 900, device: 'desktop' },
      },
      highlights: ['Patient, OPD and IPD management', 'Pharmacy, pathology and radiology', 'Billing, TPA and financial reports'],
      apps: [],
      modulesTitle: 'Every department, connected',
      modulesSubtitle: 'Six integrated modules cover the full patient journey and the back office.',
      modules: [
        { icon: <Users size={22} />, title: 'Patient Management', desc: 'Streamline patient registration, appointments, and history tracking in one unified interface.' },
        { icon: <Activity size={22} />, title: 'OPD Management', desc: 'Efficiently manage Out-Patient Department queues, prescriptions, and follow-ups.' },
        { icon: <Bed size={22} />, title: 'IPD Management', desc: 'Complete In-Patient care tracking from admission to discharge, including bed management.' },
        { icon: <Pill size={22} />, title: 'Pharmacy & Store', desc: 'Integrated inventory control, stock alerts, and billing for hospital pharmacies.' },
        { icon: <FlaskConical size={22} />, title: 'Pathology & Radiology', desc: 'Manage lab tests, generate reports instantly, and link them to patient records.' },
        { icon: <CreditCard size={22} />, title: 'Billing & Finance', desc: 'Automated billing, insurance (TPA) processing, and financial reporting dashboards.' },
      ],
      featuresSubtitle: 'Built with hospitals, for hospitals.',
      features: [
        { icon: <Smile size={22} />, title: 'User-Friendly Interface', desc: 'Designed for medical professionals with minimal training required. Intuitive and fast.' },
        { icon: <ShieldCheck size={22} />, title: 'Stable, Safe & Secure', desc: 'Enterprise-grade security with role-based access control and regular data backups.' },
        { icon: <Settings size={22} />, title: 'Highly Customizable', desc: "Tailor the ERP to fit your hospital's specific workflows and reporting needs." },
        { icon: <Headset size={22} />, title: '24/7 Expert Support', desc: 'Dedicated support team ensuring your hospital operations never face downtime.' },
      ],
      cta: { title: 'See Vyaptek HMS in your hospital', description: 'Book a guided demo and see how HMS fits your workflows.' },
    },
    {
      id: 'pms',
      name: 'Vyaptek PMS',
      fullName: 'Vyaptek PMS — Property Management Software',
      audience: 'For restaurants, sweet shops and bars',
      tagline: 'Billing, KOTs and table ordering that keep working when the internet does not.',
      path: '/pms/',
      hero: {
        title: 'Every counter, table and kitchen in step',
        subtitle: 'Vyaptek PMS is property management software for restaurants, sweet shops and bars. Bill at the counter, take orders at the table on Android phones and send KOTs to the kitchen, all on your own PC and local network.',
        screenshot: { src: '/products/pms/pos.jpg', alt: 'Vyaptek PMS POS order screen', width: 1440, height: 900, device: 'desktop' },
      },
      highlights: ['Counter billing with kitchen order tickets', 'Table orders from Android phones', 'Keeps billing when the internet is down'],
      apps: [
        { name: 'Admin', desc: 'Set up menus, prices, users, devices, printers and backups, and see your reports.',
          screenshot: { src: '/products/pms/admin.jpg', alt: 'Vyaptek PMS Admin app showing the admin panel', width: 1440, height: 900, device: 'desktop' } },
        { name: 'POS', desc: 'Fast counter billing, KOTs to the kitchen and settlement at the counter.',
          screenshot: { src: '/products/pms/pos.jpg', alt: 'Vyaptek PMS POS app showing the counter order screen', width: 1440, height: 900, device: 'desktop' } },
        { name: 'Captain', desc: 'Take table orders on Android phones and send them straight to the kitchen.',
          screenshot: { src: '/products/pms/captain.jpg', alt: 'Vyaptek PMS Captain app on an Android phone', width: 390, height: 844, device: 'phone' } },
      ],
      modulesTitle: 'Everything your outlet runs on',
      modulesSubtitle: 'From the first order to the day-end report, in one system.',
      modules: [
        { icon: <ReceiptText size={22} />, title: 'Counter billing & POS', desc: 'Bill dine-in, takeaway and counter orders in a few taps.' },
        { icon: <ChefHat size={22} />, title: 'Kitchen order tickets (KOT)', desc: 'Orders print in the kitchen the moment they are sent.' },
        { icon: <Smartphone size={22} />, title: 'Captain ordering', desc: 'Captains take orders at the table on Android phones over your Wi-Fi.' },
        { icon: <BookOpen size={22} />, title: 'Menu & masters', desc: 'Manage categories, items, prices, add-ons and availability in one place.' },
        { icon: <Wallet size={22} />, title: 'Billing & settlement', desc: 'Settle bills by cash, card or UPI, split payments and close the day cleanly.' },
        { icon: <ChartColumn size={22} />, title: 'Reports', desc: 'Sales, item and day-end reports, exportable to Excel and PDF.' },
      ],
      featuresSubtitle: 'Built for busy counters and kitchens.',
      features: [
        { icon: <WifiOff size={22} />, title: 'Works without internet', desc: 'Runs on your own PC and local network, so billing keeps going when the internet is down.' },
        { icon: <Server size={22} />, title: 'Your data stays with you', desc: "Everything is stored on your outlet's PC, with automatic daily backups." },
        { icon: <Printer size={22} />, title: 'Printing you can trust', desc: 'Kitchen and bill printing is queued and retried, so no order slips through.' },
        { icon: <Smile size={22} />, title: 'Simple for every shift', desc: 'PIN login and a clean layout make new staff productive on day one.' },
      ],
      cta: { title: 'See Vyaptek PMS at your counter', description: 'Book a demo for your restaurant, sweet shop or bar.' },
    },
  ];

  export function getProduct(id: ProductId): ProductConfig {
    const product = products.find((p) => p.id === id);
    if (!product) throw new Error(`Unknown product ${id}`);
    return product;
  }
  ```
- [ ] Replace the four HTML entries (the Phase 0 stubs and `index.html`). `index.html`:
  ```html
  <!doctype html>
  <html lang="en">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
      <title>Vyaptek | Software for hospitals, restaurants, sweet shops and bars</title>
      <meta name="description" content="Vyaptek HMS for hospitals and Vyaptek PMS for restaurants, sweet shops and bars." />
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="Vyaptek" />
      <meta property="og:url" content="https://www.vyaptek.com/" />
      <meta property="og:title" content="Vyaptek | Software for hospitals, restaurants, sweet shops and bars" />
      <meta property="og:description" content="Vyaptek HMS for hospitals and Vyaptek PMS for restaurants, sweet shops and bars." />
      <meta property="og:image" content="https://www.vyaptek.com/products/hms/dashboard.jpg" />
      <meta name="twitter:card" content="summary_large_image" />
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" />
    </head>
    <body>
      <div id="root" data-page="home"></div>
      <script type="module" src="/src/main.tsx"></script>
    </body>
  </html>
  ```
  `hms/index.html` is the same file with `<title>Vyaptek HMS — Hospital Management System</title>`, `<meta name="description" content="Vyaptek HMS: patients, OPD, IPD, pharmacy, diagnostics and billing in one secure hospital system." />`, `<link rel="preload" as="image" href="/products/hms/dashboard.jpg" fetchpriority="high" />` in the head, the `og:url`, `og:title`, `og:description` and `og:image` tags set to `https://www.vyaptek.com/hms/`, the same title and description, and `https://www.vyaptek.com/products/hms/dashboard.jpg`, and `data-page="hms"`.
  `pms/index.html` is the same file with `<title>Vyaptek PMS — Property Management Software</title>`, `<meta name="description" content="Vyaptek PMS: billing, KOTs and captain ordering for restaurants, sweet shops and bars." />`, `<link rel="preload" as="image" href="/products/pms/pos.jpg" fetchpriority="high" />`, the `og:*` tags set to `https://www.vyaptek.com/pms/`, the same title and description, and `https://www.vyaptek.com/products/pms/pos.jpg`, and `data-page="pms"`.
  `404.html` is the same file with `<title>Page not found | Vyaptek</title>`, `<meta name="robots" content="noindex" />`, no `og:*` tags, and `data-page="not-found"`.
- [ ] Replace `src/main.tsx`:
  ```tsx
  import { StrictMode } from 'react';
  import { createRoot } from 'react-dom/client';
  import './styles/index.css';
  import Site from './Site';
  import { parsePageId } from './pageId';

  const root = document.getElementById('root')!;
  createRoot(root).render(
    <StrictMode>
      <Site page={parsePageId(root.dataset.page)} />
    </StrictMode>,
  );
  ```
- [ ] Create `src/Site.tsx`:
  ```tsx
  import { useState } from 'react';
  import Navbar from './components/Navbar';
  import Footer from './components/Footer';
  import Modal from './components/Modal';
  import EnquiryForm from './components/EnquiryForm';
  import HomePage from './pages/HomePage';
  import ProductPage from './pages/ProductPage';
  import NotFoundPage from './pages/NotFoundPage';
  import { getProduct } from './data/products';
  import type { EnquiryProduct, PageId, ProductId } from './types';

  interface EnquiryState { open: boolean; product: EnquiryProduct | null; nonce: number }

  export default function Site({ page }: { page: PageId }) {
    const [homeProduct, setHomeProduct] = useState<ProductId>('hms');
    const [enquiry, setEnquiry] = useState<EnquiryState>({ open: false, product: null, nonce: 0 });
    const pageProduct: ProductId | null = page === 'hms' || page === 'pms' ? page : null;
    const theme: ProductId = pageProduct ?? homeProduct;

    const openEnquiry = (product: EnquiryProduct | null) => setEnquiry((s) => ({ open: true, product, nonce: s.nonce + 1 }));
    const closeEnquiry = () => setEnquiry((s) => ({ ...s, open: false }));

    return (
      <div className="site" data-theme={theme}>
        <Navbar current={page} onOpenEnquiry={() => openEnquiry(pageProduct)} />
        <main id="main" tabIndex={-1}>
          {page === 'home' && <HomePage selected={homeProduct} onSelect={setHomeProduct} onOpenEnquiry={openEnquiry} />}
          {pageProduct && <ProductPage product={getProduct(pageProduct)} onOpenEnquiry={() => openEnquiry(pageProduct)} />}
          {page === 'not-found' && <NotFoundPage />}
        </main>
        <Footer />
        <Modal open={enquiry.open} onClose={closeEnquiry} label="Request a demo">
          <EnquiryForm key={enquiry.nonce} initialProduct={enquiry.product} onDone={closeEnquiry} />
        </Modal>
      </div>
    );
  }
  ```
- [ ] Create `src/styles/index.css` (tokens, both themes, base, buttons, reduce-motion):
  ```css
  :root {
    --font: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
    --container: 1200px;
    --radius: 16px;
    --radius-lg: 24px;
    --shadow-sm: 0 1px 2px rgb(15 23 42 / 0.06);
    --shadow: 0 12px 30px -14px rgb(15 23 42 / 0.2);
    --shadow-lg: 0 30px 60px -24px rgb(15 23 42 / 0.32);
    --ease: cubic-bezier(0.22, 1, 0.36, 1);
  }

  [data-theme='hms'] {
    --accent: #0F766E; --accent-hover: #115E59; --accent-text: #FFFFFF; --accent-soft: #E6F4F1;
    --glow: rgb(20 184 166 / 0.16); --glow-strong: rgb(15 118 110 / 0.45);
    --ink: #0F172A; --ink-secondary: #475569; --canvas: #F8FAFC; --surface: #FFFFFF; --subtle: #F1F5F9;
    --border: #E2E8F0; --border-control: #64748B; --focus-ring: #0F766E;
  }

  [data-theme='pms'] {
    --accent: #B54424; --accent-hover: #96361B; --accent-text: #FFFFFF; --accent-soft: #FCECE7;
    --glow: rgb(224 113 79 / 0.16); --glow-strong: rgb(181 68 36 / 0.45);
    --ink: #1E1915; --ink-secondary: #5A4F45; --canvas: #FAF7F2; --surface: #FFFFFF; --subtle: #F3EDE2;
    --border: #DED4C5; --border-control: #8F8273; --focus-ring: #96361B;
  }

  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  html { scroll-behavior: smooth; -webkit-text-size-adjust: 100%; }
  html:has(dialog[open]) { overflow: hidden; }
  body { font-family: var(--font); line-height: 1.6; -webkit-font-smoothing: antialiased; background: #FFFFFF; }
  img { max-width: 100%; display: block; }
  a { color: inherit; }
  button { font: inherit; }

  .site { min-height: 100vh; display: flex; flex-direction: column; background: var(--canvas); color: var(--ink); }
  .site main { flex: 1; }
  .site main:focus { outline: none; }
  .site, .site * { transition-property: background-color, border-color, color, fill, box-shadow; transition-duration: 0.3s; transition-timing-function: ease; }
  section[id] { scroll-margin-top: 84px; }

  .container { width: 100%; max-width: var(--container); margin-inline: auto; padding-inline: 20px; }
  @media (min-width: 768px) { .container { padding-inline: 32px; } }
  .section { padding-block: 72px; }
  @media (min-width: 1024px) { .section { padding-block: 112px; } }
  .section-head { max-width: 680px; margin-bottom: 48px; }
  .section-head.center { margin-inline: auto; text-align: center; }
  .section-head h2 { margin-bottom: 12px; }

  .eyebrow { display: inline-block; font-size: 0.8125rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent); margin-bottom: 12px; }
  h1, h2, h3 { color: var(--ink); line-height: 1.15; letter-spacing: -0.02em; }
  h1 { font-size: clamp(2.25rem, 4vw + 1rem, 4rem); font-weight: 800; letter-spacing: -0.035em; }
  h2 { font-size: clamp(1.75rem, 2.5vw + 0.75rem, 2.75rem); font-weight: 750; }
  h3 { font-size: 1.125rem; font-weight: 650; }
  p { color: var(--ink-secondary); }
  .lead { font-size: clamp(1.0625rem, 0.6vw + 0.9rem, 1.25rem); max-width: 56ch; }

  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; padding: 0 22px;
    border-radius: 999px; font-weight: 600; font-size: 1rem; line-height: 1; text-decoration: none; cursor: pointer;
    border: 1.5px solid transparent;
    transition-property: background-color, border-color, color, transform, box-shadow;
  }
  .btn-sm { min-height: 44px; padding: 0 18px; font-size: 0.9375rem; }
  .btn-primary { background: var(--accent); color: var(--accent-text); box-shadow: 0 10px 24px -12px var(--glow-strong); }
  .btn-primary:hover { background: var(--accent-hover); transform: translateY(-1px); }
  .btn-ghost { background: transparent; color: var(--ink); border-color: var(--border-control); }
  .btn-ghost:hover { border-color: var(--accent); color: var(--accent); }
  .btn:disabled { opacity: 0.7; cursor: not-allowed; transform: none; }
  .hero-actions { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 32px; }

  .card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow-sm); }
  .icon-chip { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; border-radius: 12px; background: var(--accent-soft); color: var(--accent); margin-bottom: 18px; }

  :focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 3px; }
  .skip-link { position: absolute; left: 12px; top: -80px; z-index: 100; background: var(--surface); color: var(--ink); padding: 12px 16px; border-radius: 8px; }
  .skip-link:focus { top: 12px; }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }

  @media (prefers-reduced-motion: reduce) {
    html { scroll-behavior: auto; }
    *, *::before, *::after { animation: none !important; transition: none !important; }
  }
  ```
- [ ] Create `src/components/Reveal.tsx`:
  ```tsx
  import type { ReactNode } from 'react';
  import { motion, useReducedMotion } from 'framer-motion';

  type From = 'up' | 'left' | 'right';
  const OFFSET: Record<From, { x: number; y: number }> = { up: { x: 0, y: 16 }, left: { x: -32, y: 0 }, right: { x: 32, y: 0 } };

  /** 0.45 s duration + at most 0.15 s delay keeps every entrance at or under 600 ms (AC-6.1). */
  export const REVEAL_DURATION = 0.45;
  export const MAX_REVEAL_DELAY = 0.15;

  interface RevealProps {
    children: ReactNode;
    className?: string;
    delay?: number;
    from?: From;
  }

  export default function Reveal({ children, className, delay = 0, from = 'up' }: RevealProps) {
    const reduce = useReducedMotion();
    if (reduce) return <div className={className} data-reveal="">{children}</div>;
    const o = OFFSET[from];
    return (
      <motion.div
        className={className}
        data-reveal=""
        initial={{ opacity: 0, x: o.x, y: o.y }}
        whileInView={{ opacity: 1, x: 0, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: REVEAL_DURATION, delay: Math.min(delay, MAX_REVEAL_DELAY), ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </motion.div>
    );
  }
  ```
- [ ] Create `src/components/DeviceFrame.tsx` and `DeviceFrame.css`:
  ```tsx
  import { useState } from 'react';
  import type { Screenshot } from '../types';
  import './DeviceFrame.css';

  interface DeviceFrameProps {
    shot: Screenshot;
    priority?: boolean;
    className?: string;
  }

  export default function DeviceFrame({ shot, priority = false, className = '' }: DeviceFrameProps) {
    const [failed, setFailed] = useState(false);
    return (
      <figure className={`device device-${shot.device} ${className}`} data-testid="device-frame">
        {shot.device === 'desktop' && (
          <div className="device-bar" aria-hidden="true"><span /><span /><span /></div>
        )}
        <div className="device-screen" style={{ aspectRatio: `${shot.width} / ${shot.height}` }}>
          {!failed && (
            <img
              src={shot.src}
              alt={shot.alt}
              width={shot.width}
              height={shot.height}
              loading={priority ? 'eager' : 'lazy'}
              fetchPriority={priority ? 'high' : 'auto'}
              decoding="async"
              onError={() => setFailed(true)}
            />
          )}
        </div>
      </figure>
    );
  }
  ```
  ```css
  .device { position: relative; background: var(--surface); border: 1px solid var(--border); box-shadow: var(--shadow-lg); overflow: hidden; }
  .device-desktop { border-radius: 14px; }
  .device-bar { display: flex; gap: 6px; padding: 10px 12px; background: var(--subtle); border-bottom: 1px solid var(--border); }
  .device-bar span { width: 10px; height: 10px; border-radius: 50%; background: var(--border); }
  .device-phone { border-radius: 34px; padding: 10px; background: #111111; border-color: #111111; width: 100%; max-width: 260px; margin-inline: auto; }
  .device-phone .device-screen { border-radius: 24px; }
  .device-screen { overflow: hidden; background: linear-gradient(135deg, var(--accent-soft), var(--subtle)); }
  .device-screen img { width: 100%; height: 100%; object-fit: cover; object-position: top; }
  .float { animation: float 7s ease-in-out infinite; }
  @keyframes float { 50% { transform: translateY(-10px); } }
  ```
- [ ] Replace `src/components/Navbar.tsx` and `Navbar.css`:
  ```tsx
  import { useEffect, useState } from 'react';
  import { Menu, X } from 'lucide-react';
  import type { PageId } from '../types';
  import './Navbar.css';

  const LINKS: { id: PageId; label: string; href: string }[] = [
    { id: 'home', label: 'Home', href: '/' },
    { id: 'hms', label: 'HMS', href: '/hms/' },
    { id: 'pms', label: 'PMS', href: '/pms/' },
  ];

  interface NavbarProps {
    current: PageId;
    onOpenEnquiry: () => void;
  }

  export default function Navbar({ current, onOpenEnquiry }: NavbarProps) {
    const [scrolled, setScrolled] = useState(false);
    const [open, setOpen] = useState(false);

    useEffect(() => {
      const onScroll = () => setScrolled(window.scrollY > 8);
      onScroll();
      window.addEventListener('scroll', onScroll, { passive: true });
      return () => window.removeEventListener('scroll', onScroll);
    }, []);

    return (
      <header className={`navbar${scrolled ? ' is-scrolled' : ''}`}>
        <a className="skip-link" href="#main">Skip to content</a>
        <div className="container nav-inner">
          <a href="/" className="brand">
            <img src="/Vyaptek_logo.svg" alt="" width={32} height={32} />
            <span>Vyaptek</span>
          </a>
          <button
            type="button"
            className="nav-toggle"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="main-nav"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
          </button>
          <nav id="main-nav" aria-label="Main" className={`nav${open ? ' is-open' : ''}`}>
            <ul className="nav-links">
              {LINKS.map((l) => (
                <li key={l.id}>
                  <a href={l.href} className="nav-link" aria-current={current === l.id ? 'page' : undefined}>{l.label}</a>
                </li>
              ))}
            </ul>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => { setOpen(false); onOpenEnquiry(); }}>
              Request a demo
            </button>
          </nav>
        </div>
      </header>
    );
  }
  ```
  ```css
  .navbar { position: sticky; top: 0; z-index: 50; background: color-mix(in srgb, var(--canvas) 85%, transparent); backdrop-filter: saturate(1.6) blur(14px); border-bottom: 1px solid transparent; }
  .navbar.is-scrolled { border-bottom-color: var(--border); }
  .nav-inner { display: flex; align-items: center; justify-content: space-between; min-height: 68px; gap: 16px; }
  .brand { display: inline-flex; align-items: center; gap: 10px; min-height: 44px; font-weight: 800; font-size: 1.25rem; letter-spacing: -0.02em; color: var(--ink); text-decoration: none; }
  .nav-toggle { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; border: 0; border-radius: 12px; background: transparent; color: var(--ink); cursor: pointer; }
  .nav { display: none; }
  .nav.is-open { display: flex; position: absolute; top: 68px; left: 0; right: 0; flex-direction: column; align-items: stretch; gap: 8px; padding: 16px 20px 24px; background: var(--surface); border-bottom: 1px solid var(--border); box-shadow: var(--shadow); }
  .nav-links { display: flex; flex-direction: column; gap: 4px; list-style: none; }
  .nav-link { display: flex; align-items: center; justify-content: center; min-height: 44px; min-width: 44px; padding: 0 14px; border-radius: 999px; text-decoration: none; font-weight: 550; color: var(--ink-secondary); }
  .nav-link:hover { color: var(--ink); background: var(--subtle); }
  .nav-link[aria-current='page'] { color: var(--accent); background: var(--accent-soft); }
  @media (min-width: 900px) {
    .nav-toggle { display: none; }
    .nav, .nav.is-open { display: flex; position: static; flex-direction: row; align-items: center; gap: 20px; padding: 0; background: none; border: 0; box-shadow: none; }
    .nav-links { flex-direction: row; }
  }
  ```
- [ ] Replace `src/components/Footer.tsx` and `Footer.css` (email only, no phone, address or dead links):
  ```tsx
  import { Mail } from 'lucide-react';
  import { CONTACT_EMAIL } from '../data/site';
  import { products } from '../data/products';
  import './Footer.css';

  export default function Footer() {
    return (
      <footer className="footer">
        <div className="container footer-grid">
          <div className="footer-brand">
            <a href="/" className="brand">
              <img src="/Vyaptek_logo.svg" alt="" width={28} height={28} />
              <span>Vyaptek</span>
            </a>
            <p>Dependable software for hospitals, restaurants, sweet shops and bars.</p>
          </div>
          <nav aria-label="Products" className="footer-col">
            <h2 className="footer-title">Products</h2>
            <ul>
              {products.map((p) => <li key={p.id}><a href={p.path}>{p.name}</a></li>)}
            </ul>
          </nav>
          <div className="footer-col">
            <h2 className="footer-title">Contact</h2>
            <ul>
              <li><a href={`mailto:${CONTACT_EMAIL}`}><Mail size={16} aria-hidden="true" /> {CONTACT_EMAIL}</a></li>
            </ul>
          </div>
        </div>
        <div className="container footer-bottom">
          <p>© {new Date().getFullYear()} Vyaptek. All rights reserved.</p>
        </div>
      </footer>
    );
  }
  ```
  ```css
  .footer { background: var(--ink); padding: 64px 0 28px; }
  .footer .brand { color: #FFFFFF; }
  .footer p { color: #CBD5E1; margin-top: 12px; max-width: 40ch; }
  .footer-grid { display: grid; gap: 40px; grid-template-columns: 1fr; }
  @media (min-width: 768px) { .footer-grid { grid-template-columns: 2fr 1fr 1fr; } }
  .footer-title { font-size: 0.8125rem; text-transform: uppercase; letter-spacing: 0.08em; color: #FFFFFF; margin-bottom: 8px; }
  .footer ul { list-style: none; }
  .footer a { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; min-width: 44px; color: #E2E8F0; text-decoration: none; }
  .footer a:hover { color: #FFFFFF; text-decoration: underline; }
  .footer :focus-visible { outline-color: #FFFFFF; }
  .footer-bottom { border-top: 1px solid rgb(255 255 255 / 0.12); margin-top: 40px; padding-top: 20px; }
  .footer-bottom p { font-size: 0.875rem; margin: 0; max-width: none; }
  ```
- [ ] Replace `src/components/Hero.tsx` and `Hero.css` (product hero; neither the text nor the image is wrapped in Reveal, so the first paint shows the heading at once and LCP is not delayed):
  ```tsx
  import { ArrowRight } from 'lucide-react';
  import DeviceFrame from './DeviceFrame';
  import type { ProductConfig } from '../types';
  import './Hero.css';

  interface HeroProps {
    product: ProductConfig;
    onOpenEnquiry: () => void;
  }

  export default function Hero({ product, onOpenEnquiry }: HeroProps) {
    return (
      <section className="hero">
        <div className="hero-glow" aria-hidden="true" />
        <div className="container hero-grid">
          <div className="hero-text">
            <p className="eyebrow">{product.fullName}</p>
            <h1>{product.hero.title}</h1>
            <p className="lead">{product.hero.subtitle}</p>
            <div className="hero-actions">
              <button type="button" className="btn btn-primary" onClick={onOpenEnquiry}>
                Request a demo <ArrowRight size={18} aria-hidden="true" />
              </button>
              <a className="btn btn-ghost" href="#modules">Explore modules</a>
            </div>
          </div>
          <div className="hero-visual">
            <DeviceFrame shot={product.hero.screenshot} priority className="float" />
          </div>
        </div>
      </section>
    );
  }
  ```
  ```css
  .hero { position: relative; overflow: hidden; padding: 48px 0 72px; }
  @media (min-width: 1024px) { .hero { padding: 88px 0 112px; } }
  .hero-glow { position: absolute; top: -30%; right: -20%; width: 80vw; height: 80vw; max-width: 900px; max-height: 900px; background: radial-gradient(closest-side, var(--glow), transparent); pointer-events: none; }
  .hero-grid { position: relative; display: grid; gap: 48px; align-items: center; }
  @media (min-width: 1024px) { .hero-grid { grid-template-columns: 1.05fr 1fr; } }
  .hero-text h1 { margin-bottom: 20px; }
  ```
- [ ] Replace `src/components/CallToAction.tsx` and `CallToAction.css`:
  ```tsx
  import { ArrowRight } from 'lucide-react';
  import Reveal from './Reveal';
  import './CallToAction.css';

  interface CallToActionProps {
    title: string;
    description: string;
    onOpen: () => void;
  }

  export default function CallToAction({ title, description, onOpen }: CallToActionProps) {
    return (
      <section className="section">
        <div className="container">
          <Reveal className="cta">
            <h2>{title}</h2>
            <p>{description}</p>
            <button type="button" className="btn btn-primary" onClick={onOpen}>
              Request a demo <ArrowRight size={18} aria-hidden="true" />
            </button>
          </Reveal>
        </div>
      </section>
    );
  }
  ```
  ```css
  .cta { text-align: center; padding: 56px 24px; border-radius: var(--radius-lg); background: var(--accent-soft); border: 1px solid var(--border); }
  .cta h2 { margin-bottom: 12px; }
  .cta p { margin: 0 auto 28px; max-width: 52ch; }
  ```
- [ ] Replace `src/sections/Modules.tsx` and `Modules.css` (bento grid: cards 1, 4 and 5 span two columns, so six cards fill three rows):
  ```tsx
  import Reveal from '../components/Reveal';
  import type { FeatureItem } from '../types';
  import './Modules.css';

  interface ModulesProps {
    title: string;
    subtitle: string;
    items: FeatureItem[];
  }

  export default function Modules({ title, subtitle, items }: ModulesProps) {
    return (
      <section id="modules" className="section">
        <div className="container">
          <Reveal className="section-head">
            <p className="eyebrow">Modules</p>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </Reveal>
          <ul className="bento">
            {items.map((item, i) => (
              <li key={item.title} data-testid="module-card">
                <Reveal delay={(i % 3) * 0.05} className="card bento-card">
                  <span className="icon-chip" aria-hidden="true">{item.icon}</span>
                  <h3>{item.title}</h3>
                  <p>{item.desc}</p>
                </Reveal>
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  }
  ```
  ```css
  .bento { list-style: none; display: grid; gap: 16px; grid-template-columns: 1fr; }
  @media (min-width: 640px) { .bento { grid-template-columns: repeat(2, 1fr); } }
  @media (min-width: 1024px) {
    .bento { grid-template-columns: repeat(3, 1fr); }
    .bento > li:is(:nth-child(1), :nth-child(4), :nth-child(5)) { grid-column: span 2; }
  }
  .bento-card { height: 100%; padding: 28px; transition-property: transform, box-shadow, border-color, background-color, color; }
  .bento-card:hover { transform: translateY(-3px); box-shadow: var(--shadow); border-color: color-mix(in srgb, var(--accent) 35%, var(--border)); }
  .bento-card h3 { margin-bottom: 8px; }
  ```
- [ ] Replace `src/sections/Features.tsx` and `Features.css`:
  ```tsx
  import Reveal from '../components/Reveal';
  import type { FeatureItem } from '../types';
  import './Features.css';

  interface FeaturesProps {
    id?: string;
    eyebrow: string;
    title: string;
    subtitle: string;
    items: FeatureItem[];
  }

  export default function Features({ id = 'features', eyebrow, title, subtitle, items }: FeaturesProps) {
    return (
      <section id={id} className="section features">
        <div className="container">
          <Reveal className="section-head">
            <p className="eyebrow">{eyebrow}</p>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </Reveal>
          <ul className="features-grid">
            {items.map((item, i) => (
              <li key={item.title} data-testid="feature-card">
                <Reveal delay={i * 0.05} className="feature">
                  <span className="icon-chip" aria-hidden="true">{item.icon}</span>
                  <h3>{item.title}</h3>
                  <p>{item.desc}</p>
                </Reveal>
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  }
  ```
  ```css
  .features { background: var(--surface); border-block: 1px solid var(--border); }
  .features-grid { list-style: none; display: grid; gap: 32px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
  .feature h3 { margin-bottom: 6px; }
  ```
- [ ] Create `src/pages/ProductPage.tsx`, replacing the old file:
  ```tsx
  import Hero from '../components/Hero';
  import CallToAction from '../components/CallToAction';
  import Modules from '../sections/Modules';
  import Features from '../sections/Features';
  import type { ProductConfig } from '../types';

  interface ProductPageProps {
    product: ProductConfig;
    onOpenEnquiry: () => void;
  }

  export default function ProductPage({ product, onOpenEnquiry }: ProductPageProps) {
    return (
      <>
        <Hero product={product} onOpenEnquiry={onOpenEnquiry} />
        <Modules title={product.modulesTitle} subtitle={product.modulesSubtitle} items={product.modules} />
        <Features eyebrow="Why choose us" title={`Why ${product.name}`} subtitle={product.featuresSubtitle} items={product.features} />
        <CallToAction title={product.cta.title} description={product.cta.description} onOpen={onOpenEnquiry} />
      </>
    );
  }
  ```
- [ ] Create `src/pages/HomePage.tsx` (version 1: hero collage, product cards, why Vyaptek, CTA. Phase 5 adds the switcher):
  ```tsx
  import { ArrowRight } from 'lucide-react';
  import Reveal from '../components/Reveal';
  import DeviceFrame from '../components/DeviceFrame';
  import CallToAction from '../components/CallToAction';
  import Features from '../sections/Features';
  import { getProduct, products } from '../data/products';
  import { whyVyaptek } from '../data/site';
  import type { EnquiryProduct, ProductId } from '../types';
  import './pages.css';

  interface HomePageProps {
    selected: ProductId;
    onSelect: (id: ProductId) => void;
    onOpenEnquiry: (product: EnquiryProduct | null) => void;
  }

  export default function HomePage({ onOpenEnquiry }: HomePageProps) {
    const hms = getProduct('hms');
    const pms = getProduct('pms');
    return (
      <>
        <section className="hero home-hero">
          <div className="hero-glow" aria-hidden="true" />
          <div className="container hero-grid">
            <div className="hero-text">
              <p className="eyebrow">Vyaptek</p>
              <h1>Software that keeps hospitals and restaurants running</h1>
              <p className="lead">
                Vyaptek HMS runs hospitals from registration to discharge. Vyaptek PMS runs billing, KOTs and table orders
                for restaurants, sweet shops and bars. Both are simple, secure and dependable.
              </p>
              <div className="hero-actions">
                <button type="button" className="btn btn-primary" onClick={() => onOpenEnquiry(null)}>
                  Request a demo <ArrowRight size={18} aria-hidden="true" />
                </button>
                <a className="btn btn-ghost" href="#products">Explore products</a>
              </div>
            </div>
            <div className="home-collage" aria-hidden="true">
              <div data-theme="hms" className="collage-back"><DeviceFrame shot={{ ...hms.hero.screenshot, alt: '' }} priority /></div>
              <div data-theme="pms" className="collage-front float"><DeviceFrame shot={{ ...pms.hero.screenshot, alt: '' }} priority /></div>
            </div>
          </div>
        </section>

        <section id="products" className="section">
          <div className="container">
            <Reveal className="section-head center">
              <p className="eyebrow">Products</p>
              <h2>Two products, one standard of reliability</h2>
            </Reveal>
            <ul className="product-cards">
              {products.map((p, i) => (
                <li key={p.id} data-testid="product-card" data-theme={p.id} className="product-card">
                  <Reveal delay={i * 0.08} className="product-card-inner">
                    <p className="eyebrow">{p.audience}</p>
                    <h3>{p.name}</h3>
                    <p>{p.tagline}</p>
                    <a className="btn btn-ghost" href={p.path}>View {p.name} <ArrowRight size={18} aria-hidden="true" /></a>
                  </Reveal>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <Features id="why" eyebrow="Why Vyaptek" title="Built to be relied on" subtitle="The same standards go into every Vyaptek product." items={whyVyaptek} />
        <CallToAction title="See Vyaptek in action" description="Tell us about your hospital or outlet and we'll set up a demo." onOpen={() => onOpenEnquiry(null)} />
      </>
    );
  }
  ```
  `selected` and `onSelect` are in the props interface already, so Phase 5 only changes the component body.
- [ ] Create `src/pages/NotFoundPage.tsx`:
  ```tsx
  export default function NotFoundPage() {
    return (
      <section className="section notfound">
        <div className="container">
          <p className="eyebrow">404</p>
          <h1>Page not found</h1>
          <p className="lead">The page you're looking for doesn't exist or has moved.</p>
          <div className="hero-actions">
            <a className="btn btn-primary" href="/">Go to Home</a>
            <a className="btn btn-ghost" href="/hms/">Vyaptek HMS</a>
            <a className="btn btn-ghost" href="/pms/">Vyaptek PMS</a>
          </div>
        </div>
      </section>
    );
  }
  ```
- [ ] Create `src/pages/pages.css`:
  ```css
  .home-collage { position: relative; padding-bottom: 14%; }
  .collage-back { width: 88%; }
  .collage-front { position: absolute; right: 0; bottom: 0; width: 68%; }
  .product-cards { list-style: none; display: grid; gap: 20px; grid-template-columns: 1fr; }
  @media (min-width: 768px) { .product-cards { grid-template-columns: 1fr 1fr; } }
  .product-card { border-radius: var(--radius-lg); background: var(--surface); border: 1px solid var(--border); box-shadow: var(--shadow-sm); overflow: hidden; transition-property: transform, box-shadow; }
  .product-card:hover { transform: translateY(-4px); box-shadow: var(--shadow); }
  .product-card-inner { height: 100%; padding: 32px; background: linear-gradient(160deg, var(--accent-soft), var(--surface) 55%); }
  .product-card h3 { font-size: 1.75rem; margin-bottom: 8px; }
  .product-card p:not(.eyebrow) { margin-bottom: 24px; }
  .notfound { min-height: 60vh; }
  ```
  `.product-card` and `.home-collage` children carry their own `data-theme`, so each card shows its product's palette on the home page.
- [ ] Run: `npm test` — expect: PASS (pageId, products, Navbar, enquiry).
- [ ] Run: `npm run typecheck` — expect: no errors.
- [ ] Run: `npx playwright test routes privacy theme layout motion a11y enquiry` — expect: PASS, except `AC-3.2` (the `#apps` headings come in Phase 4), `AC-6.6`, `AC-6.7` and `AC-6.4 home in PMS palette` (the switcher comes in Phase 5).
- [ ] Run: `grep -rn "github" src index.html hms pms 404.html` — expect: no output.
- [ ] Commit: `feat(001): multi-page site with HMS/PMS themes, design system and no public downloads`

---

## Phase 4: PMS Apps Showcase

**Implements:** FR-1 (apps, demo media) | **Satisfies:** AC-3.2 (apps), AC-3.5, Error Scenario (missing media)
**Files:** `src/sections/AppShowcase.tsx`, `src/sections/AppShowcase.css`, `src/sections/AppShowcase.test.tsx`, `src/pages/ProductPage.tsx`
**Interfaces:** Consumes: `ProductApp`, `Reveal` (with `from`), `DeviceFrame`. Produces: `<AppShowcase apps={ProductApp[]} />`, rendered as `section#apps`.

The three PMS screens slide in from the left, from below and from the right inside device frames. With reduce-motion on, they appear still, through Reveal.

- [ ] Write the failing test `src/sections/AppShowcase.test.tsx`:
  ```tsx
  import { describe, expect, it } from 'vitest';
  import { render, screen } from '@testing-library/react';
  import AppShowcase from './AppShowcase';
  import { getProduct } from '../data/products';

  describe('AppShowcase', () => {
    it('shows each PMS app with its screenshot and description', () => {
      render(<AppShowcase apps={getProduct('pms').apps} />);
      for (const name of ['Admin', 'POS', 'Captain']) {
        expect(screen.getByRole('heading', { name })).toBeInTheDocument();
        expect(screen.getByRole('img', { name: new RegExp(`^Vyaptek PMS ${name} app`) })).toBeInTheDocument();
      }
      expect(screen.getAllByTestId('device-frame')).toHaveLength(3);
    });
  });
  ```
- [ ] Run: `npx vitest run src/sections/AppShowcase.test.tsx` — expect: FAIL (module not found).
- [ ] Implement `src/sections/AppShowcase.tsx` and `AppShowcase.css`:
  ```tsx
  import Reveal from '../components/Reveal';
  import DeviceFrame from '../components/DeviceFrame';
  import type { ProductApp } from '../types';
  import './AppShowcase.css';

  const FROM = ['left', 'up', 'right'] as const;

  export default function AppShowcase({ apps }: { apps: ProductApp[] }) {
    return (
      <section id="apps" className="section apps">
        <div className="container">
          <Reveal className="section-head center">
            <p className="eyebrow">Three apps, one system</p>
            <h2>Admin, POS and Captain work together</h2>
            <p>Set up once in Admin, bill at the counter with POS and take table orders on phones with Captain.</p>
          </Reveal>
          <ul className="apps-stage">
            {apps.map((app, i) => (
              <li key={app.name} className={`apps-item apps-item-${app.screenshot.device}`}>
                <Reveal from={FROM[i % FROM.length]} delay={i * 0.075}>
                  <DeviceFrame shot={app.screenshot} />
                  <h3>{app.name}</h3>
                  <p>{app.desc}</p>
                </Reveal>
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  }
  ```
  ```css
  .apps { overflow: hidden; }
  .apps-stage { list-style: none; display: grid; gap: 48px; align-items: end; }
  @media (min-width: 1024px) { .apps-stage { grid-template-columns: 1.25fr 1.25fr 0.6fr; gap: 32px; } }
  .apps-item h3 { margin: 22px 0 6px; font-size: 1.375rem; }
  .apps-item-phone h3, .apps-item-phone p { text-align: center; }
  ```
- [ ] Update `src/pages/ProductPage.tsx` (full file):
  ```tsx
  import Hero from '../components/Hero';
  import CallToAction from '../components/CallToAction';
  import Modules from '../sections/Modules';
  import Features from '../sections/Features';
  import AppShowcase from '../sections/AppShowcase';
  import type { ProductConfig } from '../types';

  interface ProductPageProps {
    product: ProductConfig;
    onOpenEnquiry: () => void;
  }

  export default function ProductPage({ product, onOpenEnquiry }: ProductPageProps) {
    return (
      <>
        <Hero product={product} onOpenEnquiry={onOpenEnquiry} />
        {product.apps.length > 0 && <AppShowcase apps={product.apps} />}
        <Modules title={product.modulesTitle} subtitle={product.modulesSubtitle} items={product.modules} />
        <Features eyebrow="Why choose us" title={`Why ${product.name}`} subtitle={product.featuresSubtitle} items={product.features} />
        <CallToAction title={product.cta.title} description={product.cta.description} onOpen={onOpenEnquiry} />
      </>
    );
  }
  ```
- [ ] Run: `npx vitest run src/sections/AppShowcase.test.tsx` — expect: PASS.
- [ ] Run: `npx playwright test media routes layout` — expect: PASS.
- [ ] Commit: `feat(001): PMS Admin/POS/Captain showcase with animated device frames`

---

## Phase 5: Home Product Switcher

**Implements:** FR-2 (switcher), FR-5 | **Satisfies:** AC-6.6, AC-6.7, AC-6.4 (home in PMS palette)
**Files:** `src/components/ProductSwitcher.tsx`, `src/components/ProductSwitcher.css`, `src/components/ProductSwitcher.test.tsx`, `src/pages/HomePage.tsx`, `src/pages/pages.css`
**Interfaces:** Consumes: `products`, `getProduct`, `DeviceFrame`, `Site`'s `homeProduct` state (via `HomePage`'s `selected`/`onSelect`). Produces: `<ProductSwitcher products selected onSelect />` (role `tablist`, tabs labelled by product name, panel id `showcase-panel`).

Choosing a product swaps the showcase panel (crossfade, 0.25 s) and sets the page theme. Every themed colour transitions in 0.3 s through the `.site *` rule, which is within the 400 ms limit. All tabs stay in the tab order, so Tab + Enter works as well as the arrow keys (AC-6.7).

- [ ] Write the failing test `src/components/ProductSwitcher.test.tsx`:
  ```tsx
  import { useState } from 'react';
  import { describe, expect, it, vi } from 'vitest';
  import { render, screen } from '@testing-library/react';
  import userEvent from '@testing-library/user-event';
  import ProductSwitcher from './ProductSwitcher';
  import { products } from '../data/products';
  import type { ProductId } from '../types';

  function Harness({ onSelect }: { onSelect: (id: ProductId) => void }) {
    const [selected, setSelected] = useState<ProductId>('hms');
    return <ProductSwitcher products={products} selected={selected} onSelect={(id) => { setSelected(id); onSelect(id); }} />;
  }

  describe('ProductSwitcher', () => {
    it('selects by click', async () => {
      const onSelect = vi.fn();
      render(<Harness onSelect={onSelect} />);
      await userEvent.setup().click(screen.getByRole('tab', { name: 'Vyaptek PMS' }));
      expect(onSelect).toHaveBeenCalledWith('pms');
      expect(screen.getByRole('tab', { name: 'Vyaptek PMS' })).toHaveAttribute('aria-selected', 'true');
    });

    it('selects and moves focus with arrow keys, and with Tab + Enter', async () => {
      const onSelect = vi.fn();
      const user = userEvent.setup();
      render(<Harness onSelect={onSelect} />);
      screen.getByRole('tab', { name: 'Vyaptek HMS' }).focus();
      await user.keyboard('{ArrowRight}');
      expect(screen.getByRole('tab', { name: 'Vyaptek PMS' })).toHaveFocus();
      expect(onSelect).toHaveBeenLastCalledWith('pms');
      await user.keyboard('{ArrowRight}');
      expect(onSelect).toHaveBeenLastCalledWith('hms');
      await user.tab();
      await user.keyboard('{Enter}');
      expect(onSelect).toHaveBeenLastCalledWith('pms');
    });
  });
  ```
- [ ] Run: `npx vitest run src/components/ProductSwitcher.test.tsx` — expect: FAIL (module not found).
- [ ] Implement `src/components/ProductSwitcher.tsx` and `ProductSwitcher.css`:
  ```tsx
  import { useRef, type KeyboardEvent } from 'react';
  import type { ProductConfig, ProductId } from '../types';
  import './ProductSwitcher.css';

  interface ProductSwitcherProps {
    products: ProductConfig[];
    selected: ProductId;
    onSelect: (id: ProductId) => void;
  }

  export default function ProductSwitcher({ products, selected, onSelect }: ProductSwitcherProps) {
    const tabs = useRef<Partial<Record<ProductId, HTMLButtonElement | null>>>({});

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
      const i = products.findIndex((p) => p.id === selected);
      const last = products.length - 1;
      const next =
        e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % products.length
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i - 1 + products.length) % products.length
        : e.key === 'Home' ? 0
        : e.key === 'End' ? last
        : -1;
      if (next < 0) return;
      e.preventDefault();
      const id = products[next].id;
      onSelect(id);
      tabs.current[id]?.focus();
    };

    return (
      <div role="tablist" aria-label="Choose a product" className="switcher" onKeyDown={onKeyDown}>
        {products.map((p) => (
          <button
            key={p.id}
            ref={(el) => { tabs.current[p.id] = el; }}
            type="button"
            role="tab"
            id={`tab-${p.id}`}
            aria-selected={p.id === selected}
            aria-controls="showcase-panel"
            className="switcher-tab"
            onClick={() => onSelect(p.id)}
          >
            {p.name}
          </button>
        ))}
      </div>
    );
  }
  ```
  ```css
  .switcher { display: inline-flex; gap: 4px; padding: 6px; border-radius: 999px; background: var(--subtle); border: 1px solid var(--border); margin-bottom: 40px; }
  .switcher-tab { min-height: 44px; min-width: 120px; padding: 0 22px; border: 0; border-radius: 999px; background: transparent; font-weight: 650; color: var(--ink-secondary); cursor: pointer; }
  .switcher-tab:hover { color: var(--ink); }
  .switcher-tab[aria-selected='true'] { background: var(--accent); color: var(--accent-text); box-shadow: 0 8px 20px -10px var(--glow-strong); }
  ```
- [ ] Update `src/pages/HomePage.tsx` (full file; adds the showcase section between the product cards and Why Vyaptek):
  ```tsx
  import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
  import { ArrowRight, Check } from 'lucide-react';
  import Reveal from '../components/Reveal';
  import DeviceFrame from '../components/DeviceFrame';
  import CallToAction from '../components/CallToAction';
  import ProductSwitcher from '../components/ProductSwitcher';
  import Features from '../sections/Features';
  import { getProduct, products } from '../data/products';
  import { whyVyaptek } from '../data/site';
  import type { EnquiryProduct, ProductId } from '../types';
  import './pages.css';

  interface HomePageProps {
    selected: ProductId;
    onSelect: (id: ProductId) => void;
    onOpenEnquiry: (product: EnquiryProduct | null) => void;
  }

  export default function HomePage({ selected, onSelect, onOpenEnquiry }: HomePageProps) {
    const reduce = useReducedMotion();
    const hms = getProduct('hms');
    const pms = getProduct('pms');
    const current = getProduct(selected);

    return (
      <>
        <section className="hero home-hero">
          <div className="hero-glow" aria-hidden="true" />
          <div className="container hero-grid">
            <div className="hero-text">
              <p className="eyebrow">Vyaptek</p>
              <h1>Software that keeps hospitals and restaurants running</h1>
              <p className="lead">
                Vyaptek HMS runs hospitals from registration to discharge. Vyaptek PMS runs billing, KOTs and table orders
                for restaurants, sweet shops and bars. Both are simple, secure and dependable.
              </p>
              <div className="hero-actions">
                <button type="button" className="btn btn-primary" onClick={() => onOpenEnquiry(null)}>
                  Request a demo <ArrowRight size={18} aria-hidden="true" />
                </button>
                <a className="btn btn-ghost" href="#products">Explore products</a>
              </div>
            </div>
            <div className="home-collage" aria-hidden="true">
              <div data-theme="hms" className="collage-back"><DeviceFrame shot={{ ...hms.hero.screenshot, alt: '' }} priority /></div>
              <div data-theme="pms" className="collage-front float"><DeviceFrame shot={{ ...pms.hero.screenshot, alt: '' }} priority /></div>
            </div>
          </div>
        </section>

        <section id="products" className="section">
          <div className="container">
            <Reveal className="section-head center">
              <p className="eyebrow">Products</p>
              <h2>Two products, one standard of reliability</h2>
            </Reveal>
            <ul className="product-cards">
              {products.map((p, i) => (
                <li key={p.id} data-testid="product-card" data-theme={p.id} className="product-card">
                  <Reveal delay={i * 0.08} className="product-card-inner">
                    <p className="eyebrow">{p.audience}</p>
                    <h3>{p.name}</h3>
                    <p>{p.tagline}</p>
                    <a className="btn btn-ghost" href={p.path}>View {p.name} <ArrowRight size={18} aria-hidden="true" /></a>
                  </Reveal>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="showcase" className="section showcase">
          <div className="container">
            <Reveal className="section-head center">
              <p className="eyebrow">See it in action</p>
              <h2>Pick a product to preview</h2>
            </Reveal>
            <div className="showcase-switcher">
              <ProductSwitcher products={products} selected={selected} onSelect={onSelect} />
            </div>
            <p className="sr-only" aria-live="polite">Showing {current.name}</p>
            <div id="showcase-panel" role="tabpanel" aria-labelledby={`tab-${selected}`}>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={selected}
                  className="showcase-panel"
                  initial={reduce ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? undefined : { opacity: 0, y: -12 }}
                  transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div>
                    <p className="eyebrow">{current.audience}</p>
                    <h3 className="showcase-title">{current.name}</h3>
                    <p>{current.tagline}</p>
                    <ul className="showcase-list">
                      {current.highlights.map((h) => (
                        <li key={h}><Check size={18} aria-hidden="true" /> {h}</li>
                      ))}
                    </ul>
                    <a className="btn btn-primary" href={current.path}>View {current.name} <ArrowRight size={18} aria-hidden="true" /></a>
                  </div>
                  <DeviceFrame shot={current.hero.screenshot} />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </section>

        <Features id="why" eyebrow="Why Vyaptek" title="Built to be relied on" subtitle="The same standards go into every Vyaptek product." items={whyVyaptek} />
        <CallToAction title="See Vyaptek in action" description="Tell us about your hospital or outlet and we'll set up a demo." onOpen={() => onOpenEnquiry(null)} />
      </>
    );
  }
  ```
- [ ] Append to `src/pages/pages.css`:
  ```css
  .showcase { background: var(--surface); border-block: 1px solid var(--border); }
  .showcase-switcher { display: flex; justify-content: center; }
  .showcase-panel { display: grid; gap: 40px; align-items: center; }
  @media (min-width: 1024px) { .showcase-panel { grid-template-columns: 1fr 1.15fr; } }
  .showcase-title { font-size: clamp(1.75rem, 2vw + 1rem, 2.5rem); margin-bottom: 8px; }
  .showcase-list { list-style: none; display: grid; gap: 12px; margin: 24px 0 32px; }
  .showcase-list li { display: flex; gap: 10px; align-items: center; color: var(--ink); }
  .showcase-list svg { color: var(--accent); flex: none; }
  ```
- [ ] Run: `npx vitest run` — expect: PASS.
- [ ] Run: `npx playwright test theme a11y` — expect: PASS, including AC-6.6, AC-6.7 and "home in PMS palette".
- [ ] Commit: `feat(001): home product switcher that previews each product in its palette`

---

## Phase 6: Integration Verification

**Implements:** All FRs | **Satisfies:** All ACs, NFR Performance, NFR Security, NFR Reliability

- [ ] Run: `npm run typecheck && npm test && npm run lint` — expect: no type errors, all Vitest suites pass, no lint errors. Note: `eslint.config.js` only covers `.js`/`.jsx` files, so lint does not check the new `.ts`/`.tsx` code; `npm run typecheck` is the real check here. Extending lint to TypeScript (with `typescript-eslint`) is a separate change.
- [ ] Run: `npm run test:e2e` — expect: every test passes, with 0 failed. Investigate any failure with `npx playwright show-trace test-results/**/trace.zip`.
- [ ] Performance (NFR): with `npx vite preview --port 4173` running, run for each page:
  `npx lighthouse http://localhost:4173/pms/ --only-categories=performance --form-factor=mobile --quiet --output=json --output-path=./test-results/lh-pms.json --chrome-flags="--headless"`
  (repeat for `/` and `/hms/`), then `node -e "const r=require('./test-results/lh-pms.json').audits; console.log(r['largest-contentful-paint'].displayValue, r['cumulative-layout-shift'].displayValue)"`.
  Expect LCP ≤ 2.5 s and CLS ≤ 0.1 on each page. If LCP is over, in this order: self-host Inter (download the woff2 into `public/fonts/`, replace the Google Fonts `<link>` with an `@font-face` in `src/styles/index.css` and a `<link rel="preload" as="font" crossorigin>`), then re-capture the hero JPEG at a lower quality (Phase 1), and re-check after each step.
- [ ] Animation smoothness (NFR): in Chrome DevTools > Performance, with a 4× CPU slowdown, record a scroll through `/pms/`. Expect no frame longer than 50 ms during scroll.
- [ ] Manual walkthrough of every AC in `docs/specs/001-multi-product-site/spec.md` on a real phone over the deployed preview, and tick the boxes in spec.md.
- [ ] Deploy check: `npm run build && ls dist dist/hms dist/pms && cat dist/CNAME`. Expect `index.html`, `404.html`, `hms/index.html`, `pms/index.html`, `products/`, and `www.vyaptek.com`.
- [ ] Commit: `feat(001): complete multi-product website and visual refresh`

---

## Quickstart Validation

1. `npm install && npx playwright install chromium`
2. `npm run dev` and open http://localhost:5173/. You should see both product cards. Choose **Vyaptek PMS** in the switcher: the page turns Terracotta. **View Vyaptek PMS** opens `/pms/`.
3. On `/pms/`, scroll: the Admin, POS and Captain screenshots slide in. **Request a demo** opens the dialog with PMS selected. Submitting a 5-digit mobile number shows "Enter a 10-digit mobile number".
4. Open http://localhost:5173/hms/ directly: teal palette, six modules, no Download button anywhere.
5. In macOS System Settings > Accessibility > Display, turn on "Reduce motion" and reload: everything appears at once, with no floating screenshots.
6. `npm test && npm run test:e2e`: all green.
7. `npm run deploy` publishes to GitHub Pages. Afterwards, open https://www.vyaptek.com/pms/ and https://www.vyaptek.com/anything to see the not-found page.

---

## Spec Coverage (self-review)

| Spec item | Phase |
|---|---|
| FR-1 Product pages | 1 (media), 3, 4 |
| FR-2 Home page | 3, 5 |
| FR-3 Enquiry | 2, wired in 3 |
| FR-4 No public downloads | 3 (deletion), checked in 0 |
| FR-5 Visual refresh | 3, 4, 5 |
| AC-1.1–1.3, AC-2.1–2.2 | 3 |
| AC-3.1, 3.3, 3.4 | 3 · AC-3.2 in 3 and 4 · AC-3.5 in 1 and 4 |
| AC-4.1–4.4 | 2 (unit), 3 (e2e) |
| AC-5.1–5.2 | 3 |
| AC-6.1–6.5 | 3 · AC-6.6–6.7 in 5 |
| NFR Performance / Security / Reliability | 6 / 3 / 2 |
| Error Scenarios: not found, submit failure, double submit, missing screenshot | 3, 2, 2, 4 |
| FR-1 share previews (`og:*` tags) | 3 |
| FR-3 no mailbox address in shipped code | 2 (alias), checked in 0 |
