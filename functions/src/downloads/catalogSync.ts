import type { Response } from 'express';
import {
  INSTALLER_PRODUCTS,
  type CatalogProductDto,
  type CatalogResponseDto,
  type CatalogSourceStatus,
  type InstallerProduct,
} from '../../../shared/types';
import { adminDb } from '../lib/firebaseAdmin';
import type { AuthenticatedRequest } from '../middleware/auth';
import {
  GitHubSourceError,
  PRODUCT_REPOS,
  fetchLatestInstallerRelease,
  type FetchLike,
} from './githubClient';

export const CATALOG_COLLECTION = 'installerCatalogInternal';
export const CATALOG_TTL_MS = 15 * 60 * 1000;
const TICKET_COLLECTION = 'downloadTickets';
const TICKET_PRUNE_AGE_MS = 60 * 60 * 1000;

export interface InternalCatalogDoc {
  product: InstallerProduct;
  displayName: string;
  repo: string;
  available: boolean;
  version: string | null;
  tagName: string | null;
  releaseDateIst: string | null;
  publishedAtMs: number | null;
  fileName: string | null;
  fileSizeBytes: number | null;
  assetId: number | null;
  sha256: string | null;
  sourceStatus: CatalogSourceStatus;
  lastCheckedAtMs: number;
  lastSuccessAtMs: number | null;
}

export interface CatalogSyncDeps {
  db?: FirebaseFirestore.Firestore;
  now?: () => number;
  token?: string;
  apiBaseUrl?: string;
  fetchImpl?: FetchLike;
}

export async function syncProductCatalog(
  product: InstallerProduct,
  deps: CatalogSyncDeps = {},
): Promise<InternalCatalogDoc> {
  const db = deps.db ?? adminDb;
  const nowMs = (deps.now ?? (() => Date.now()))();
  const cfg = PRODUCT_REPOS[product];
  const ref = db.collection(CATALOG_COLLECTION).doc(product);
  const existingSnap = await ref.get();
  const existing = existingSnap.exists ? (existingSnap.data() as InternalCatalogDoc) : null;

  try {
    const resolved = await fetchLatestInstallerRelease(product, {
      token: deps.token,
      apiBaseUrl: deps.apiBaseUrl,
      fetchImpl: deps.fetchImpl,
    });
    const doc: InternalCatalogDoc = {
      product,
      displayName: cfg.displayName,
      repo: cfg.repo,
      ...resolved,
      sourceStatus: 'ok',
      lastCheckedAtMs: nowMs,
      lastSuccessAtMs: nowMs,
    };
    await ref.set(doc);
    return doc;
  } catch (err) {
    const sourceStatus: CatalogSourceStatus =
      err instanceof GitHubSourceError ? err.statusKind : 'unavailable';
    const preserved: InternalCatalogDoc = existing
      ? {
          ...existing,
          sourceStatus,
          lastCheckedAtMs: nowMs,
        }
      : {
          product,
          displayName: cfg.displayName,
          repo: cfg.repo,
          available: false,
          version: null,
          tagName: null,
          releaseDateIst: null,
          publishedAtMs: null,
          fileName: null,
          fileSizeBytes: null,
          assetId: null,
          sha256: null,
          sourceStatus,
          lastCheckedAtMs: nowMs,
          lastSuccessAtMs: null,
        };
    await ref.set(preserved);
    return preserved;
  }
}

export async function syncAllInstallers(deps: CatalogSyncDeps = {}): Promise<InternalCatalogDoc[]> {
  return Promise.all(INSTALLER_PRODUCTS.map((product) => syncProductCatalog(product, deps)));
}

export async function pruneExpiredTickets(deps: CatalogSyncDeps = {}): Promise<number> {
  const db = deps.db ?? adminDb;
  const nowMs = (deps.now ?? (() => Date.now()))();
  const cutoff = nowMs - TICKET_PRUNE_AGE_MS;
  const snap = await db
    .collection(TICKET_COLLECTION)
    .where('expiresAtMs', '<', cutoff)
    .limit(200)
    .get();
  if (snap.empty) return 0;
  const batch = db.batch();
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  return snap.size;
}

