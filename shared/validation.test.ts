import { describe, expect, it } from 'vitest';
import {
  validateAgendaInput,
  validateCreateUserInput,
  validateLeadInput,
  validateLeadStatusChange,
} from './validation';

describe('validation helpers', () => {
  it('validates create user inputs (AC-2.1)', () => {
    expect(
      validateCreateUserInput({
        fullName: 'Priya Sharma',
        username: 'priya.sales',
        mobile: '9876543210',
        role: 'sales',
        tempPassword: 'Password1',
      }),
    ).toEqual({});

    const bad = validateCreateUserInput({
      fullName: '',
      username: 'a',
      mobile: '12345',
      role: 'other',
      tempPassword: 'short',
    });
    expect(bad.fullName).toBeDefined();
    expect(bad.username).toBeDefined();
    expect(bad.mobile).toBeDefined();
    expect(bad.role).toBeDefined();
    expect(bad.tempPassword).toBeDefined();
  });

  it('validates lead fields and Lost reason (AC-3.4, AC-4.5)', () => {
    const now = new Date('2026-12-11T04:00:00.000Z');
    const errs = validateLeadInput(
      {
        businessName: '',
        contactName: '',
        mobile: '98765',
        product: 'Invalid',
        leadDate: '2026-12-11',
      },
      now,
    );
    expect(errs.businessName).toBeDefined();
    expect(errs.contactName).toBeDefined();
    expect(errs.mobile).toBeDefined();
    expect(errs.product).toBeDefined();

    expect(validateLeadStatusChange('Lost', null, null)).toBeTruthy();
    expect(validateLeadStatusChange('Lost', 'Other', '   ')).toBeTruthy();
    expect(validateLeadStatusChange('Lost', 'Other', 'Budget frozen')).toBeNull();
    expect(validateLeadStatusChange('Lost', 'Price', null)).toBeNull();
  });

  it('validates Sales vs Support agenda inputs (AC-5.1, AC-6.1)', () => {
    expect(
      validateAgendaInput({
        kind: 'sales',
        type: 'Demo',
        date: '2026-12-11',
        startTime: '15:00',
        leadId: 'lead-1',
      }),
    ).toEqual({});

    const supportErrs = validateAgendaInput({
      kind: 'support',
      type: 'Installation',
      date: '2026-12-11',
      startTime: '10:00',
      customerName: '',
      product: '',
    });
    expect(supportErrs.customerName).toBeDefined();
    expect(supportErrs.product).toBeDefined();
  });
});
