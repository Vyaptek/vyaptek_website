// src/pageId.test.ts
import { describe, expect, it } from 'vitest';
import { parsePageId } from './pageId';

describe('parsePageId', () => {
  it.each(['home', 'hms', 'pms'] as const)('reads %s', (id) => expect(parsePageId(id)).toBe(id));
  it('falls back to not-found', () => {
    expect(parsePageId(undefined)).toBe('not-found');
    expect(parsePageId('admin')).toBe('not-found');
  });
});
