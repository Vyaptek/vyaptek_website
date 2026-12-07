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
