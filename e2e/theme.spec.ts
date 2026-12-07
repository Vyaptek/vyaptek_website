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
