import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import express, { type Request, type Response } from 'express';
import { Timestamp } from 'firebase-admin/firestore';
import type { StaffUser } from '../../../shared/types';
import { adminDb } from '../lib/firebaseAdmin';
import { SESSION_INACTIVITY_MS } from '../middleware/auth';
import { CATALOG_COLLECTION } from './catalogSync';
import { GitHubSourceError, openAssetDownloadStream, type FetchLike } from './githubClient';
import {
  DOWNLOAD_SESSION_COOKIE,
  parseCookieHeader,
  verifyDownloadSession,
} from './sessionCookie';
import { DOWNLOAD_TICKET_COLLECTION, type DownloadTicketDoc } from './ticket';

export const DOWNLOAD_LOGS_COLLECTION = 'downloadLogs';

export interface StreamDeps {
  db?: FirebaseFirestore.Firestore;
  now?: () => number;
  signingSecret?: string;
  githubToken?: string;
  apiBaseUrl?: string;
  fetchImpl?: FetchLike;
  portalBaseUrl?: string;
}

function resolvePortalBaseUrl(req: Request, explicit?: string): string {
  if (explicit) return explicit.replace(/\/$/, '');
  if (process.env.PORTAL_BASE_URL) return process.env.PORTAL_BASE_URL.replace(/\/$/, '');

  const referer = String(req.headers.referer ?? '');
  if (referer.startsWith('http://127.0.0.1:') || referer.startsWith('http://localhost:')) {
    try {
      const u = new URL(referer);
      return u.origin;
    } catch {
      // fall through
    }
  }

  const host = String(req.headers.host ?? '').split(':')[0].toLowerCase();
  if (host === '127.0.0.1' || host === 'localhost') {
    return `http://${host}:5050`;
  }
  return 'https://portal.vyaptek.com';
}

function wantsHtmlResponse(req: Request): boolean {
  const accept = String(req.headers.accept ?? '').toLowerCase();
  return accept.includes('text/html') || accept.includes('*/*');
}

