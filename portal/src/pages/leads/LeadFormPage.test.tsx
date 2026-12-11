import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import LeadFormPage from './LeadFormPage';

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'sales1', role: 'sales', fullName: 'Priya' },
  }),
}));

const mockApiFetch = vi.fn();
vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../../lib/api')>('../../lib/api');
  return {
    ...actual,
    apiFetch: (...args: unknown[]) => mockApiFetch(...args),
  };
});

describe('LeadFormPage (AC-3.1..AC-3.4, Offline & Draft recovery)', () => {
  beforeEach(() => {
    mockApiFetch.mockReset();
    sessionStorage.clear();
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
  });

  it('shows per-field errors for invalid lead form (AC-3.4)', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LeadFormPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Save lead' }));
    expect(screen.getByText('Enter business name')).toBeInTheDocument();
    expect(screen.getByText('Enter contact name')).toBeInTheDocument();
    expect(screen.getByText('Enter a 10-digit mobile number')).toBeInTheDocument();
    expect(screen.getByText('Choose HMS, PMS or Both')).toBeInTheDocument();
  });

  it('retains form inputs and shows offline message when network is unavailable', async () => {
    const user = userEvent.setup();
    const { OfflineError } = await import('../../lib/api');
    mockApiFetch.mockRejectedValue(new OfflineError('No connection. Your lead has not been saved.'));

    render(
      <MemoryRouter>
        <LeadFormPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Business name/i), 'Apollo Clinic');
    await user.type(screen.getByLabelText(/Contact name/i), 'Dr. Rao');
    await user.type(screen.getByLabelText(/Mobile number/i), '9876543210');
    await user.selectOptions(screen.getByLabelText(/Product interest/i), 'HMS');

    await user.click(screen.getByRole('button', { name: 'Save lead' }));

    await waitFor(() =>
      expect(screen.getByText('No connection. Your lead has not been saved.')).toBeInTheDocument(),
    );
    expect(screen.getByLabelText(/Business name/i)).toHaveValue('Apollo Clinic');
  });

  it('shows duplicate mobile warning with owner name and lets user save anyway (AC-3.3)', async () => {
    const user = userEvent.setup();
    mockApiFetch
      .mockResolvedValueOnce({ exists: true, ownerLabel: 'Amit' })
      .mockResolvedValueOnce({ lead: { id: 'lead-99' } });

    render(
      <MemoryRouter>
        <LeadFormPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Business name/i), 'Royal Bar');
    await user.type(screen.getByLabelText(/Contact name/i), 'Karan');
    await user.type(screen.getByLabelText(/Mobile number/i), '9876543210');
    await user.selectOptions(screen.getByLabelText(/Product interest/i), 'PMS');

    await user.click(screen.getByRole('button', { name: 'Save lead' }));
    await waitFor(() =>
      expect(
        screen.getByText(/A lead with this mobile number already exists \(owner: Amit\)/),
      ).toBeInTheDocument(),
    );

    await user.click(screen.getByRole('button', { name: 'Save anyway' }));
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(2));
  });
});