export function toPublicCatalogProduct(doc: InternalCatalogDoc): CatalogProductDto {
  return {
    product: doc.product,
    displayName: doc.displayName,
    available: doc.available,
    version: doc.version,
    releaseDateIst: doc.releaseDateIst,
    publishedAtMs: doc.publishedAtMs,
    fileName: doc.fileName,
    fileSizeBytes: doc.fileSizeBytes,
    sha256: doc.sha256,
  };
}

export function aggregateSourceStatus(docs: InternalCatalogDoc[]): CatalogSourceStatus {
  if (docs.some((d) => d.sourceStatus === 'auth_error')) return 'auth_error';
  if (docs.some((d) => d.sourceStatus === 'unavailable')) return 'unavailable';
  return 'ok';
}

export function createCatalogHandler(deps: CatalogSyncDeps = {}) {
  const db = deps.db ?? adminDb;
  const now = deps.now ?? (() => Date.now());

  return async (req: AuthenticatedRequest, res: Response) => {
    const user = req.staffUser;
    if (!user) {
      res.status(401).json({ error: 'Sign in required' });
      return;
    }

    const nowMs = now();
    const snaps = await Promise.all(
      INSTALLER_PRODUCTS.map((p) => db.collection(CATALOG_COLLECTION).doc(p).get()),
    );

    const forceRefresh = req.query?.refresh === '1';
    const missingOrStale =
      forceRefresh ||
      snaps.some((s) => {
        if (!s.exists) return true;
        const data = s.data() as InternalCatalogDoc;
        return nowMs - (data.lastCheckedAtMs ?? 0) > CATALOG_TTL_MS;
      });

    let docs: InternalCatalogDoc[];
    if (missingOrStale) {
      // Bound wait so Downloads page remains fast (< 2s NFR) even if GitHub is slow.
      const syncPromise = syncAllInstallers(deps);
      const timed = await Promise.race([
        syncPromise.then((resDocs) => ({ done: true as const, resDocs })),
        new Promise<{ done: false }>((resolve) => setTimeout(() => resolve({ done: false }), 1600)),
      ]);
      if (timed.done) {
        docs = timed.resDocs;
      } else {
        void syncPromise.catch(() => {});
        docs = snaps.map((s, idx) =>
          s.exists
            ? (s.data() as InternalCatalogDoc)
            : {
                product: INSTALLER_PRODUCTS[idx],
                displayName: PRODUCT_REPOS[INSTALLER_PRODUCTS[idx]].displayName,
                repo: PRODUCT_REPOS[INSTALLER_PRODUCTS[idx]].repo,
                available: false,
                version: null,
                tagName: null,
                releaseDateIst: null,
                publishedAtMs: null,
                fileName: null,
                fileSizeBytes: null,
                assetId: null,
                sha256: null,
                sourceStatus: 'unavailable',
                lastCheckedAtMs: 0,
                lastSuccessAtMs: null,
              },
        );
      }
    } else {
      docs = snaps.map((s) => s.data() as InternalCatalogDoc);
    }

    const rawStatus = aggregateSourceStatus(docs);
    const isAdmin = user.role === 'admin';
    const publicStatus: CatalogSourceStatus =
      rawStatus === 'auth_error' && !isAdmin ? 'unavailable' : rawStatus;

    const responseBody: CatalogResponseDto = {
      downloadEnabled: user.downloadEnabled !== false,
      sourceStatus: publicStatus,
      ...(isAdmin && rawStatus === 'auth_error' ? { credentialInvalid: true } : {}),
      products: docs.map(toPublicCatalogProduct),
    };

    res.json(responseBody);
  };
}
