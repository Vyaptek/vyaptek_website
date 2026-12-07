import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Navbar from './Navbar';

describe('Navbar', () => {
  it('marks the current page, offers Request a demo and no download', async () => {
    const onOpen = vi.fn();
    render(<Navbar current="pms" onOpenEnquiry={onOpen} />);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'PMS' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
    expect(within(nav).getByRole('link', { name: 'HMS' })).toHaveAttribute('href', '/hms/');
    expect(screen.queryByText(/download/i)).toBeNull();
    await userEvent.setup().click(within(nav).getByRole('button', { name: 'Request a demo' }));
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it('toggles the mobile menu with an accessible button', async () => {
    render(<Navbar current="home" onOpenEnquiry={vi.fn()} />);
    const toggle = screen.getByRole('button', { name: 'Open menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.setup().click(toggle);
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true');
  });
});
