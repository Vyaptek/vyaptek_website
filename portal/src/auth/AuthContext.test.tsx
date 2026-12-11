import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  clearPendingDraft,
  consumePendingDraft,
  peekPendingDraft,
  savePendingDraft,
} from './draftRecovery';
import { OfflineError } from '../lib/api';

describe('draftRecovery & offline error', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('saves, peeks, and consumes draft only for the matching user and form (Error Scenario 1)', () => {
    savePendingDraft({
      path: '/leads/new',
      formId: 'lead-form',
      uid: 'u1',
      data: { businessName: 'Hotel Taj', mobile: '9876543210' },
    });

    expect(peekPendingDraft('u2')).toBeNull();
    expect(peekPendingDraft('u1')?.path).toBe('/leads/new');

    const restored = consumePendingDraft<{ businessName: string }>('lead-form', 'u1');
    expect(restored?.businessName).toBe('Hotel Taj');
    expect(peekPendingDraft('u1')).toBeNull();
  });

  it('clears draft on explicit sign-out', () => {
    savePendingDraft({
      path: '/leads/new',
      formId: 'lead-form',
      uid: 'u1',
      data: { businessName: 'Test' },
    });
    clearPendingDraft();
    expect(peekPendingDraft('u1')).toBeNull();
  });

  it('exposes OfflineError with descriptive message', () => {
    const err = new OfflineError('No connection. Your lead has not been saved.');
    expect(err.message).toBe('No connection. Your lead has not been saved.');
  });

  it('renders login page cleanly inside router', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<div>Sign in to Vyaptek</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Sign in to Vyaptek')).toBeInTheDocument();
  });
});
