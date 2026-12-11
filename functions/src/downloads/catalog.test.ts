import { describe, expect, it } from 'vitest';
import type { Response } from 'express';
import { createMockRes, FakeFirestore } from '../test/fakeFirestore';
import type { AuthenticatedRequest } from '../middleware/auth';
import { createCatalogHandler, syncAllInstallers } from './catalogSync';
import { fetchLatestInstallerRelease, parseSha256Text } from './githubClient';

function makeJsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('GitHub catalog client & sync (AC-1.3, AC-2.1, AC-3.1–AC-3.3)', () => {
  it('parses SHA-256 text matching the exe filename or standalone hex', () => {
    const hashA = 'a'.repeat(64);
    const hashB = 'b'.repeat(64);
    const multi = `${hashA}  OtherFile.exe\n${hashB} *VyaptekPMS-Setup-0.1.0.exe\n`;
    expect(parseSha256Text(multi, 'VyaptekPMS-Setup-0.1.0.exe')).toBe(hashB);
    expect(parseSha256Text(`${hashA.toUpperCase()}\n`, 'HMS.exe')).toBe(hashA);
    expect(parseSha256Text('no-valid-hash', 'HMS.exe')).toBeNull();
  });

  it('skips draft, prerelease, and no-.exe releases and resolves PMS checksum (AC-1.3, AC-3.2, AC-3.3)', async () => {
    const expectedHash = 'c'.repeat(64);
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/repos/Vyaptek/vyaptek-pms-installer/releases?')) {
        return makeJsonResponse(200, [
          {
            id: 1,
            tag_name: 'v0.3.0-beta.1',
            draft: false,
            prerelease: true,
            published_at: '2026-12-10T10:00:00Z',
            assets: [{ id: 101, name: 'VyaptekPMS-Setup-0.3.0-beta.exe', size: 300_000_000 }],
          },
          {
            id: 2,
            tag_name: 'v0.2.5',
            draft: true,
            prerelease: false,
            published_at: '2026-12-09T10:00:00Z',
            assets: [{ id: 102, name: 'VyaptekPMS-Setup-0.2.5.exe', size: 300_000_000 }],
          },
          {
            id: 3,
            tag_name: 'v0.2.0',
            draft: false,
            prerelease: false,
            published_at: '2026-12-08T10:00:00Z',
            assets: [{ id: 103, name: 'release-notes.pdf', size: 1024 }],
          },
          {
            id: 4,
            tag_name: 'v0.1.0',
            draft: false,
            prerelease: false,
            published_at: '2026-12-07T08:00:00Z',
            assets: [
              { id: 104, name: 'VyaptekPMS-Setup-0.1.0.exe', size: 314_572_800 },
              { id: 105, name: 'VyaptekPMS-Setup-0.1.0.exe.sha256', size: 96 },
            ],
          },
        ]);
      }
      if (url.endsWith('/releases/assets/105')) {
        return new Response(null, {
          status: 302,
          headers: { location: 'https://objects.example.test/pms-sha256' },
        });
      }
      if (url === 'https://objects.example.test/pms-sha256') {
        return new Response(`${expectedHash}  VyaptekPMS-Setup-0.1.0.exe\n`, { status: 200 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const resolved = await fetchLatestInstallerRelease('pms', {
      token: 'pat-secret',
      fetchImpl: fakeFetch,
    });

    expect(resolved).toMatchObject({
      available: true,
      version: '0.1.0',
      fileName: 'VyaptekPMS-Setup-0.1.0.exe',
      fileSizeBytes: 314_572_800,
      assetId: 104,
      sha256: expectedHash,
      releaseDateIst: '2026-12-07',
    });
  });

  it('returns null checksum for HMS when none is published and preserves last known versions on outage/401', async () => {
    const db = new FakeFirestore();
    let mode: 'ok' | 'down' | 'auth' = 'ok';

    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (mode === 'down') return new Response('Service Unavailable', { status: 503 });
      if (mode === 'auth') return new Response('Bad credentials', { status: 401 });

      if (url.includes('/repos/Vyaptek/hms_installer/releases')) {
        return makeJsonResponse(200, [
          {
            id: 11,
            tag_name: 'v2.4.0',
            draft: false,
            prerelease: false,
            published_at: '2026-12-05T12:00:00Z',
            assets: [{ id: 201, name: 'VyaptekHMS-Setup-2.4.0.exe', size: 220_000_000 }],
          },
        ]);
      }
      if (url.includes('/repos/Vyaptek/vyaptek-pms-installer/releases')) {
        return makeJsonResponse(200, []);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    let nowMs = 1_000_000;
    await syncAllInstallers({ db: db as never, now: () => nowMs, token: 'pat', fetchImpl: fakeFetch });

    // Now simulate GitHub 401 credential failure
    mode = 'auth';
    nowMs += 20 * 60 * 1000;
    await syncAllInstallers({ db: db as never, now: () => nowMs, token: 'pat', fetchImpl: fakeFetch });

    const handler = createCatalogHandler({ db: db as never, now: () => nowMs, token: 'pat', fetchImpl: fakeFetch });

    // Sales sees unavailable without credentialInvalid or any GitHub string (AC-2.1)
    const salesRes = createMockRes();
    await handler(
      {
        staffUser: { uid: 's1', role: 'sales', downloadEnabled: true },
      } as unknown as AuthenticatedRequest,
      salesRes as unknown as Response,
    );
    const salesBody = salesRes.body as Record<string, unknown>;
    expect(salesBody.sourceStatus).toBe('unavailable');
    expect(salesBody.credentialInvalid).toBeUndefined();
    const serialized = JSON.stringify(salesBody).toLowerCase();
    expect(serialized).not.toContain('github');
    expect(serialized).not.toContain('hms_installer');
    expect(serialized).not.toContain('vyaptek-pms-installer');

    // Admin sees credentialInvalid AND last known HMS version preserved
    const adminRes = createMockRes();
    await handler(
      {
        staffUser: { uid: 'a1', role: 'admin', downloadEnabled: true },
      } as unknown as AuthenticatedRequest,
      adminRes as unknown as Response,
    );
    const adminBody = adminRes.body as {
      sourceStatus: string;
      credentialInvalid?: boolean;
      products: Array<{ product: string; version: string | null; sha256: string | null; available: boolean }>;
    };
    expect(adminBody.sourceStatus).toBe('auth_error');
    expect(adminBody.credentialInvalid).toBe(true);
    const hms = adminBody.products.find((p) => p.product === 'hms');
    const pms = adminBody.products.find((p) => p.product === 'pms');
    expect(hms).toMatchObject({ available: true, version: '2.4.0', sha256: null });
    expect(pms).toMatchObject({ available: false, version: null });
  });
});
