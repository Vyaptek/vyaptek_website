// src/data/products.test.ts
import { describe, expect, it } from 'vitest';
import { getProduct, products } from './products';

describe('products', () => {
  it('lists HMS then PMS at their own addresses', () => {
    expect(products.map((p) => [p.id, p.path])).toEqual([['hms', '/hms/'], ['pms', '/pms/']]);
  });
  it('keeps the six HMS modules and four strengths', () => {
    const hms = getProduct('hms');
    expect(hms.modules.map((m) => m.title)).toEqual(['Patient Management', 'OPD Management', 'IPD Management', 'Pharmacy & Store', 'Pathology & Radiology', 'Billing & Finance']);
    expect(hms.features).toHaveLength(4);
  });
  it('names PMS, its audience, apps and modules', () => {
    const pms = getProduct('pms');
    expect(pms.fullName).toBe('Vyaptek PMS — Property Management Software');
    expect(pms.hero.subtitle).toContain('restaurants, sweet shops and bars');
    expect(pms.apps.map((a) => a.name)).toEqual(['Admin', 'POS', 'Captain']);
    expect(pms.modules.map((m) => m.title)).toEqual(['Counter billing & POS', 'Kitchen order tickets (KOT)', 'Captain ordering', 'Menu & masters', 'Billing & settlement', 'Reports']);
    expect(pms.features.map((f) => f.desc).join(' ')).toMatch(/own PC and local network.*internet is down/);
  });
  it('uses only local screenshots', () => {
    for (const p of products) {
      for (const s of [p.hero.screenshot, ...p.apps.map((a) => a.screenshot)]) {
        expect(s.src).toMatch(/^\/products\/(hms|pms)\/[a-z-]+\.jpg$/);
      }
    }
  });
});
