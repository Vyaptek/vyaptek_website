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