function sanitizeFilename(name: string): string {
  return name.replace(/["\\\r\n]/g, '_');
}

function parseValidRangeHeader(raw: string | string[] | undefined): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (/^bytes=\d*-\d*$/i.test(trimmed) && trimmed !== 'bytes=-') {
    return trimmed;
  }
  return undefined;
}

function sendRefusal(
  req: Request,
  res: Response,
  opts: {
    status: number;
    code: string;
    message: string;
    redirectPath?: string;
    portalBaseUrl?: string;
  },
) {
  if (opts.redirectPath && wantsHtmlResponse(req)) {
    const base = resolvePortalBaseUrl(req, opts.portalBaseUrl);
    res.redirect(302, `${base}${opts.redirectPath}`);
    return;
  }
  if (wantsHtmlResponse(req)) {
    res
      .status(opts.status)
      .type('text/plain; charset=utf-8')
      .send(opts.message);
    return;
  }
  res.status(opts.status).json({ code: opts.code, error: opts.message });
}

export function createDownloadStreamHandler(deps: StreamDeps = {}) {
  const db = deps.db ?? adminDb;
  const now = deps.now ?? (() => Date.now());

  return async (req: Request, res: Response) => {
    const ticketId = String(req.query.ticket ?? '').trim();
    if (!ticketId) {
      sendRefusal(req, res, {
        status: 400,
        code: 'MISSING_TICKET',
        message: 'Missing download ticket',
        redirectPath: '/downloads',
        portalBaseUrl: deps.portalBaseUrl,
      });
      return;
    }

    const cookies = parseCookieHeader(req.headers.cookie);
    const session = verifyDownloadSession(cookies[DOWNLOAD_SESSION_COOKIE], deps.signingSecret);
    if (!session) {
      sendRefusal(req, res, {
        status: 401,
        code: 'UNAUTHENTICATED',
        message: 'Sign in required',
        redirectPath: '/login',
        portalBaseUrl: deps.portalBaseUrl,
      });
      return;
    }

    const userSnap = await db.collection('users').doc(session.uid).get();
    if (!userSnap.exists) {
      sendRefusal(req, res, {
        status: 401,
        code: 'UNAUTHENTICATED',
        message: 'Sign in required',
        redirectPath: '/login',
        portalBaseUrl: deps.portalBaseUrl,
      });
      return;
    }

    const user = userSnap.data() as StaffUser;
    const nowMs = now();
    if (
      !user.active ||
      user.mustChangePassword ||
      user.sessionVersion !== session.sv ||
      nowMs - user.lastActivityAtMs > SESSION_INACTIVITY_MS
    ) {
      sendRefusal(req, res, {
        status: 401,
        code: 'SESSION_EXPIRED',
        message: 'Session expired. Please sign in again.',
        redirectPath: '/login?reason=expired',
        portalBaseUrl: deps.portalBaseUrl,
      });
      return;
    }

    if (user.downloadEnabled === false) {
      sendRefusal(req, res, {
        status: 403,
        code: 'DOWNLOAD_DISABLED',
        message: 'Downloads are not enabled for your account. Contact your admin',
        portalBaseUrl: deps.portalBaseUrl,
      });
      return;
    }

    const ticketRef = db.collection(DOWNLOAD_TICKET_COLLECTION).doc(ticketId);
    const ticketSnap = await ticketRef.get();
    if (!ticketSnap.exists) {
      sendRefusal(req, res, {
        status: 404,
        code: 'INVALID_TICKET',
        message: 'Download link is invalid or expired. Please start again from Downloads.',
        redirectPath: '/downloads?status=expired',
        portalBaseUrl: deps.portalBaseUrl,
      });
      return;
    }

    const ticket = ticketSnap.data() as DownloadTicketDoc;
    if (ticket.uid !== session.uid || ticket.sessionVersion !== user.sessionVersion) {
      sendRefusal(req, res, {
        status: 401,
        code: 'UNAUTHENTICATED',
        message: 'Sign in required',
        redirectPath: '/login',
        portalBaseUrl: deps.portalBaseUrl,
      });
      return;
    }

    if (nowMs > ticket.expiresAtMs) {
      sendRefusal(req, res, {
        status: 410,
        code: 'TICKET_EXPIRED',
        message: 'Download link has expired. Please start the download again from Downloads.',
        redirectPath: '/downloads?status=expired',
        portalBaseUrl: deps.portalBaseUrl,
      });
      return;
    }

    const rangeHeader = parseValidRangeHeader(req.headers.range);

    let upstream;
    try {
      upstream = await openAssetDownloadStream({
        repo: ticket.repo,
        assetId: ticket.assetId,
        rangeHeader,
        token: deps.githubToken,
        apiBaseUrl: deps.apiBaseUrl,
        fetchImpl: deps.fetchImpl,
      });
    } catch (err) {
      const statusKind = err instanceof GitHubSourceError ? err.statusKind : 'unavailable';
      await db
        .collection(CATALOG_COLLECTION)
        .doc(ticket.product)
        .set({ sourceStatus: statusKind, lastCheckedAtMs: nowMs }, { merge: true })
        .catch(() => {});

      sendRefusal(req, res, {
        status: 503,
        code: 'SOURCE_UNAVAILABLE',
        message: 'Downloads are temporarily unavailable. Try again in a few minutes',
        redirectPath: '/downloads?status=unavailable',
        portalBaseUrl: deps.portalBaseUrl,
      });
      return;
    }

    // Record the download start exactly once per ticket (resume requests reuse the ticket).
    await db.runTransaction(async (tx) => {
      const freshSnap = await tx.get(ticketRef);
      const freshData = freshSnap.data() as DownloadTicketDoc | undefined;
      if (!freshSnap.exists || freshData?.logged) return;
      tx.update(ticketRef, { logged: true, firstByteAtMs: nowMs });
      const logRef = db.collection(DOWNLOAD_LOGS_COLLECTION).doc();
      tx.set(logRef, {
        uid: session.uid,
        username: user.username,
        userFullName: user.fullName,
        role: user.role,
        product: ticket.product,
        version: ticket.version,
        fileName: ticket.fileName,
        downloadedAtMs: nowMs,
        downloadedAt: Timestamp.fromMillis(nowMs),
      });
    });

    const outHeaders: Record<string, string> = {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${sanitizeFilename(ticket.fileName)}"`,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    const contentLength = upstream.headers.get('content-length');
    if (contentLength) {
      outHeaders['Content-Length'] = contentLength;
    }
    const contentRange = upstream.headers.get('content-range');
    if (upstream.status === 206 && contentRange) {
      outHeaders['Content-Range'] = contentRange;
    }

    res.writeHead(upstream.status, outHeaders);

    const nodeStream = Readable.fromWeb(upstream.body as unknown as NodeReadableStream<Uint8Array>);
    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
      nodeStream.destroy();
    });

    nodeStream.on('error', () => {
      if (!clientClosed) {
        // Destroy socket so the browser detects an incomplete transfer instead of a completed file.
        res.destroy();
      }
    });

    nodeStream.pipe(res);
  };
}

export function createDownloadStreamApp(deps: StreamDeps = {}) {
  const app = express();
  const handler = createDownloadStreamHandler(deps);
  app.get(['/', '/download', '/downloadStream', '/downloadStream/download'], handler);
  return app;
}
