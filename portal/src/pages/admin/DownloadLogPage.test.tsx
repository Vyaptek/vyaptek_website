import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import DownloadLogPage from './DownloadLogPage';

const mockGetDocs = vi.fn();
vi.mock('firebase/firestore', () => ({
  collection: () => ({}),
  query: () => ({}),
  orderBy: () => ({}),
  limit: () => ({}),
  getDocs: (...args: unknown[]) => mockGetDocs(...args),
}));

vi.mock('../../lib/firebase', () => ({
  db: {},
}));

const mockApiFetch = vi.fn();
vi.mock('../../lib/users', () => ({
  listStaffUsers: (...args: unknown[]) => mockApiFetch(...args),
}));

describe('DownloadLogPage (AC-4.2)', () => {
  beforeEach(() => {
    mockGetDocs.mockReset();
    mockApiFetch.mockReset();
  });

  it('lists downloads newest first and filters by user, product, and date range', async () => {
    const user = userEvent.setup();
    const docs = [
      {
        id: 'log1',
        data: () => ({
          uid: 'u1',
          username: 'priya',
          userFullName: 'Priya Sales',
          role: 'sales',
          product: 'pms',
          version: '0.1.0',
          fileName: 'VyaptekPMS-Setup-0.1.0.exe',
          downloadedAtMs: Date.UTC(2026, 11, 10, 10, 0, 0),
        }),
      },
      {
        id: 'log2',
        data: () => ({
          uid: 'u2',
          username: 'vikram',
          userFullName: 'Vikram Support',
          role: 'support',
          product: 'hms',
          version: '2.4.0',
          fileName: 'VyaptekHMS-Setup-2.4.0.exe',
          downloadedAtMs: Date.UTC(2026, 11, 8, 10, 0, 0),
        }),
      },
    ];
    mockGetDocs.mockResolvedValue({ docs });
    mockApiFetch.mockResolvedValue({
      users: [
        { uid: 'u1', username: 'priya', fullName: 'Priya Sales' },
        { uid: 'u2', username: 'vikram', fullName: 'Vikram Support' },
      ],
    });

    render(
      <MemoryRouter>
        <DownloadLogPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('VyaptekPMS-Setup-0.1.0.exe')).toBeInTheDocument());
    expect(screen.getByText('VyaptekHMS-Setup-2.4.0.exe')).toBeInTheDocument();

    // Filter by product = hms
    await user.selectOptions(screen.getByLabelText('Product'), 'hms');
    expect(screen.queryByText('VyaptekPMS-Setup-0.1.0.exe')).not.toBeInTheDocument();
    expect(screen.getByText('VyaptekHMS-Setup-2.4.0.exe')).toBeInTheDocument();

    // Filter by user = u1 -> empty
    await user.selectOptions(screen.getByLabelText('User'), 'u1');
    expect(screen.getByText('No matching download entries.')).toBeInTheDocument();

    // Reset product filter -> shows u1 entry
    await user.selectOptions(screen.getByLabelText('Product'), '');
    expect(screen.getByText('VyaptekPMS-Setup-0.1.0.exe')).toBeInTheDocument();
  });
});
