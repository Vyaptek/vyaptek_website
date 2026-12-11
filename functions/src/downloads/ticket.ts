import { randomBytes } from 'node:crypto';
import type { Response } from 'express';
import { INSTALLER_PRODUCTS, type DownloadTicketResponse, type InstallerProduct } from '../../../shared/types';
import { adminDb } from '../lib/firebaseAdmin';
import type { AuthenticatedRequest } from '../middleware/auth';
import { CATALOG_COLLECTION, type InternalCatalogDoc } from './catalogSync';
import { setDownloadSessionCookie } from './sessionCookie';

export const DOWNLOAD_TICKET_COLLECTION = 'downloadTickets';
export const DOWNLOAD_TICKET_TTL_MS = 10 * 60 * 1000;

export interface DownloadTicketDoc {
  uid: string;
  username: string;
  userFullName: string;
  role: 'admin' | 'sales' | 'support';
  sessionVersion: number;
  product: InstallerProduct;
  repo: string;
  assetId: number;
  version: string;
  fileName: string;
  fileSizeBytes: number | null;
  issuedAtMs: number;
  expiresAtMs: number;
  logged: boolean;
}

export interface TicketHandlerDeps {
  db?: FirebaseFirestore.Firestore;
  now?: () => number;
  signingSecret?: string;
}

export function createTicketHandler(deps: TicketHandlerDeps = {}) {
  const db = deps.db ?? adminDb;
  const now = deps.now ?? (() => Date.now());

  return async (req: AuthenticatedRequest, res: Response) => {
    const user = req.staffUser;
    if (!user) {
      res.status(401).json({ code: 'UNAUTHENTICATED', error: 'Sign in required' });
      return;
    }

    if (user.downloadEnabled === false) {
      res.status(403).json({
        code: 'DOWNLOAD_DISABLED',
        error: 'Downloads are not enabled for your account. Contact your admin',
      });
      return;
    }

    const product = String(req.body?.product ?? '') as InstallerProduct;
    if (!INSTALLER_PRODUCTS.includes(product)) {
      res.status(400).json({ code: 'INVALID_PRODUCT', error: 'Invalid product' });
      return;
    }

    const catalogSnap = await db.collection(CATALOG_COLLECTION).doc(product).get();
    if (!catalogSnap.exists) {
      res.status(404).json({ code: 'NO_INSTALLER', error: 'No installer published yet' });
      return;
    }

    const catalog = catalogSnap.data() as InternalCatalogDoc;
    if (catalog.sourceStatus !== 'ok') {
      res.status(503).json({
        code: 'SOURCE_UNAVAILABLE',
        error: 'Downloads are temporarily unavailable. Try again in a few minutes',
      });
      return;
    }

    if (!catalog.available || !catalog.assetId || !catalog.fileName || !catalog.version) {
      res.status(404).json({ code: 'NO_INSTALLER', error: 'No installer published yet' });
      return;
    }

    const nowMs = now();
    const ticketId = randomBytes(32).toString('hex');
    const expiresAtMs = nowMs + DOWNLOAD_TICKET_TTL_MS;

    const ticketDoc: DownloadTicketDoc = {
      uid: user.uid,
      username: user.username,
      userFullName: user.fullName,
      role: user.role,
      sessionVersion: user.sessionVersion,
      product,
      repo: catalog.repo,
      assetId: catalog.assetId,
      version: catalog.version,
      fileName: catalog.fileName,
      fileSizeBytes: catalog.fileSizeBytes ?? null,
      issuedAtMs: nowMs,
      expiresAtMs,
      logged: false,
    };

    await db.collection(DOWNLOAD_TICKET_COLLECTION).doc(ticketId).set(ticketDoc);

    setDownloadSessionCookie(
      req,
      res,
      {
        uid: user.uid,
        sv: user.sessionVersion,
        iat: nowMs,
      },
      deps.signingSecret,
    );

    const payload: DownloadTicketResponse = {
      ticketId,
      downloadPath: `/download?ticket=${ticketId}`,
      fileName: catalog.fileName,
      version: catalog.version,
      expiresAtMs,
    };

    res.status(201).json(payload);
  };
}
