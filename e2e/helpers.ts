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
  const handler = async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
    bodies.push(route.request().postDataJSON());
    if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
    const failed = (opts.status ?? 200) >= 400;
    await route.fulfill({
      status: opts.status ?? 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: failed ? 'false' : 'true' }),
    });
  };
  await page.route('https://formsubmit.co/**', handler);
  await page.route('**/api/public/enquiry', handler);
  return bodies;
}
