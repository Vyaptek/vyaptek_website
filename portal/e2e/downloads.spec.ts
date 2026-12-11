import { createHash } from 'node:crypto';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const ADMIN_USER = process.env.BOOTSTRAP_ADMIN_USERNAME || 'admin';
const ADMIN_PASS = process.env.BOOTSTRAP_ADMIN_NEW_PASSWORD || 'StrongAdmin123!';
const MOCK_GH_PORT = Number(process.env.MOCK_GITHUB_PORT || 18081);

// Deterministic test installer payloads (128 KB each so browser download + Range resume + SHA-256 run fast & cleanly)
const PMS_BYTES = Buffer.alloc(128 * 1024);
const HMS_BYTES = Buffer.alloc(96 * 1024);
for (let i = 0; i < PMS_BYTES.length; i++) PMS_BYTES[i] = (i * 17 + 3) & 0xff;
for (let i = 0; i < HMS_BYTES.length; i++) HMS_BYTES[i] = (i * 29 + 11) & 0xff;
const PMS_SHA256 = createHash('sha256').update(PMS_BYTES).digest('hex');

let mockServer: http.Server;
let mockMode: 'ok' | 'auth_fail' | 'down' = 'ok';

async function startMockGitHub() {
  mockServer = http.createServer((req, res) => {
    const url = req.url ?? '';

    if (mockMode === 'auth_fail') {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'Bad credentials' }));
      return;
    }
    if (mockMode === 'down') {
      res.writeHead(503, { 'Content-Type': 'text/plain' });
      res.end('Upstream unavailable');
      return;
    }

    if (url.startsWith('/repos/Vyaptek/hms_installer/releases?')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify([
          {
            id: 10,
            tag_name: 'v2.4.1-rc1',
            draft: false,
            prerelease: true,
            published_at: '2026-12-10T10:00:00Z',
            assets: [{ id: 1001, name: 'VyaptekHMS-Setup-2.4.1-rc1.exe', size: HMS_BYTES.length }],
          },
          {
            id: 11,
            tag_name: 'v2.4.0',
            draft: false,
            prerelease: false,
            published_at: '2026-12-06T09:00:00Z',
            assets: [{ id: 1002, name: 'VyaptekHMS-Setup-2.4.0.exe', size: HMS_BYTES.length }],
          },
        ]),
      );
      return;
    }

    if (url.startsWith('/repos/Vyaptek/vyaptek-pms-installer/releases?')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify([
          {
            id: 20,
            tag_name: 'v0.2.0',
            draft: false,
            prerelease: false,
            published_at: '2026-12-10T10:00:00Z',
            assets: [{ id: 2001, name: 'README.txt', size: 120 }],
          },
          {
            id: 21,
            tag_name: 'v0.1.0',
            draft: false,
            prerelease: false,
            published_at: '2026-12-07T08:00:00Z',
            assets: [
              { id: 2002, name: 'VyaptekPMS-Setup-0.1.0.exe', size: PMS_BYTES.length },
              { id: 2003, name: 'VyaptekPMS-Setup-0.1.0.exe.sha256', size: 100 },
            ],
          },
        ]),
      );
      return;
    }

    if (url === '/repos/Vyaptek/hms_installer/releases/assets/1002') {
      res.writeHead(302, {
        Location: `http://127.0.0.1:${MOCK_GH_PORT}/cdn/VyaptekHMS-Setup-2.4.0.exe`,
      });
      res.end();
      return;
    }

    if (url === '/repos/Vyaptek/vyaptek-pms-installer/releases/assets/2002') {
      res.writeHead(302, {
        Location: `http://127.0.0.1:${MOCK_GH_PORT}/cdn/VyaptekPMS-Setup-0.1.0.exe`,
      });
      res.end();
      return;
    }

    if (url === '/repos/Vyaptek/vyaptek-pms-installer/releases/assets/2003') {
      res.writeHead(302, {
        Location: `http://127.0.0.1:${MOCK_GH_PORT}/cdn/VyaptekPMS-Setup-0.1.0.exe.sha256`,
      });
      res.end();
      return;
    }

    if (url === '/cdn/VyaptekPMS-Setup-0.1.0.exe.sha256') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end(`${PMS_SHA256}  VyaptekPMS-Setup-0.1.0.exe\n`);
      return;
    }

    if (url.startsWith('/cdn/Vyaptek')) {
      if (req.headers.authorization) {
        res.writeHead(400);
        res.end('Authorization header leaked to CDN');
        return;
      }
      const bytes = url.includes('HMS') ? HMS_BYTES : PMS_BYTES;
      const range = req.headers.range;
      if (range && /^bytes=(\d+)-(\d*)$/.test(range)) {
        const m = /^bytes=(\d+)-(\d*)$/.exec(range)!;
        const start = Number(m[1]);
        const end = m[2] ? Math.min(Number(m[2]), bytes.length - 1) : bytes.length - 1;
        const slice = bytes.subarray(start, end + 1);
        res.writeHead(206, {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(slice.length),
          'Content-Range': `bytes ${start}-${end}/${bytes.length}`,
          'x-amz-id-2': 'hidden-cdn-header',
        });
        res.end(slice);
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(bytes.length),
        'x-github-request-id': 'hidden-gh-header',
      });
      res.end(bytes);
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  });

  await new Promise<void>((resolve) => mockServer.listen(MOCK_GH_PORT, '127.0.0.1', resolve));
}

