// Captures product screenshots for the public site (spec 001 AC-3.5).
// A visible browser opens each app; sign in and arrange the screen, then press Enter.
// Use demo data only. The browser profile is kept in .screenshots-profile/ (git-ignored).
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { chromium } from '@playwright/test';

const root = resolve(import.meta.dirname, '..');
const shots = JSON.parse(await readFile(resolve(root, 'scripts/screenshots.json'), 'utf8'));
const only = process.argv[2];
const context = await chromium.launchPersistentContext(resolve(root, '.screenshots-profile'), {
  headless: false,
});
const rl = createInterface({ input: process.stdin, output: process.stdout });

for (const shot of shots.filter((s) => !only || s.file.includes(only))) {
  const page = await context.newPage();
  await page.setViewportSize({ width: shot.width, height: shot.height });
  await page.goto(shot.url, { waitUntil: 'domcontentloaded' });
  await rl.question(`\n${shot.file}\n  ${shot.note}\n  Arrange the screen, then press Enter to capture… `);
  const out = resolve(root, shot.file);
  await mkdir(dirname(out), { recursive: true });
  await page.screenshot({ path: out, type: 'jpeg', quality: 82 });
  console.log(`  saved ${shot.file}`);
  await page.close();
}

rl.close();
await context.close();
