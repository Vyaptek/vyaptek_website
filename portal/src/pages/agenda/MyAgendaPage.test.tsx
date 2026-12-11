import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MyAgendaPage from './MyAgendaPage';
import { istToUtcDate, todayIst } from '@shared/ist';

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'sales1', role: 'sales', fullName: 'Priya' },
    handleSessionExpired: vi.fn(),
  }),
}));

const mockGetDocs = vi.fn();
vi.mock('firebase/firestore', async () => {
  const actual = await vi.importActual<typeof import('firebase/firestore')>('firebase/firestore');
  return {
    ...actual,
    getDocs: (...args: unknown[]) => mockGetDocs(...args),
  };
});

describe('MyAgendaPage (AC-5.2, AC-5.5)', () => {
  beforeEach(() => {
    mockGetDocs.mockReset();
  });

  it('displays today items in order and overdue items from earlier days at top', async () => {
    const today = todayIst();
    const pastUtc = istToUtcDate('2025-01-01', '09:00').getTime();

    mockGetDocs
      .mockResolvedValueOnce({
        docs: [
          {
            id: 'today-1',
            data: () => ({
              kind: 'sales',
              ownerId: 'sales1',
              ownerName: 'Priya',
              date: today,
              startTime: '23:55',
              startAtUtcMs: istToUtcDate(today, '23:55').getTime(),
              durationMinutes: 30,
              type: 'Demo',
              location: 'Hospital',
              notes: '',
              state: 'Pending',
              outcome: null,
              leadId: 'l1',
              leadBusinessName: 'City Hospital',
              leadContactMobile: '9876543210',
              leadStatus: 'Won',
            }),
          },
        ],
      })
      .mockResolvedValueOnce({
        docs: [
          {
            id: 'old-1',
            data: () => ({
              kind: 'sales',
              ownerId: 'sales1',
              ownerName: 'Priya',
              date: '2025-01-01',
              startTime: '09:00',
              startAtUtcMs: pastUtc,
              durationMinutes: null,
              type: 'Call',
              location: '',
              notes: '',
              state: 'Pending',
              outcome: null,
              leadId: 'l2',
              leadBusinessName: 'Old Prospect',
              leadContactMobile: '9811111111',
              leadStatus: 'New',
            }),
          },
        ],
      });

    render(
      <MemoryRouter>
        <MyAgendaPage />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByText(/Overdue from earlier days \(1\)/)).toBeInTheDocument(),
    );
    expect(screen.getByText('Old Prospect')).toBeInTheDocument();
    expect(screen.getByText('City Hospital')).toBeInTheDocument();
    expect(screen.getByText('Won')).toBeInTheDocument();
    expect(screen.getByText('Overdue')).toBeInTheDocument();
  });
});
