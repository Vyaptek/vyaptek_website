import type { CatalogSourceStatus, InstallerProduct } from '../../../shared/types';
import { todayIst } from '../../../shared/ist';

export interface ProductRepoConfig {
  product: InstallerProduct;
  displayName: string;
  repo: string;
}

export const PRODUCT_REPOS: Record<InstallerProduct, ProductRepoConfig> = {
  hms: {
    product: 'hms',
    displayName: 'Vyaptek HMS',
    repo: 'Vyaptek/hms_installer',
  },
  pms: {
    product: 'pms',
    displayName: 'Vyaptek PMS',
    repo: 'Vyaptek/vyaptek-pms-installer',
  },
};

export interface GitHubAsset {
  id: number;
  name: string;
  size: number;
}

export interface GitHubRelease {
  id: number;
  tag_name: string;
  name?: string | null;
  draft: boolean;
  prerelease: boolean;
  published_at?: string | null;
  created_at?: string | null;
  assets?: GitHubAsset[];
}

export interface ResolvedInstallerRelease {
  available: boolean;
  version: string | null;
  tagName: string | null;
  releaseDateIst: string | null;
  publishedAtMs: number | null;
  fileName: string | null;
  fileSizeBytes: number | null;
  assetId: number | null;
  sha256: string | null;
}

export class GitHubSourceError extends Error {
  constructor(
    public readonly statusKind: Exclude<CatalogSourceStatus, 'ok'>,
    message: string,
  ) {
    super(message);
    this.name = 'GitHubSourceError';
  }
}

export type FetchLike = typeof fetch;

export interface GitHubClientOptions {
  token?: string;
  apiBaseUrl?: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}

const SHA256_RE = /\b([a-fA-F0-9]{64})\b/;

function getApiBaseUrl(explicit?: string): string {
  return (explicit ?? process.env.GITHUB_API_BASE_URL ?? 'https://api.github.com').replace(/\/$/, '');
}

function classifyHttpError(status: number, headers: Headers): Exclude<CatalogSourceStatus, 'ok'> {
  if (status === 401) return 'auth_error';
  if (status === 403) {
    if (headers.get('x-ratelimit-remaining') === '0') {
      return 'unavailable';
    }
    return 'auth_error';
  }
  if (status === 404) {
    // GitHub returns 404 for private repos when a PAT lacks repository access.
    return 'auth_error';
  }
  return 'unavailable';
}

function githubHeaders(token: string, accept: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: accept,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'vyaptek-portal-downloader',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function pickExeAsset(assets: GitHubAsset[]): GitHubAsset | null {
  const exes = assets.filter((a) => a.name.toLowerCase().endsWith('.exe'));
  if (exes.length === 0) return null;
  const setupExe = exes.find((a) => /setup|installer/i.test(a.name));
  return setupExe ?? exes[0];
}

function pickChecksumAsset(assets: GitHubAsset[], exeName: string): GitHubAsset | null {
  const exact = assets.find(
    (a) =>
      a.name.toLowerCase() === `${exeName.toLowerCase()}.sha256` ||
      a.name.toLowerCase() === `${exeName.toLowerCase()}.sha256.txt`,
  );
  if (exact) return exact;
  return (
    assets.find((a) => {
      const lower = a.name.toLowerCase();
      return (
        lower.endsWith('.sha256') ||
        lower.endsWith('.sha256.txt') ||
        lower === 'sha256sums' ||
        lower === 'sha256sums.txt'
      );
    }) ?? null
  );
}

export function parseSha256Text(text: string, exeFileName: string): string | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const matchingLine = lines.find((l) => l.toLowerCase().includes(exeFileName.toLowerCase()));
  if (matchingLine) {
    const match = SHA256_RE.exec(matchingLine);
    if (match) return match[1].toLowerCase();
  }
  for (const line of lines) {
    const match = SHA256_RE.exec(line);
    if (match) return match[1].toLowerCase();
  }
  return null;
}

function normalizeVersion(tagName: string, releaseName?: string | null): string {
  const raw = tagName.trim() || (releaseName ?? '').trim();
  return raw.replace(/^v(?=\d)/i, '');
}

