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
