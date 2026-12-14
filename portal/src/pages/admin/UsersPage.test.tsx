import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import UsersPage from './UsersPage';

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'admin1', role: 'admin', fullName: 'Admin One' },
  }),
}));

const mockApiFetch = vi.fn();
vi.mock('../../lib/api', () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
  ApiError: class extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  },
}));
vi.mock('../../lib/users', () => ({
  listStaffUsers: () => mockApiFetch('/api/admin/users'),
}));

describe('UsersPage (AC-2.1, AC-2.4)', () => {
  beforeEach(() => {
    mockApiFetch.mockReset();
  });

  it('lists users and shows deactivation lead & agenda impact counts', async () => {
    const user = userEvent.setup();
    mockApiFetch.mockImplementation(async (path: string) => {
      if (path === '/api/admin/users') {
        return {
          users: [
            {
              uid: 'sales1',
              username: 'priya',
              usernameLower: 'priya',
              fullName: 'Priya Sales',
              mobile: '9876543210',
              role: 'sales',
              active: true,
              mustChangePassword: false,
              downloadEnabled: true,
              sessionVersion: 1,
              lastActivityAtMs: 0,
              createdAtMs: 0,
              updatedAtMs: 0,
            },
          ],
        };
      }
      if (path === '/api/admin/users/sales1/deactivate') {
        return { openLeadsCount: 3, futureAgendaCount: 2 };
      }
      return {};
    });

    // jsdom dialog polyfill
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };

    render(
      <MemoryRouter>
        <UsersPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Priya Sales')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    await user.click(screen.getByRole('button', { name: 'Deactivate user' }));

    await waitFor(() =>
      expect(
        screen.getByText(/Open leads moved to Unassigned: 3\. Future agenda items affected: 2\./),
      ).toBeInTheDocument(),
    );
  });
});
