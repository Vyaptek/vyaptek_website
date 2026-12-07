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
