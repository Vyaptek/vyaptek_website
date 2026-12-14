import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Copy, Download } from 'lucide-react';
import type {
  CatalogProductDto,
  CatalogResponseDto,
  DownloadTicketResponse,
  InstallerProduct,
} from '@shared/types';
import { formatIstDate } from '@shared/ist';
import { useAuth } from '../auth/AuthContext';
import { apiFetch } from '../lib/api';
import { useCachedLoad } from '../lib/queryCache';

export function getDownloadBaseUrl(): string {
  if (import.meta.env.VITE_DOWNLOAD_BASE_URL) {
    return String(import.meta.env.VITE_DOWNLOAD_BASE_URL).replace(/\/$/, '');
  }
  if (typeof window !== 'undefined') {
    const { hostname, port } = window.location;
    if (hostname === '127.0.0.1' || hostname === 'localhost') {
      if (port === '5174') return '/dl';
      const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID || 'demo-vyaptek-portal';
      return `http://${hostname}:5001/${projectId}/asia-southeast1/downloadStream`;
    }
  }
  return 'https://dl.portal.vyaptek.com';
}

export function formatFileSize(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function triggerBrowserDownload(url: string, fileName: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

interface DownloadsPageProps {
  onDownloadTrigger?: (url: string, fileName: string) => void;
}

export default function DownloadsPage({ onDownloadTrigger = triggerBrowserDownload }: DownloadsPageProps) {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [catalog, setCatalog] = useState<CatalogResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyProduct, setBusyProduct] = useState<InstallerProduct | null>(null);
  const [copiedProduct, setCopiedProduct] = useState<InstallerProduct | null>(null);

  const queryStatus = searchParams.get('status');

  const cachedLoad = useCachedLoad();
  const loadCatalog = useCallback(async (forceRefresh = false) => {
    setError(null);
    try {
      const fetchCatalog = (path: string) =>
        apiFetch<CatalogResponseDto>(path, {
          offlineMessage: 'No connection. Could not load downloads.',
        });
      if (forceRefresh) {
        // Explicit refresh always waits for the server.
        setLoading(true);
        setCatalog(await fetchCatalog('/api/downloads/catalog?refresh=1'));
      } else {
        await cachedLoad(
          'downloads:catalog',
          () => fetchCatalog('/api/downloads/catalog'),
          setCatalog,
          setLoading,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load downloads');
    } finally {
      setLoading(false);
    }
  }, [cachedLoad]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const handleDownload = async (product: CatalogProductDto) => {
    setBusyProduct(product.product);
    setError(null);
    try {
      const ticket = await apiFetch<DownloadTicketResponse>('/api/downloads/ticket', {
        method: 'POST',
        body: { product: product.product },
        offlineMessage: 'No connection. Cannot start download.',
      });
      const url = `${getDownloadBaseUrl()}${ticket.downloadPath}`;
      onDownloadTrigger(url, ticket.fileName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start download');
    } finally {
      setBusyProduct(null);
    }
  };

  const handleCopyChecksum = async (product: InstallerProduct, sha256: string) => {
    try {
      await navigator.clipboard.writeText(sha256);
      setCopiedProduct(product);
      setTimeout(() => setCopiedProduct((prev) => (prev === product ? null : prev)), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts; value remains selectable on screen.
    }
  };

  const downloadEnabled = catalog ? catalog.downloadEnabled : user?.downloadEnabled !== false;
  const sourceUnavailable = catalog ? catalog.sourceStatus !== 'ok' : false;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Installer Downloads</h1>
          <p className="muted">Latest production Windows installers for Vyaptek HMS and PMS.</p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={() => void loadCatalog(true)} disabled={loading}>
          Refresh
        </button>
      </div>

      {queryStatus === 'expired' && (
        <div className="alert alert-warning" role="status">
          Your download link expired. Please start the download again from this page.
        </div>
      )}

      {queryStatus === 'unavailable' && (
        <div className="alert alert-warning" role="status">
          Downloads are temporarily unavailable. Try again in a few minutes
        </div>
      )}

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {!loading && !downloadEnabled ? (
        <div className="alert alert-error" role="alert">
          Downloads are not enabled for your account. Contact your admin
        </div>
      ) : null}

      {!loading && downloadEnabled && catalog?.credentialInvalid && (
        <div className="alert alert-error" role="alert">
          Installer source credential is invalid
        </div>
      )}

      {!loading && downloadEnabled && sourceUnavailable && (
        <div className="alert alert-warning" role="status">
          Downloads are temporarily unavailable. Try again in a few minutes
        </div>
      )}

      {loading ? (
        <p className="muted">Loading latest installers...</p>
      ) : downloadEnabled && catalog ? (
        <div className="grid-2">
          {catalog.products.map((item) => (
            <article key={item.product} className="card stack-sm" data-testid={`installer-card-${item.product}`}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <h2>{item.displayName}</h2>
                {item.available && item.version ? (
                  <span className="badge badge-accent">v{item.version}</span>
                ) : (
                  <span className="badge">Unavailable</span>
                )}
              </div>

              {!item.available ? (
                <p className="muted">No installer published yet</p>
              ) : (
                <>
                  <dl className="stack-sm" style={{ margin: 0 }}>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <dt className="muted">File</dt>
                      <dd style={{ margin: 0, fontWeight: 600 }}>{item.fileName}</dd>
                    </div>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <dt className="muted">Release date</dt>
                      <dd style={{ margin: 0 }}>
                        {item.releaseDateIst ? formatIstDate(item.releaseDateIst) : '—'}
                      </dd>
                    </div>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <dt className="muted">File size</dt>
                      <dd style={{ margin: 0 }}>{formatFileSize(item.fileSizeBytes)}</dd>
                    </div>
                  </dl>

                  {item.sha256 && (
                    <div className="stack-sm">
                      <div className="row" style={{ justifyContent: 'space-between' }}>
                        <span className="muted">SHA-256 checksum</span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => void handleCopyChecksum(item.product, item.sha256!)}
                        >
                          {copiedProduct === item.product ? (
                            <>
                              <Check size={14} aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy size={14} aria-hidden="true" />
                              <span>Copy checksum</span>
                            </>
                          )}
                        </button>
                      </div>
                      <code className="mono-wrap" data-testid={`checksum-${item.product}`}>
                        {item.sha256}
                      </code>
                    </div>
                  )}

                  <div className="row" style={{ marginTop: 4 }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={sourceUnavailable || busyProduct === item.product}
                      onClick={() => void handleDownload(item)}
                    >
                      <Download size={16} aria-hidden="true" />
                      <span>
                        {busyProduct === item.product
                          ? 'Preparing download...'
                          : `Download ${item.displayName}`}
                      </span>
                    </button>
                  </div>
                </>
              )}
            </article>
          ))}
        </div>
      ) : null}
    </div>
  );
}
