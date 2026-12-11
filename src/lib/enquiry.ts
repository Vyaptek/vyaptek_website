import type { EnquiryProduct } from '../types';

export interface EnquiryData {
  product: EnquiryProduct | '';
  businessName: string;
  city: string;
  name: string;
  mobile: string;
  email: string;
  message: string;
}

export type EnquiryErrors = Partial<Record<keyof EnquiryData, string>>;

/** Portal enquiry endpoint (spec 002 FR-6); falls back to FormSubmit alias if not configured. */
const FORMSUBMIT_ALIAS = 'REPLACE_WITH_ALIAS_FROM_SETUP';
export const ENQUIRY_ENDPOINT =
  import.meta.env.VITE_PORTAL_ENQUIRY_URL ||
  `https://portal.vyaptek.com/api/public/enquiry`;
export const FALLBACK_EMAIL_ENDPOINT = `https://formsubmit.co/ajax/${FORMSUBMIT_ALIAS}`;

export const ENQUIRY_PRODUCTS: { id: EnquiryProduct; label: string }[] = [
  { id: 'hms', label: 'Vyaptek HMS' },
  { id: 'pms', label: 'Vyaptek PMS' },
  { id: 'both', label: 'Both' },
];

export const EMPTY_ENQUIRY: EnquiryData = { product: '', businessName: '', city: '', name: '', mobile: '', email: '', message: '' };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEnquiry(d: EnquiryData): EnquiryErrors {
  const e: EnquiryErrors = {};
  if (!d.product) e.product = 'Choose a product';
  if (!d.businessName.trim()) e.businessName = 'Enter your business name';
  if (!d.city.trim()) e.city = 'Enter your city';
  if (!d.name.trim()) e.name = 'Enter your name';
  if (!/^\d{10}$/.test(d.mobile.trim())) e.mobile = 'Enter a 10-digit mobile number';
  if (d.email.trim() && !EMAIL_RE.test(d.email.trim())) e.email = 'Enter a valid email address';
  return e;
}

export function productLabel(p: EnquiryProduct): string {
  return ENQUIRY_PRODUCTS.find((x) => x.id === p)?.label ?? p;
}

export function buildEnquiryPayload(d: EnquiryData) {
  const product = d.product ? productLabel(d.product) : '';
  const businessName = d.businessName.trim();
  return {
    _subject: `New ${product} enquiry from ${businessName}`,
    _template: 'table',
    product,
    businessName,
    city: d.city.trim(),
    name: d.name.trim(),
    mobile: d.mobile.trim(),
    email: d.email.trim(),
    message: d.message.trim(),
  };
}

export class EnquiryError extends Error {}

export async function submitEnquiry(d: EnquiryData, fetchImpl: typeof fetch = fetch): Promise<void> {
  let res: Response;
  try {
    res = await fetchImpl(ENQUIRY_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(buildEnquiryPayload(d)),
    });
  } catch {
    throw new EnquiryError('network');
  }
  if (!res.ok) throw new EnquiryError(`status ${res.status}`);
  const body = (await res.json().catch(() => null)) as { success?: string | boolean } | null;
  if (body && (body.success === 'false' || body.success === false)) throw new EnquiryError('rejected');
}
