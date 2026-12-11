import {
  LEAD_SOURCES,
  LOST_REASONS,
  PRODUCT_INTERESTS,
  ROLES,
  SALES_AGENDA_TYPES,
  SUPPORT_AGENDA_TYPES,
  SUPPORT_PRODUCTS,
  type AgendaItemType,
  type LeadSource,
  type LeadStatus,
  type LostReason,
  type ProductInterest,
  type Role,
  type SupportProduct,
} from './types';
import { isValidIstDateString, isValidIstTimeString, isValidLeadDate } from './ist';

export const MOBILE_RE = /^\d{10}$/;
export const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidMobile(value: string): boolean {
  return MOBILE_RE.test(value.trim());
}

export function isValidUsername(value: string): boolean {
  return USERNAME_RE.test(value.trim());
}

export function isValidPassword(value: string): boolean {
  return value.length >= 8;
}

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}

export interface CreateUserInput {
  fullName: string;
  username: string;
  mobile: string;
  role: Role | string;
  tempPassword: string;
}

export function validateCreateUserInput(input: CreateUserInput): Partial<Record<keyof CreateUserInput, string>> {
  const errors: Partial<Record<keyof CreateUserInput, string>> = {};
  if (!input.fullName.trim()) errors.fullName = 'Enter full name';
  if (!input.username.trim()) {
    errors.username = 'Enter username';
  } else if (!isValidUsername(input.username)) {
    errors.username = 'Use 3–32 letters, numbers, dots, underscores or hyphens';
  }
  if (!isValidMobile(input.mobile)) errors.mobile = 'Enter a 10-digit mobile number';
  if (!ROLES.includes(input.role as Role)) errors.role = 'Choose a valid role';
  if (!isValidPassword(input.tempPassword)) {
    errors.tempPassword = 'Password must be at least 8 characters';
  }
  return errors;
}

export interface LeadInput {
  businessName: string;
  contactName: string;
  mobile: string;
  email?: string;
  city?: string;
  address?: string;
  product: ProductInterest | string;
  source?: LeadSource | string;
  leadDate: string;
  notes?: string;
}

export function validateLeadInput(
  input: LeadInput,
  now: Date = new Date(),
): Partial<Record<keyof LeadInput, string>> {
  const errors: Partial<Record<keyof LeadInput, string>> = {};
  if (!input.businessName.trim()) errors.businessName = 'Enter business name';
  if (!input.contactName.trim()) errors.contactName = 'Enter contact name';
  if (!isValidMobile(input.mobile)) errors.mobile = 'Enter a 10-digit mobile number';
  if (input.email && input.email.trim() && !isValidEmail(input.email)) {
    errors.email = 'Enter a valid email address';
  }
  if (!PRODUCT_INTERESTS.includes(input.product as ProductInterest)) {
    errors.product = 'Choose HMS, PMS or Both';
  }
  if (input.source && !LEAD_SOURCES.includes(input.source as LeadSource)) {
    errors.source = 'Choose a valid source';
  }
  if (!isValidLeadDate(input.leadDate, now)) {
    errors.leadDate = 'Lead date must be today, past, or up to 30 days ahead';
  }
  return errors;
}

export function validateLeadStatusChange(
  status: LeadStatus,
  lostReason: LostReason | null | undefined,
  lostReasonText: string | null | undefined,
): string | null {
  if (status !== 'Lost') return null;
  if (!lostReason || !LOST_REASONS.includes(lostReason)) {
    return 'Choose a reason for marking this lead Lost';
  }
  if (lostReason === 'Other' && !(lostReasonText ?? '').trim()) {
    return 'Enter details for Other lost reason';
  }
  return null;
}

export interface AgendaInput {
  kind: 'sales' | 'support';
  type: AgendaItemType | string;
  date: string;
  startTime: string;
  durationMinutes?: number | null;
  location?: string;
  notes?: string;
  leadId?: string;
  customerName?: string;
  product?: SupportProduct | string;
  contactMobile?: string;
}

export function validateAgendaInput(
  input: AgendaInput,
): Partial<Record<keyof AgendaInput, string>> {
  const errors: Partial<Record<keyof AgendaInput, string>> = {};
  if (!isValidIstDateString(input.date)) errors.date = 'Choose a valid date';
  if (!isValidIstTimeString(input.startTime)) errors.startTime = 'Choose a valid start time';
  if (
    input.durationMinutes !== undefined &&
    input.durationMinutes !== null &&
    (!Number.isFinite(input.durationMinutes) || input.durationMinutes <= 0 || input.durationMinutes > 720)
  ) {
    errors.durationMinutes = 'Duration must be between 1 and 720 minutes';
  }

  if (input.kind === 'sales') {
    if (!SALES_AGENDA_TYPES.includes(input.type as never)) {
      errors.type = 'Choose Meeting, Call, Demo or Follow-up';
    }
    if (!(input.leadId ?? '').trim()) errors.leadId = 'Select a lead';
  } else {
    if (!SUPPORT_AGENDA_TYPES.includes(input.type as never)) {
      errors.type = 'Choose Installation, Training, Visit or Call';
    }
    if (!(input.customerName ?? '').trim()) errors.customerName = 'Enter customer name';
    if (!SUPPORT_PRODUCTS.includes(input.product as SupportProduct)) {
      errors.product = 'Choose HMS or PMS';
    }
    if (input.contactMobile && input.contactMobile.trim() && !isValidMobile(input.contactMobile)) {
      errors.contactMobile = 'Enter a 10-digit mobile number';
    }
  }
  return errors;
}
