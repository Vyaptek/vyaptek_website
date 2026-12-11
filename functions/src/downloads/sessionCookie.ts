import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';

export const DOWNLOAD_SESSION_COOKIE = 'vyaptek_dl_session';

export interface DownloadSessionPayload {
  uid: string;
  sv: number;
  iat: number;
}

function getSigningKey(explicitSecret?: string): string {
  if (explicitSecret) return explicitSecret;
  if (process.env.DOWNLOAD_SIGNING_SECRET) return process.env.DOWNLOAD_SIGNING_SECRET;
  if (process.env.GITHUB_INSTALLER_TOKEN) {
    return createHmac('sha256', process.env.GITHUB_INSTALLER_TOKEN)
      .update('vyaptek-dl-session-v1')
      .digest('hex');
  }
  return 'vyaptek-emulator-download-signing-secret';
}

function signPayload(encodedPayload: string, key: string): string {
  return createHmac('sha256', key).update(encodedPayload).digest('base64url');
}

export function signDownloadSession(
  payload: DownloadSessionPayload,
  explicitSecret?: string,
): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(encoded, getSigningKey(explicitSecret));
  return `${encoded}.${sig}`;
}

export function verifyDownloadSession(
  token: string | undefined,
  explicitSecret?: string,
): DownloadSessionPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = signPayload(encoded, getSigningKey(explicitSecret));
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<DownloadSessionPayload>;
    if (
      typeof parsed.uid !== 'string' ||
      !parsed.uid ||
      typeof parsed.sv !== 'number' ||
      typeof parsed.iat !== 'number'
    ) {
      return null;
    }
    return { uid: parsed.uid, sv: parsed.sv, iat: parsed.iat };
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

function cookieContext(req: Request): { isHttps: boolean; domainAttr: string } {
  const headers = req.headers ?? {};
  const xfProto = String(headers['x-forwarded-proto'] ?? '').toLowerCase();
  const isHttps = req.protocol === 'https' || xfProto === 'https';
  const rawHost = String(headers['x-forwarded-host'] ?? headers.host ?? '')
    .split(':')[0]
    .trim()
    .toLowerCase();
  const domainAttr =
    rawHost === 'vyaptek.com' || rawHost.endsWith('.vyaptek.com')
      ? '; Domain=.vyaptek.com'
      : '';
  return { isHttps, domainAttr };
}

export function setDownloadSessionCookie(
  req: Request,
  res: Response,
  payload: DownloadSessionPayload,
  explicitSecret?: string,
): void {
  if (typeof res.setHeader !== 'function') return;
  const token = signDownloadSession(payload, explicitSecret);
  const { isHttps, domainAttr } = cookieContext(req);
  const maxAge = 12 * 60 * 60; // aligns with 12h session window
  const cookie = `${DOWNLOAD_SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/${domainAttr}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${isHttps ? '; Secure' : ''}`;
  res.setHeader('Set-Cookie', cookie);
}

export function clearDownloadSessionCookie(req: Request, res: Response): void {
  if (typeof res.setHeader !== 'function') return;
  const { isHttps, domainAttr } = cookieContext(req);
  const cookie = `${DOWNLOAD_SESSION_COOKIE}=; Path=/${domainAttr}; Max-Age=0; HttpOnly; SameSite=Lax${isHttps ? '; Secure' : ''}`;
  res.setHeader('Set-Cookie', cookie);
}
