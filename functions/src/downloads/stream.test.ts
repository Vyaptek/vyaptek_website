import { createHash } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import type { Request, Response } from 'express';
import { createMockRes, FakeFirestore } from '../test/fakeFirestore';
import type { AuthenticatedRequest } from '../middleware/auth';
import { createDownloadStreamHandler } from './stream';
import { createTicketHandler, DOWNLOAD_TICKET_TTL_MS } from './ticket';

class MockStreamRes extends PassThrough {
  statusCode = 200;
  headers: Record<string, string> = {};
  redirectUrl: string | null = null;
  jsonBody: unknown = undefined;
  textBody = '';
  private chunks: Buffer[] = [];
  readonly done: Promise<void>;

  constructor() {
    super();
    this.done = new Promise((resolve) => {
      this.on('data', (c: Buffer) => this.chunks.push(Buffer.from(c)));
      this.on('finish', resolve);
      this.on('close', resolve);
    });
  }

  get bodyBuffer(): Buffer {
    return Buffer.concat(this.chunks);
  }

  writeHead(status: number, headers: Record<string, string> = {}) {
    this.statusCode = status;
    for (const [k, v] of Object.entries(headers)) {
      this.headers[k.toLowerCase()] = v;
    }
    return this;
  }

  status(code: number) {
    this.statusCode = code;
    return this;
  }

  type(ct: string) {
    this.headers['content-type'] = ct;
    return this;
  }

  redirect(code: number, url: string) {
    this.statusCode = code;
    this.redirectUrl = url;
    this.headers.location = url;
    this.end();
    return this;
  }

  json(payload: unknown) {
    this.jsonBody = payload;
    this.end();
    return this;
  }

  send(body: string) {
    this.textBody = body;
    this.end();
    return this;
  }
}

