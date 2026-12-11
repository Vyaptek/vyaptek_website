import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import DownloadsPage from './DownloadsPage';

const mockUser = {
  uid: 'u1',
  role: 'sales' as 'admin' | 'sales' | 'support',
  fullName: 'Priya Sales',
  downloadEnabled: true,
};

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}));

const mockApiFetch = vi.fn();
vi.mock('../lib/api', () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

describe('DownloadsPage (AC-1.1–AC-1.5, AC-2.5, Error Scenarios)', () => {
  beforeEach(() => {
    mockApiFetch.mockReset();
    mockUser.role = 'sales';
    mockUser.downloadEnabled = true;
  });

  it('renders HMS without checksum and PMS with checksum, and triggers ticket download', async () => {
    const user = userEvent.setup();
    const onDownload = vi.fn();
    const pmsHash = 'd'.repeat(64);

    mockApiFetch.mockImplementation(async (path: string) => {
      if (path === '/api/downloads/catalog') {
        return {
          downloadEnabled: true,
          sourceStatus: 'ok',
          products: [
            {
              product: 'hms',
              displayName: 'Vyaptek HMS',
              available: true,
              version: '2.4.0',
              releaseDateIst: '2026-12-05',
              publishedAtMs: 1_764_936_000_000,
              fileName: 'VyaptekHMS-Setup-2.4.0.exe',
              fileSizeBytes: 220 * 1024 * 1024,
              sha256: null,
            },
            {
              product: 'pms',
              displayName: 'Vyaptek PMS',
              available: true,
              version: '0.1.0',
              releaseDateIst: '2026-12-07',
              publishedAtMs: 1_765_108_800_000,
              fileName: 'VyaptekPMS-Setup-0.1.0.exe',
              fileSizeBytes: 300 * 1024 * 1024,
              sha256: pmsHash,
            },
          ],
        };
      }
      if (path === '/api/downloads/ticket') {
        return {
          ticketId: 't123',
          downloadPath: '/download?ticket=t123',
          fileName: 'VyaptekPMS-Setup-0.1.0.exe',
          version: '0.1.0',
          expiresAtMs: Date.now() + 600_000,
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <DownloadsPage onDownloadTrigger={onDownload} />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Vyaptek HMS')).toBeInTheDocument());
    expect(screen.getByText('Vyaptek PMS')).toBeInTheDocument();
    expect(screen.getByText('VyaptekHMS-Setup-2.4.0.exe')).toBeInTheDocument();
    expect(screen.getByText('VyaptekPMS-Setup-0.1.0.exe')).toBeInTheDocument();
    expect(screen.queryByTestId('checksum-hms')).not.toBeInTheDocument();
    expect(screen.getByTestId('checksum-pms')).toHaveTextContent(pmsHash);

    await user.click(screen.getByRole('button', { name: /Download Vyaptek PMS/i }));
    await waitFor(() => expect(onDownload).toHaveBeenCalledTimes(1));
    expect(onDownload.mock.calls[0][0]).toContain('/download?ticket=t123');
    expect(onDownload.mock.calls[0][1]).toBe('VyaptekPMS-Setup-0.1.0.exe');
  });

  it('shows exact disabled message when downloadEnabled is false (AC-2.5)', async () => {
    mockUser.downloadEnabled = false;
    mockApiFetch.mockResolvedValue({
      downloadEnabled: false,
      sourceStatus: 'ok',
      products: [],
    });

    render(
      <MemoryRouter>
        <DownloadsPage />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(
        screen.getByText('Downloads are not enabled for your account. Contact your admin'),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByRole('button', { name: /Download Vyaptek/i })).not.toBeInTheDocument();
  });

  it('shows admin credential error + last known versions with disabled download buttons', async () => {
    mockUser.role = 'admin';
    mockApiFetch.mockResolvedValue({
      downloadEnabled: true,
      sourceStatus: 'auth_error',
      credentialInvalid: true,
      products: [
        {
          product: 'hms',
          displayName: 'Vyaptek HMS',
          available: true,
          version: '2.4.0',
          releaseDateIst: '2026-12-05',
          publishedAtMs: 1_764_936_000_000,
          fileName: 'VyaptekHMS-Setup-2.4.0.exe',
          fileSizeBytes: 100_000_000,
          sha256: null,
        },
        {
          product: 'pms',
          displayName: 'Vyaptek PMS',
          available: false,
          version: null,
          releaseDateIst: null,
          publishedAtMs: null,
          fileName: null,
          fileSizeBytes: null,
          sha256: null,
        },
      ],
    });

    render(
      <MemoryRouter>
        <DownloadsPage />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByText('Installer source credential is invalid')).toBeInTheDocument(),
    );
    expect(
      screen.getByText('Downloads are temporarily unavailable. Try again in a few minutes'),
    ).toBeInTheDocument();
    expect(screen.getByText('No installer published yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Download Vyaptek HMS/i })).toBeDisabled();
  });
});
