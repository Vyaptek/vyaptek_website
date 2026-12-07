import { describe, expect, it, vi } from 'vitest';
import { buildEnquiryPayload, EMPTY_ENQUIRY, EnquiryError, submitEnquiry, validateEnquiry, type EnquiryData } from './enquiry';

const valid: EnquiryData = { ...EMPTY_ENQUIRY, product: 'pms', businessName: 'Spice Route', city: 'Kanpur', name: 'Asha', mobile: '9876543210' };

describe('validateEnquiry', () => {
  it('accepts a complete enquiry with optional fields empty', () => {
    expect(validateEnquiry(valid)).toEqual({});
  });
  it('requires product, business, city, name and a 10-digit mobile', () => {
    expect(validateEnquiry(EMPTY_ENQUIRY)).toEqual({
      product: 'Choose a product',
      businessName: 'Enter your business name',
      city: 'Enter your city',
      name: 'Enter your name',
      mobile: 'Enter a 10-digit mobile number',
    });
  });
  it.each(['12345', '98765432101', '98765abcde', ' '])('rejects mobile %j', (mobile) => {
    expect(validateEnquiry({ ...valid, mobile }).mobile).toBe('Enter a 10-digit mobile number');
  });
  it('checks email only when given', () => {
    expect(validateEnquiry({ ...valid, email: 'nope' }).email).toBe('Enter a valid email address');
    expect(validateEnquiry({ ...valid, email: 'a@b.in' }).email).toBeUndefined();
  });
});

describe('buildEnquiryPayload', () => {
  it('labels the product and trims values', () => {
    const p = buildEnquiryPayload({ ...valid, businessName: '  Spice Route ' });
    expect(p.product).toBe('Vyaptek PMS');
    expect(p._subject).toBe('New Vyaptek PMS enquiry from Spice Route');
    expect(p.businessName).toBe('Spice Route');
  });
});

describe('submitEnquiry', () => {
  it('resolves on a successful response', async () => {
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: 'true' }), { status: 200 }));
    await expect(submitEnquiry(valid, f)).resolves.toBeUndefined();
    expect(JSON.parse(f.mock.calls[0][1].body).product).toBe('Vyaptek PMS');
  });
  it('rejects on HTTP errors, service rejection and network failure', async () => {
    await expect(submitEnquiry(valid, vi.fn().mockResolvedValue(new Response('{}', { status: 500 })))).rejects.toBeInstanceOf(EnquiryError);
    await expect(submitEnquiry(valid, vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: 'false' }), { status: 200 })))).rejects.toBeInstanceOf(EnquiryError);
    await expect(submitEnquiry(valid, vi.fn().mockRejectedValue(new TypeError('offline')))).rejects.toBeInstanceOf(EnquiryError);
  });
});
