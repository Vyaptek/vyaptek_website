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