async function fetchSmallAssetText(
  apiBaseUrl: string,
  repo: string,
  assetId: number,
  token: string,
  fetchImpl: FetchLike,
  timeoutMs: number,
): Promise<string | null> {
  try {
    const url = `${apiBaseUrl}/repos/${repo}/releases/assets/${assetId}`;
    const first = await fetchImpl(url, {
      headers: githubHeaders(token, 'application/octet-stream'),
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (first.status >= 300 && first.status < 400) {
      const location = first.headers.get('location');
      if (!location) return null;
      const redirected = await fetchImpl(location, {
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!redirected.ok) return null;
      return await redirected.text();
    }

    if (!first.ok) return null;
    return await first.text();
  } catch {
    return null;
  }
}

/**
 * Fetches the newest non-draft, non-prerelease GitHub release with a `.exe` asset.
 */
export async function fetchLatestInstallerRelease(
  product: InstallerProduct,
  opts: GitHubClientOptions = {},
): Promise<ResolvedInstallerRelease> {
  const cfg = PRODUCT_REPOS[product];
  const token = (opts.token ?? process.env.GITHUB_INSTALLER_TOKEN ?? '').trim();
  if (!token) {
    throw new GitHubSourceError('auth_error', 'Installer source credential is not configured');
  }

  const apiBaseUrl = getApiBaseUrl(opts.apiBaseUrl);
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 8000;

  let res: Response;
  try {
    res = await fetchImpl(`${apiBaseUrl}/repos/${cfg.repo}/releases?per_page=20`, {
      headers: githubHeaders(token, 'application/vnd.github+json'),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new GitHubSourceError(
      'unavailable',
      err instanceof Error ? err.message : 'Unable to reach release source',
    );
  }

  if (!res.ok) {
    throw new GitHubSourceError(
      classifyHttpError(res.status, res.headers),
      `Release source returned HTTP ${res.status}`,
    );
  }

  const releases = (await res.json()) as GitHubRelease[];
  const eligible = [...releases]
    .filter((r) => !r.draft && !r.prerelease)
    .sort((a, b) => {
      const ta = Date.parse(a.published_at ?? a.created_at ?? '') || 0;
      const tb = Date.parse(b.published_at ?? b.created_at ?? '') || 0;
      return tb - ta;
    });

  for (const rel of eligible) {
    const assets = rel.assets ?? [];
    const exe = pickExeAsset(assets);
    if (!exe) continue;

    const publishedRaw = rel.published_at ?? rel.created_at ?? '';
    const parsedMs = Date.parse(publishedRaw);
    const publishedAtMs = Number.isFinite(parsedMs) ? parsedMs : Date.now();
    const releaseDateIst = todayIst(new Date(publishedAtMs));
    const version = normalizeVersion(rel.tag_name, rel.name);

    let sha256: string | null = null;
    const checksumAsset = pickChecksumAsset(assets, exe.name);
    if (checksumAsset) {
      const text = await fetchSmallAssetText(
        apiBaseUrl,
        cfg.repo,
        checksumAsset.id,
        token,
        fetchImpl,
        timeoutMs,
      );
      if (text) {
        sha256 = parseSha256Text(text, exe.name);
      }
    }

    return {
      available: true,
      version,
      tagName: rel.tag_name,
      releaseDateIst,
      publishedAtMs,
      fileName: exe.name,
      fileSizeBytes: exe.size,
      assetId: exe.id,
      sha256,
    };
  }

  return {
    available: false,
    version: null,
    tagName: null,
    releaseDateIst: null,
    publishedAtMs: null,
    fileName: null,
    fileSizeBytes: null,
    assetId: null,
    sha256: null,
  };
}

export interface UpstreamAssetStream {
  status: 200 | 206;
  headers: Headers;
  body: ReadableStream<Uint8Array>;
}

/**
 * Opens a streaming response to a private GitHub release asset without ever
 * forwarding the GitHub PAT to the signed CDN redirect target.
 */
export async function openAssetDownloadStream(params: {
  repo: string;
  assetId: number;
  rangeHeader?: string;
  token?: string;
  apiBaseUrl?: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}): Promise<UpstreamAssetStream> {
  const token = (params.token ?? process.env.GITHUB_INSTALLER_TOKEN ?? '').trim();
  if (!token) {
    throw new GitHubSourceError('auth_error', 'Installer source credential is not configured');
  }

  const apiBaseUrl = getApiBaseUrl(params.apiBaseUrl);
  const fetchImpl = params.fetchImpl ?? fetch;
  const timeoutMs = params.timeoutMs ?? 15000;

  const firstHeaders = githubHeaders(token, 'application/octet-stream');
  if (params.rangeHeader) {
    firstHeaders.Range = params.rangeHeader;
  }

  let upstream: Response;
  try {
    const first = await fetchImpl(
      `${apiBaseUrl}/repos/${params.repo}/releases/assets/${params.assetId}`,
      {
        headers: firstHeaders,
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
      },
    );

    if (first.status >= 300 && first.status < 400) {
      const location = first.headers.get('location');
      if (!location) {
        throw new GitHubSourceError('unavailable', 'Release redirect location missing');
      }
      // Never forward GitHub Authorization header to signed storage URLs.
      const cdnHeaders: Record<string, string> = {};
      if (params.rangeHeader) {
        cdnHeaders.Range = params.rangeHeader;
      }
      upstream = await fetchImpl(location, {
        headers: cdnHeaders,
        redirect: 'follow',
      });
    } else {
      upstream = first;
    }
  } catch (err) {
    if (err instanceof GitHubSourceError) throw err;
    throw new GitHubSourceError(
      'unavailable',
      err instanceof Error ? err.message : 'Unable to fetch installer asset',
    );
  }

  if (upstream.status !== 200 && upstream.status !== 206) {
    throw new GitHubSourceError(
      classifyHttpError(upstream.status, upstream.headers),
      `Asset download returned HTTP ${upstream.status}`,
    );
  }

  if (!upstream.body) {
    throw new GitHubSourceError('unavailable', 'Asset response body was empty');
  }

  return {
    status: upstream.status,
    headers: upstream.headers,
    body: upstream.body,
  };
}
