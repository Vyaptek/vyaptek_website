import type { PageId } from './types';

export function parsePageId(value: string | undefined): PageId {
  return value === 'home' || value === 'hms' || value === 'pms' ? value : 'not-found';
}
