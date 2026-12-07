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
