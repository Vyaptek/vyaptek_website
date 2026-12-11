import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onTaskDispatched } from 'firebase-functions/v2/tasks';
import { defineSecret } from 'firebase-functions/params';
import express from 'express';
import cors from 'cors';
import { createRequireAuth, requireRole } from './middleware/auth';
import { createLoginHandler } from './auth/login';
import { createChangePasswordHandler } from './auth/changePassword';
import { createHeartbeatHandler, createLogoutHandler } from './auth/logout';
import { createAdminUsersHandlers } from './admin/users';
import { createAdminLeadsHandlers } from './admin/leads';
import { createTeamAuditHandlers } from './admin/teamAudit';
import { createLeadsHandlers } from './leads/leads';
import { createAgendaHandlers } from './agenda/agenda';
import { createEnquiryHandlers } from './enquiry/publicEnquiry';
import {
  createCatalogHandler,
  pruneExpiredTickets,
  syncAllInstallers,
} from './downloads/catalogSync';
import { createTicketHandler } from './downloads/ticket';
import { createDownloadStreamApp } from './downloads/stream';

const githubInstallerToken = defineSecret('GITHUB_INSTALLER_TOKEN');
const runtimeSecrets =
  process.env.FUNCTIONS_EMULATOR === 'true' ? [] : [githubInstallerToken];

export const app = express();
app.use(cors({ origin: true }));
app.use(express.json());

const authMw = createRequireAuth();
const adminOnly = [authMw, requireRole(['admin'])];
const salesOrAdmin = [authMw, requireRole(['sales', 'admin'])];

const adminUsers = createAdminUsersHandlers();
const adminLeads = createAdminLeadsHandlers();
const teamAudit = createTeamAuditHandlers();
const leads = createLeadsHandlers();
const agenda = createAgendaHandlers();
const enquiry = createEnquiryHandlers();

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Auth
app.post('/api/auth/login', createLoginHandler());
app.post(
  '/api/auth/change-password',
  createRequireAuth({ allowMustChangePassword: true }),
  createChangePasswordHandler(),
);
app.post(
  '/api/auth/logout',
  createRequireAuth({ allowMustChangePassword: true }),
  createLogoutHandler(),
);
app.post('/api/auth/heartbeat', authMw, createHeartbeatHandler());

// Admin Users
app.get('/api/admin/users', ...adminOnly, adminUsers.listUsers);
app.post('/api/admin/users', ...adminOnly, adminUsers.createUser);
app.post('/api/admin/users/:uid/deactivate', ...adminOnly, adminUsers.deactivateUser);
app.post('/api/admin/users/:uid/reactivate', ...adminOnly, adminUsers.reactivateUser);
app.post('/api/admin/users/:uid/role', ...adminOnly, adminUsers.changeUserRole);
app.post('/api/admin/users/:uid/reset-password', ...adminOnly, adminUsers.resetPassword);
app.post('/api/admin/users/:uid/download-access', ...adminOnly, adminUsers.toggleDownloadAccess);

// Leads
app.post('/api/leads/check-duplicate', ...salesOrAdmin, leads.checkDuplicateMobile);
app.post('/api/leads', ...salesOrAdmin, leads.createLead);
app.patch('/api/leads/:id', ...salesOrAdmin, leads.updateLead);
app.post('/api/leads/:id/notes', ...salesOrAdmin, leads.addLeadNote);
app.post('/api/leads/:id/release-request', ...salesOrAdmin, leads.requestRelease);

// Agenda
app.post('/api/agenda', authMw, agenda.createItem);
app.patch('/api/agenda/:id', authMw, agenda.updateItem);
app.post('/api/agenda/:id/done', authMw, agenda.markDone);
app.post('/api/agenda/:id/cancel', authMw, agenda.cancelItem);

// Admin CRM, Team & Audit
app.post('/api/admin/leads/assign', ...adminOnly, adminLeads.assignLeads);
app.post('/api/admin/leads/:id/release-decision', ...adminOnly, adminLeads.decideRelease);
app.delete('/api/admin/leads/:id', ...adminOnly, adminLeads.deleteLead);
app.get('/api/admin/team-summary', ...adminOnly, teamAudit.getTeamSummary);
app.post('/api/admin/audit-logs/purge', ...adminOnly, teamAudit.purgeAuditLogs);

// Public Website Enquiry & Retry
app.post('/api/public/enquiry', enquiry.publicEnquiry);
app.post('/api/internal/retry-enquiry', enquiry.retryEnquiry);

// Protected Installer Downloads (Feature 003)
app.get('/api/downloads/catalog', authMw, createCatalogHandler());
app.post('/api/downloads/ticket', authMw, createTicketHandler());

export const api = onRequest(
  { region: 'asia-south1', secrets: runtimeSecrets },
  app,
);

export const downloadStream = onRequest(
  {
    region: 'asia-southeast1',
    timeoutSeconds: 3600,
    memory: '512MiB',
    concurrency: 20,
    maxInstances: 10,
    secrets: runtimeSecrets,
  },
  createDownloadStreamApp(),
);

export const syncInstallerCatalog = onSchedule(
  {
    schedule: 'every 15 minutes',
    region: 'asia-south1',
    secrets: runtimeSecrets,
  },
  async () => {
    await Promise.all([syncAllInstallers(), pruneExpiredTickets()]);
  },
);

export const retryEnquiryTask = onTaskDispatched(
  {
    region: 'asia-south1',
    retryConfig: {
      maxAttempts: 25,
      minBackoffSeconds: 60,
      maxBackoffSeconds: 3600,
    },
  },
  async (req) => {
    const result = await enquiry.processRetryPayload(
      (req.data ?? {}) as Record<string, unknown>,
    );
    if (result.status === 503) {
      throw new Error('Data store unavailable; retry scheduled');
    }
  },
);
