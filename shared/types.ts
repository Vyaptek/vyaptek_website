export type Role = 'admin' | 'sales' | 'support';

export const ROLES: Role[] = ['admin', 'sales', 'support'];

export type ProductInterest = 'HMS' | 'PMS' | 'Both';
export const PRODUCT_INTERESTS: ProductInterest[] = ['HMS', 'PMS', 'Both'];

export type SupportProduct = 'HMS' | 'PMS';
export const SUPPORT_PRODUCTS: SupportProduct[] = ['HMS', 'PMS'];

export type LeadSource = 'Field visit' | 'Referral' | 'Phone call' | 'Website' | 'Other';
export const LEAD_SOURCES: LeadSource[] = ['Field visit', 'Referral', 'Phone call', 'Website', 'Other'];

export type LeadStatus = 'New' | 'Contacted' | 'Demo scheduled' | 'Negotiation' | 'Won' | 'Lost';
export const LEAD_STATUSES: LeadStatus[] = [
  'New',
  'Contacted',
  'Demo scheduled',
  'Negotiation',
  'Won',
  'Lost',
];

export type LostReason =
  | 'Price'
  | 'Chose competitor'
  | 'Not interested'
  | 'Not reachable'
  | 'Other';
export const LOST_REASONS: LostReason[] = [
  'Price',
  'Chose competitor',
  'Not interested',
  'Not reachable',
  'Other',
];

export type SalesAgendaType = 'Meeting' | 'Call' | 'Demo' | 'Follow-up';
export const SALES_AGENDA_TYPES: SalesAgendaType[] = ['Meeting', 'Call', 'Demo', 'Follow-up'];

export type SupportAgendaType = 'Installation' | 'Training' | 'Visit' | 'Call';
export const SUPPORT_AGENDA_TYPES: SupportAgendaType[] = ['Installation', 'Training', 'Visit', 'Call'];

export type AgendaItemType = SalesAgendaType | SupportAgendaType;

export type AgendaState = 'Pending' | 'Done' | 'Cancelled';

export type AuditAction =
  | 'auth.login'
  | 'auth.logout'
  | 'auth.failed'
  | 'auth.locked'
  | 'auth.password_changed'
  | 'user.created'
  | 'user.deactivated'
  | 'user.reactivated'
  | 'user.role_changed'
  | 'user.password_reset'
  | 'user.download_toggled'
  | 'lead.assigned'
  | 'lead.reassigned'
  | 'lead.unassigned'
  | 'lead.release_approved'
  | 'lead.release_declined'
  | 'lead.deleted'
  | 'audit.purged';

export interface StaffUser {
  uid: string;
  username: string;
  usernameLower: string;
  fullName: string;
  mobile: string;
  role: Role;
  active: boolean;
  mustChangePassword: boolean;
  downloadEnabled: boolean;
  sessionVersion: number;
  lastActivityAtMs: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface Lead {
  id: string;
  businessName: string;
  contactName: string;
  mobile: string;
  email: string;
  city: string;
  address: string;
  product: ProductInterest;
  source: LeadSource;
  leadDate: string; // YYYY-MM-DD in IST
  status: LeadStatus;
  lostReason: LostReason | null;
  lostReasonText: string | null;
  ownerId: string | null;
  ownerName: string | null;
  releaseRequested: boolean;
  releaseRequestReason: string | null;
  releaseRequestedAtMs: number | null;
  releaseDecision: 'declined' | null;
  notes: string;
  version: number;
  lastModifiedBy: string;
  lastModifiedByName: string;
  createdBy: string;
  createdByName: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type LeadHistoryType =
  | 'created'
  | 'status_change'
  | 'note'
  | 'assigned'
  | 'release_requested'
  | 'release_approved'
  | 'release_declined'
  | 'agenda_outcome'
  | 'agenda_rescheduled'
  | 'agenda_cancelled'
  | 'repeat_website_enquiry'
  | 'edited';

export interface LeadHistoryEntry {
  id: string;
  type: LeadHistoryType;
  message: string;
  actorId: string;
  actorName: string;
  createdAtMs: number;
  meta?: Record<string, string | number | boolean | null>;
}

export interface AgendaItem {
  id: string;
  kind: 'sales' | 'support';
  ownerId: string;
  ownerName: string;
  date: string; // YYYY-MM-DD in IST
  startTime: string; // HH:mm in IST
  startAtUtcMs: number;
  durationMinutes: number | null;
  type: AgendaItemType;
  location: string;
  notes: string;
  state: AgendaState;
  outcome: string | null;
  completedAtMs: number | null;
  // Sales-specific
  leadId?: string;
  leadBusinessName?: string;
  leadContactMobile?: string;
  leadStatus?: LeadStatus;
  // Support-specific
  customerName?: string;
  product?: SupportProduct;
  contactMobile?: string;
  // Admin attribution (AC-8.3)
  createdBy: string;
  createdByName: string;
  createdByAdmin: boolean;
  updatedBy: string;
  updatedByName: string;
  updatedByAdmin: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AuditLogEntry {
  id: string;
  action: AuditAction;
  actorId: string;
  actorName: string;
  targetUserId?: string;
  targetName?: string;
  details: string;
  createdAtMs: number;
}

export interface TeamMemberSummary {
  uid: string;
  fullName: string;
  username: string;
  role: 'sales' | 'support';
  doneCount: number;
  pendingCount: number;
  overdueCount: number;
}

export type InstallerProduct = 'hms' | 'pms';
export const INSTALLER_PRODUCTS: InstallerProduct[] = ['hms', 'pms'];

export type CatalogSourceStatus = 'ok' | 'unavailable' | 'auth_error';

export interface CatalogProductDto {
  product: InstallerProduct;
  displayName: string;
  available: boolean;
  version: string | null;
  releaseDateIst: string | null;
  publishedAtMs: number | null;
  fileName: string | null;
  fileSizeBytes: number | null;
  sha256: string | null;
}

export interface CatalogResponseDto {
  downloadEnabled: boolean;
  sourceStatus: CatalogSourceStatus;
  credentialInvalid?: boolean;
  products: CatalogProductDto[];
}

export interface DownloadTicketResponse {
  ticketId: string;
  downloadPath: string;
  fileName: string;
  version: string;
  expiresAtMs: number;
}

export interface DownloadLogEntry {
  id: string;
  uid: string;
  username: string;
  userFullName: string;
  role: Role;
  product: InstallerProduct;
  version: string;
  fileName: string;
  downloadedAtMs: number;
}
