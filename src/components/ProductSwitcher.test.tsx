import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ProductSwitcher from './ProductSwitcher';
import { products } from '../data/products';
import type { ProductId } from '../types';

function Harness({ onSelect }: { onSelect: (id: ProductId) => void }) {
  const [selected, setSelected] = useState<ProductId>('hms');
  return <ProductSwitcher products={products} selected={selected} onSelect={(id) => { setSelected(id); onSelect(id); }} />;
}

describe('ProductSwitcher', () => {
  it('selects by click', async () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    await userEvent.setup().click(screen.getByRole('tab', { name: 'Vyaptek PMS' }));
    expect(onSelect).toHaveBeenCalledWith('pms');
    expect(screen.getByRole('tab', { name: 'Vyaptek PMS' })).toHaveAttribute('aria-selected', 'true');
  });

  it('selects and moves focus with arrow keys, and with Tab + Enter', async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(<Harness onSelect={onSelect} />);
    screen.getByRole('tab', { name: 'Vyaptek HMS' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Vyaptek PMS' })).toHaveFocus();
    expect(onSelect).toHaveBeenLastCalledWith('pms');
    await user.keyboard('{ArrowRight}');
    expect(onSelect).toHaveBeenLastCalledWith('hms');
    await user.tab();
    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenLastCalledWith('pms');
  });
});