test.describe.serial('Feature 003: Protected Installer Downloads (AC-1.1–AC-4.3)', () => {
  test.beforeAll(async () => {
    await startMockGitHub();
  });

  test.afterAll(async () => {
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  });

  test('AC-1.1–1.5, AC-2.1, AC-2.2, AC-3.2–3.3: Support downloads PMS byte-for-byte with zero GitHub leakage & Range resume', async ({
    page,
    browser,
  }) => {
    mockMode = 'ok';
    const seenNetworkText: string[] = [];
    page.on('request', (req) => {
      seenNetworkText.push(`${req.url()} ${JSON.stringify(req.headers())}`);
    });
    page.on('response', async (res) => {
      seenNetworkText.push(`${res.url()} ${JSON.stringify(res.headers())}`);
      if (res.url().includes('/api/downloads/')) {
        seenNetworkText.push(await res.text().catch(() => ''));
      }
    });

    await page.goto('/login');
    await page.getByLabel('Username').fill('vikram');
    await page.getByLabel('Password').fill('SupportPass123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/agenda$/);

    // Support cannot access Download Log (AC-4.3)
    await page.goto('/admin/downloads');
    await expect(page.getByRole('heading', { name: 'Access refused' })).toBeVisible();

    const navStart = Date.now();
    await page.getByRole('link', { name: 'Downloads' }).click();
    await expect(page).toHaveURL(/\/downloads$/);
    await expect(page.getByTestId('installer-card-hms')).toBeVisible();
    expect(Date.now() - navStart).toBeLessThan(3000);

    // AC-1.3, AC-3.2, AC-3.3: HMS shows 2.4.0 (skipped rc1 prerelease) without checksum; PMS shows 0.1.0 (skipped 0.2.0 no-exe) with checksum
    await expect(page.getByTestId('installer-card-hms')).toContainText('v2.4.0');
    await expect(page.getByTestId('checksum-hms')).toHaveCount(0);
    await expect(page.getByTestId('installer-card-pms')).toContainText('v0.1.0');
    await expect(page.getByTestId('checksum-pms')).toContainText(PMS_SHA256);

    // Trigger real browser download (AC-1.2)
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Download Vyaptek PMS/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('VyaptekPMS-Setup-0.1.0.exe');

    const downloadedUrl = download.url();
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const downloadedBuf = readFileSync(filePath!);
    expect(createHash('sha256').update(downloadedBuf).digest('hex')).toBe(PMS_SHA256);

    // AC-1.4: Range resume using the active session cookie
    const resumeRes = await page.request.get(downloadedUrl, {
      headers: { Range: 'bytes=32768-' },
    });
    expect(resumeRes.status()).toBe(206);
    const resumeBody = await resumeRes.body();
    expect(resumeBody.equals(PMS_BYTES.subarray(32768))).toBe(true);

    // AC-2.1: Inspect page source & all requests/responses for zero GitHub / repo / PAT leakage
    const html = await page.content();
    const fullAuditText = `${html}\n${seenNetworkText.join('\n')}`.toLowerCase();
    for (const forbidden of [
      'github.com',
      'githubusercontent.com',
      'hms_installer',
      'vyaptek-pms-installer',
      'mock-e2e-pat',
    ]) {
      expect(fullAuditText).not.toContain(forbidden);
    }

    // AC-2.2: Opening the copied download URL in an unauthenticated browser context refuses with 0 bytes & shows sign-in
    const anonCtx = await browser.newContext();
    const anonPage = await anonCtx.newPage();
    await anonPage.goto(downloadedUrl);
    await expect(anonPage).toHaveURL(/\/login$/);
    await anonCtx.close();
  });

  test('AC-2.5, AC-2.6, AC-4.1, AC-4.2 & credential error banner: Admin disables user downloads & reviews Download Log', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByLabel('Username').fill(ADMIN_USER);
    await page.getByLabel('Password').fill(ADMIN_PASS);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/admin\/team$/);

    // AC-4.1, AC-4.2: Admin views Download Log and filters for Vikram's PMS download
    await page.getByRole('link', { name: 'Download Log' }).click();
    await expect(page).toHaveURL(/\/admin\/downloads$/);
    await expect(page.locator('table').getByText('VyaptekPMS-Setup-0.1.0.exe').first()).toBeVisible();
    await page.getByLabel('Product').selectOption('pms');
    await expect(page.locator('table').getByText('Vikram Support').first()).toBeVisible();

    // AC-2.6: Toggle download access Off for Vikram from Users page
    await page.getByRole('link', { name: 'Users' }).click();
    await expect(page).toHaveURL(/\/admin\/users$/);
    const vikramCard = page.locator('article', { hasText: 'Vikram Support' });
    await expect(vikramCard.getByRole('button', { name: 'Downloads: On' })).toBeVisible();
    await vikramCard.getByRole('button', { name: 'Downloads: On' }).click();
    await expect(vikramCard.getByRole('button', { name: 'Downloads: Off' })).toBeVisible();

    // Error scenario: simulate 401 credential failure and verify Admin sees exact message
    mockMode = 'auth_fail';
    await page.getByRole('link', { name: 'Downloads' }).click();
    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect(page.getByText('Installer source credential is invalid')).toBeVisible();
    await expect(
      page.getByText('Downloads are temporarily unavailable. Try again in a few minutes'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Download Vyaptek PMS/i })).toBeDisabled();

    mockMode = 'ok';
    await page.getByRole('button', { name: 'Sign out' }).click();

    // AC-2.5: Vikram sees disabled message on Downloads, while My Agenda keeps working
    await page.goto('/login');
    await page.getByLabel('Username').fill('vikram');
    await page.getByLabel('Password').fill('SupportPass123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/agenda$/);
    await expect(page.getByText('Sweet Palace')).toBeVisible();

    await page.getByRole('link', { name: 'Downloads' }).click();
    await expect(
      page.getByText('Downloads are not enabled for your account. Contact your admin'),
    ).toBeVisible();
  });
});