describe('Protected download ticket & streaming proxy (AC-1.2, AC-1.4, AC-2.1–AC-2.5, AC-4.1)', () => {
  const sampleBytes = Buffer.alloc(64 * 1024);
  for (let i = 0; i < sampleBytes.length; i++) {
    sampleBytes[i] = (i * 31 + 7) & 0xff;
  }
  const sampleSha = createHash('sha256').update(sampleBytes).digest('hex');

  let githubMode: 'ok' | 'down' | 'auth_fail' = 'ok';
  let sawPatOnCdn = false;

  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const hdrs = new Headers(init?.headers);

    if (url.includes('/repos/Vyaptek/vyaptek-pms-installer/releases/assets/901')) {
      if (githubMode === 'auth_fail') {
        return new Response('Bad credentials', { status: 401 });
      }
      if (githubMode === 'down') {
        return new Response('Service Unavailable', { status: 503 });
      }
      if (hdrs.get('authorization') !== 'Bearer pat-test-secret') {
        return new Response('Missing token', { status: 401 });
      }
      return new Response(null, {
        status: 302,
        headers: { location: 'https://objects.githubusercontent.com/signed/pms.exe?sig=abc' },
      });
    }

    if (url.startsWith('https://objects.githubusercontent.com/')) {
      if (hdrs.get('authorization')) {
        sawPatOnCdn = true;
        return new Response('Authorization must not be forwarded', { status: 400 });
      }
      const range = hdrs.get('range');
      if (range && /^bytes=(\d+)-(\d*)$/.test(range)) {
        const m = /^bytes=(\d+)-(\d*)$/.exec(range)!;
        const start = Number(m[1]);
        const end = m[2] ? Math.min(Number(m[2]), sampleBytes.length - 1) : sampleBytes.length - 1;
        const chunk = sampleBytes.subarray(start, end + 1);
        return new Response(chunk, {
          status: 206,
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Length': String(chunk.length),
            'Content-Range': `bytes ${start}-${end}/${sampleBytes.length}`,
            'x-amz-request-id': 'secret-cdn-hdr',
          },
        });
      }
      return new Response(sampleBytes, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(sampleBytes.length),
          'x-github-request-id': 'gh-hdr',
        },
      });
    }

    return new Response('Not Found', { status: 404 });
  };

  function setupTestEnv(nowMs = 1_700_000_000_000) {
    const db = new FakeFirestore();
    let currentMs = nowMs;

    db.store.set('installerCatalogInternal/pms', {
      product: 'pms',
      displayName: 'Vyaptek PMS',
      repo: 'Vyaptek/vyaptek-pms-installer',
      available: true,
      version: '0.1.0',
      tagName: 'v0.1.0',
      releaseDateIst: '2026-12-07',
      publishedAtMs: currentMs,
      fileName: 'VyaptekPMS-Setup-0.1.0.exe',
      fileSizeBytes: sampleBytes.length,
      assetId: 901,
      sha256: sampleSha,
      sourceStatus: 'ok',
      lastCheckedAtMs: currentMs,
      lastSuccessAtMs: currentMs,
    });
    db.store.set('users/u1', {
      uid: 'u1',
      username: 'priya',
      usernameLower: 'priya',
      fullName: 'Priya Sales',
      mobile: '9876543210',
      role: 'sales',
      active: true,
      mustChangePassword: false,
      downloadEnabled: true,
      sessionVersion: 1,
      lastActivityAtMs: currentMs,
      createdAtMs: currentMs,
      updatedAtMs: currentMs,
    });

    const streamHandler = createDownloadStreamHandler({
      db: db as never,
      now: () => currentMs,
      signingSecret: 'test-signing-key',
      githubToken: 'pat-test-secret',
      fetchImpl: mockFetch,
      portalBaseUrl: 'https://portal.vyaptek.com',
    });

    const issueTicket = async () => {
      const ticketHandler = createTicketHandler({
        db: db as never,
        now: () => currentMs,
        signingSecret: 'test-signing-key',
      });
      const req = {
        protocol: 'https',
        headers: { host: 'portal.vyaptek.com' },
        body: { product: 'pms' },
        staffUser: db.store.get('users/u1'),
      } as unknown as AuthenticatedRequest;
      const res = createMockRes();
      await ticketHandler(req, res as unknown as Response);
      const cookieHeader = String(res.getHeader('set-cookie') ?? '').split(';')[0];
      const ticketBody = res.body as { ticketId: string; downloadPath: string };
      return { status: res.statusCode, ticketBody, cookieHeader };
    };

    const callStream = async (opts: {
      ticketId: string;
      cookie?: string;
      range?: string;
      accept?: string;
    }) => {
      const req = new PassThrough() as unknown as Request;
      req.query = { ticket: opts.ticketId };
      req.headers = {
        host: 'dl.portal.vyaptek.com',
        accept: opts.accept ?? 'text/html',
        ...(opts.cookie ? { cookie: opts.cookie } : {}),
        ...(opts.range ? { range: opts.range } : {}),
      };
      const res = new MockStreamRes();
      await streamHandler(req, res as unknown as Response);
      await res.done;
      return res;
    };

    return {
      db,
      advanceMs: (delta: number) => {
        currentMs += delta;
      },
      issueTicket,
      callStream,
    };
  }

  it('streams byte-for-byte identical installer, supports Range resume, strips GitHub headers, and logs once', async () => {
    githubMode = 'ok';
    sawPatOnCdn = false;
    const env = setupTestEnv();
    const { status, ticketBody, cookieHeader } = await env.issueTicket();
    expect(status).toBe(201);
    expect(cookieHeader).toContain('vyaptek_dl_session=');

    const fullRes = await env.callStream({
      ticketId: ticketBody.ticketId,
      cookie: cookieHeader,
    });
    expect(fullRes.statusCode).toBe(200);
    expect(fullRes.headers['content-disposition']).toBe(
      'attachment; filename="VyaptekPMS-Setup-0.1.0.exe"',
    );
    expect(fullRes.headers['accept-ranges']).toBe('bytes');
    expect(fullRes.headers['x-github-request-id']).toBeUndefined();
    expect(fullRes.headers['x-amz-request-id']).toBeUndefined();
    expect(createHash('sha256').update(fullRes.bodyBuffer).digest('hex')).toBe(sampleSha);
    expect(sawPatOnCdn).toBe(false);

    // Resume via Range header (AC-1.4)
    const resumeRes = await env.callStream({
      ticketId: ticketBody.ticketId,
      cookie: cookieHeader,
      range: 'bytes=16384-',
    });
    expect(resumeRes.statusCode).toBe(206);
    expect(resumeRes.headers['content-range']).toBe(
      `bytes 16384-${sampleBytes.length - 1}/${sampleBytes.length}`,
    );
    expect(resumeRes.bodyBuffer.equals(sampleBytes.subarray(16384))).toBe(true);

    // Logged exactly once for this download ticket (AC-4.1)
    const logs = [...env.db.store.entries()].filter(([k]) => k.startsWith('downloadLogs/'));
    expect(logs).toHaveLength(1);
    expect(logs[0][1]).toMatchObject({
      uid: 'u1',
      role: 'sales',
      product: 'pms',
      version: '0.1.0',
      fileName: 'VyaptekPMS-Setup-0.1.0.exe',
    });
  });

  it('refuses unauthenticated copied links, deactivated users, disabled downloadEnabled, and >10m expired tickets with 0 bytes', async () => {
    githubMode = 'ok';
    const env = setupTestEnv();
    const { ticketBody, cookieHeader } = await env.issueTicket();

    // 1. Unauthenticated copied URL -> redirect /login, 0 bytes (AC-2.2)
    const unauth = await env.callStream({ ticketId: ticketBody.ticketId });
    expect(unauth.statusCode).toBe(302);
    expect(unauth.redirectUrl).toBe('https://portal.vyaptek.com/login');
    expect(unauth.bodyBuffer.length).toBe(0);

    // 2. downloadEnabled off -> 403 exact message, 0 bytes (AC-2.5)
    env.db.store.set('users/u1', { ...env.db.store.get('users/u1')!, downloadEnabled: false });
    const disabled = await env.callStream({
      ticketId: ticketBody.ticketId,
      cookie: cookieHeader,
    });
    expect(disabled.statusCode).toBe(403);
    expect(disabled.textBody).toContain(
      'Downloads are not enabled for your account. Contact your admin',
    );
    expect(disabled.bodyBuffer.length).toBe(0);

    // 3. Deactivated user -> redirect /login, 0 bytes (AC-2.3)
    env.db.store.set('users/u1', {
      ...env.db.store.get('users/u1')!,
      downloadEnabled: true,
      active: false,
    });
    const deactivated = await env.callStream({
      ticketId: ticketBody.ticketId,
      cookie: cookieHeader,
    });
    expect(deactivated.statusCode).toBe(302);
    expect(deactivated.redirectUrl).toContain('/login');
    expect(deactivated.bodyBuffer.length).toBe(0);

    // 4. Ticket expired (>10m) -> 410 JSON / redirect, 0 bytes (AC-2.4)
    env.db.store.set('users/u1', { ...env.db.store.get('users/u1')!, active: true });
    env.advanceMs(DOWNLOAD_TICKET_TTL_MS + 1000);
    const expired = await env.callStream({
      ticketId: ticketBody.ticketId,
      cookie: cookieHeader,
      accept: 'application/json',
    });
    expect(expired.statusCode).toBe(410);
    expect(expired.bodyBuffer.length).toBe(0);
  });

  it('refuses with 503 and 0 bytes if GitHub fails before streaming begins', async () => {
    const env = setupTestEnv();
    const { ticketBody, cookieHeader } = await env.issueTicket();
    githubMode = 'down';

    const failRes = await env.callStream({
      ticketId: ticketBody.ticketId,
      cookie: cookieHeader,
      accept: 'application/json',
    });
    expect(failRes.statusCode).toBe(503);
    expect(failRes.bodyBuffer.length).toBe(0);
    const logs = [...env.db.store.entries()].filter(([k]) => k.startsWith('downloadLogs/'));
    expect(logs).toHaveLength(0);
  });
});
