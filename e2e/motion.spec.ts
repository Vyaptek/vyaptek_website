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
