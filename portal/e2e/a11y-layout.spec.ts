import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const ADMIN_USER = process.env.BOOTSTRAP_ADMIN_USERNAME || 'admin';
const ADMIN_PASS = process.env.BOOTSTRAP_ADMIN_NEW_PASSWORD || 'StrongAdmin123!';

test('FR-7: 360px mobile layout has no horizontal scroll and passes WCAG 2.1 AA', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Vyaptek Staff Portal' })).toBeVisible();

  const loginScroll = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  expect(loginScroll.sw).toBeLessThanOrEqual(loginScroll.cw);

  const loginAxe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(loginAxe.violations).toEqual([]);

  // Sign in as Admin and check Team, All Leads, Add Lead, Users, Audit Log
  await page.getByLabel('Username').fill(ADMIN_USER);
  await page.getByLabel('Password').fill(ADMIN_PASS);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin\/team$/);

  for (const [path, heading] of [
    ['/admin/team', 'Team Overview'],
    ['/admin/leads', 'All Leads'],
    ['/leads/new', 'Add Lead'],
    ['/admin/users', 'Staff Users'],
    ['/admin/downloads', 'Download Log'],
    ['/admin/audit', 'Audit Log'],
    ['/downloads', 'Installer Downloads'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();

    const dims = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
    }));
    expect(dims.sw, `No horizontal overflow on ${path}`).toBeLessThanOrEqual(dims.cw);

    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(axe.violations, `Axe violations on ${path}`).toEqual([]);
  }

  // Phone menu must open on screen even when the page is scrolled (header is sticky).
  const menuToggle = page.getByRole('button', { name: 'Open menu' });
  if (await menuToggle.isVisible()) {
    await page.goto('/admin/users');
    await expect(page.getByRole('heading', { name: 'Staff Users' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reset password' }).first()).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await menuToggle.click();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(8);
    const link = await page.getByRole('link', { name: 'Team' }).boundingBox();
    expect(link!.y, 'first menu link sits below the header, on screen').toBeGreaterThanOrEqual(60);
  }
});
