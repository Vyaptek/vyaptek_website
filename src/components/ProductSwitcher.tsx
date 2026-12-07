import { useRef, type KeyboardEvent } from 'react';
import type { ProductConfig, ProductId } from '../types';
import './ProductSwitcher.css';

interface ProductSwitcherProps {
  products: ProductConfig[];
  selected: ProductId;
  onSelect: (id: ProductId) => void;
}

export default function ProductSwitcher({ products, selected, onSelect }: ProductSwitcherProps) {
  const tabs = useRef<Partial<Record<ProductId, HTMLButtonElement | null>>>({});

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = products.findIndex((p) => p.id === selected);
    const last = products.length - 1;
    const next =
      e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % products.length
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i - 1 + products.length) % products.length
      : e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : -1;
    if (next < 0) return;
    e.preventDefault();
    const id = products[next].id;
    onSelect(id);
    tabs.current[id]?.focus();
  };

  return (
    <div role="tablist" aria-label="Choose a product" className="switcher" onKeyDown={onKeyDown}>
      {products.map((p) => (
        <button
          key={p.id}
          ref={(el) => { tabs.current[p.id] = el; }}
          type="button"
          role="tab"
          id={`tab-${p.id}`}
          aria-selected={p.id === selected}
          aria-controls="showcase-panel"
          className="switcher-tab"
          onClick={() => onSelect(p.id)}
        >
          {p.name}
        </button>
      ))}
    </div>
  );
}
