import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LoginPage from './LoginPage';
import { apiFetch } from '../lib/api';

vi.mock('../lib/api', () => ({ apiFetch: vi.fn() }));
vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: null, login: vi.fn(), sessionNotice: null }),
  homePathForRole: () => '/',
}));

describe('LoginPage', () => {
  beforeEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it('wakes the backend as soon as the page opens', () => {
    vi.mocked(apiFetch).mockResolvedValue({ ok: true });
    render(<MemoryRouter><LoginPage /></MemoryRouter>);
    expect(apiFetch).toHaveBeenCalledWith('/api/health', { skipAuth: true });
  });

  it('shows no error if the wake-up call fails', async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error('offline'));
    render(<MemoryRouter><LoginPage /></MemoryRouter>);
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
