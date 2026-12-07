import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import AppShowcase from './AppShowcase';
import { getProduct } from '../data/products';

describe('AppShowcase', () => {
  it('shows each PMS app with its screenshot and description', () => {
    render(<AppShowcase apps={getProduct('pms').apps} />);
    for (const name of ['Admin', 'POS', 'Captain']) {
      expect(screen.getByRole('heading', { name })).toBeInTheDocument();
      expect(screen.getByRole('img', { name: new RegExp(`^Vyaptek PMS ${name} app`) })).toBeInTheDocument();
    }
    expect(screen.getAllByTestId('device-frame')).toHaveLength(3);
  });
});
