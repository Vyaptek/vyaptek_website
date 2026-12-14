import { createHash } from 'node:crypto';
import type { Request, Response } from 'express';
import { getFunctions } from 'firebase-admin/functions';
import { Timestamp } from 'firebase-admin/firestore';
import nodemailer from 'nodemailer';
import type { Lead, ProductInterest } from '../../../shared/types';
import { todayIst } from '../../../shared/ist';
import { isValidEmail, isValidMobile } from '../../../shared/validation';
import { adminDb } from '../lib/firebaseAdmin';

export const ENQUIRY_RATE_LIMIT = 5;
export const ENQUIRY_RATE_WINDOW_MS = 10 * 60 * 1000;
export const DEDUP_WINDOW_MS = 24 * 60 * 60 * 1000;
export const RETRY_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface WebsiteEnquiryInput {
  product: ProductInterest;
  businessName: string;
  city: string;
  contactName: string;
  mobile: string;
  email: string;
  message: string;
}

export function normalizeWebsiteProduct(raw: unknown): ProductInterest | null {
  const val = String(raw ?? '').trim().toLowerCase();
  if (val === 'hms' || val === 'vyaptek hms') return 'HMS';
  if (val === 'pms' || val === 'vyaptek pms') return 'PMS';
  if (val === 'both') return 'Both';
  return null;
}

export function parseWebsiteEnquiry(body: Record<string, unknown>): {
  data?: WebsiteEnquiryInput;
  error?: string;
} {
  const product = normalizeWebsiteProduct(body.product);
  const businessName = String(body.businessName ?? '').trim();
  const city = String(body.city ?? '').trim();
  const contactName = String(body.name ?? body.contactName ?? '').trim();
  const mobile = String(body.mobile ?? '').trim();
  const email = String(body.email ?? '').trim();
  const message = String(body.message ?? '').trim();

  if (!product) return { error: 'Choose a product' };
  if (!businessName) return { error: 'Enter your business name' };
  if (!city) return { error: 'Enter your city' };
  if (!contactName) return { error: 'Enter your name' };
  if (!isValidMobile(mobile)) return { error: 'Enter a 10-digit mobile number' };
  if (email && !isValidEmail(email)) return { error: 'Enter a valid email address' };

  return {
    data: { product, businessName, city, contactName, mobile, email, message },
  };
}

export function hashSourceIp(req: Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
  const ip = forwarded || req.ip || 'unknown';
  return createHash('sha256').update(ip).digest('hex').slice(0, 32);
}

export type EmailSender = (
  payload: WebsiteEnquiryInput,
  crmNote?: string,
) => Promise<void>;

export type RetryEnqueuer = (payload: WebsiteEnquiryInput & { enqueuedAtMs: number }) => Promise<void>;

export async function defaultSendEnquiryEmail(
  payload: WebsiteEnquiryInput,
  crmNote?: string,
): Promise<void> {
  const productLabel =
    payload.product === 'Both' ? 'Both' : `Vyaptek ${payload.product}`;
  const subject = `New ${productLabel} enquiry from ${payload.businessName}${crmNote ? ` (${crmNote})` : ''}`;

  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  const toEmail = process.env.ENQUIRY_TO_EMAIL || smtpUser;

  if (smtpUser && smtpPass && toEmail) {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: Number(process.env.SMTP_PORT || 465),
      secure: true,
      auth: { user: smtpUser, pass: smtpPass },
    });
    const lines = [
      `Product: ${productLabel}`,
      `Business: ${payload.businessName}`,
      `City: ${payload.city}`,
      `Contact: ${payload.contactName}`,
      `Mobile: ${payload.mobile}`,
      `Email: ${payload.email || '-'}`,
      `Message: ${payload.message || '-'}`,
      ...(crmNote ? [`CRM Status: ${crmNote}`] : []),
    ];
    await transporter.sendMail({
      from: smtpUser,
      to: toEmail,
      subject,
      text: lines.join('\n'),
    });
    return;
  }

  const alias = process.env.FORMSUBMIT_ALIAS;
  if (!alias || alias === 'REPLACE_WITH_ALIAS_FROM_SETUP') {
    return;
  }
  await fetch(`https://formsubmit.co/ajax/${alias}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      _subject: subject,
      _template: 'table',
      product: productLabel,
      businessName: payload.businessName,
      city: payload.city,
      name: payload.contactName,
      mobile: payload.mobile,
      email: payload.email,
      message: payload.message,
      ...(crmNote ? { crmStatus: crmNote } : {}),
    }),
  });
}

export async function defaultEnqueueRetry(
  payload: WebsiteEnquiryInput & { enqueuedAtMs: number },
): Promise<void> {
  const queue = getFunctions().taskQueue('locations/asia-south1/functions/retryEnquiryTask');
  await queue.enqueue(payload, { scheduleDelaySeconds: 60 });
}

export interface EnquiryDeps {
  db?: FirebaseFirestore.Firestore;
  sendEmail?: EmailSender;
  enqueueRetry?: RetryEnqueuer;
  now?: () => number;
}

export function createEnquiryHandlers(deps: EnquiryDeps = {}) {
  const db = deps.db ?? adminDb;
  const sendEmail = deps.sendEmail ?? defaultSendEnquiryEmail;
  const enqueueRetry = deps.enqueueRetry ?? defaultEnqueueRetry;
  const now = deps.now ?? (() => Date.now());

  // In-memory rate-limit fallback when Firestore is unavailable
  const memoryBuckets = new Map<string, number[]>();

  const checkAndRecordRateLimit = async (ipHash: string, nowMs: number): Promise<boolean> => {
    const cutoff = nowMs - ENQUIRY_RATE_WINDOW_MS;
    const memRecent = (memoryBuckets.get(ipHash) ?? []).filter((t) => t > cutoff);
    if (memRecent.length >= ENQUIRY_RATE_LIMIT) {
      return false;
    }

    try {
      const ref = db.collection('rateLimits').doc(ipHash);
      const allowed = await db.runTransaction(async (tx) => {
        const snap = (await tx.get(ref)) as FirebaseFirestore.DocumentSnapshot;
        const raw = snap.exists ? ((snap.data()?.timestampsMs as number[]) ?? []) : [];
        const recent = raw.filter((t) => t > cutoff);
        if (recent.length >= ENQUIRY_RATE_LIMIT) {
          return false;
        }
        recent.push(nowMs);
        tx.set(ref, { timestampsMs: recent, updatedAtMs: nowMs });
        return true;
      });
      if (allowed) {
        memRecent.push(nowMs);
        memoryBuckets.set(ipHash, memRecent);
      }
      return allowed;
    } catch {
      memRecent.push(nowMs);
      memoryBuckets.set(ipHash, memRecent);
      return true;
    }
  };

  const upsertEnquiryLead = async (
    data: WebsiteEnquiryInput,
    nowMs: number,
  ): Promise<{ deduplicated: boolean; leadId: string }> => {
    const snap = await db.collection('leads').where('mobile', '==', data.mobile).get();
    const cutoff = nowMs - DEDUP_WINDOW_MS;

    const recentDoc = snap.docs.find((d) => {
      const existing = d.data() as Lead;
      return existing.createdAtMs >= cutoff;
    });

    if (recentDoc) {
      const noteMsg = `Repeat website enquiry: ${data.message || '(no message)'}`;
      await recentDoc.ref.collection('history').doc().set({
        type: 'repeat_website_enquiry',
        message: noteMsg,
        actorId: 'website',
        actorName: 'Website Enquiry',
        createdAtMs: nowMs,
        createdAt: Timestamp.fromMillis(nowMs),
      });
      await recentDoc.ref.update({
        updatedAtMs: nowMs,
        updatedAt: Timestamp.fromMillis(nowMs),
      });
      return { deduplicated: true, leadId: recentDoc.id };
    }

    const leadRef = db.collection('leads').doc();
    const leadDate = todayIst(new Date(nowMs));
    const lead: Lead = {
      id: leadRef.id,
      businessName: data.businessName,
      contactName: data.contactName,
      mobile: data.mobile,
      email: data.email,
      city: data.city,
      address: '',
      product: data.product,
      source: 'Website',
      leadDate,
      status: 'New',
      lostReason: null,
      lostReasonText: null,
      ownerId: null,
      ownerName: null,
      releaseRequested: false,
      releaseRequestReason: null,
      releaseRequestedAtMs: null,
      releaseDecision: null,
      notes: data.message,
      version: 1,
      lastModifiedBy: 'website',
      lastModifiedByName: 'Website Enquiry',
      createdBy: 'website',
      createdByName: 'Website Enquiry',
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };

    await leadRef.set({
      ...lead,
      createdAt: Timestamp.fromMillis(nowMs),
      updatedAt: Timestamp.fromMillis(nowMs),
    });

    await leadRef.collection('history').doc().set({
      type: 'created',
      message: `Website enquiry received${data.message ? `: ${data.message}` : ''}`,
      actorId: 'website',
      actorName: 'Website Enquiry',
      createdAtMs: nowMs,
      createdAt: Timestamp.fromMillis(nowMs),
    });

    return { deduplicated: false, leadId: leadRef.id };
  };

  const publicEnquiry = async (req: Request, res: Response) => {
    const parsed = parseWebsiteEnquiry((req.body ?? {}) as Record<string, unknown>);
    if (!parsed.data) {
      res.status(400).json({ success: 'false', error: parsed.error });
      return;
    }

    const nowMs = now();
    const ipHash = hashSourceIp(req);
    const allowed = await checkAndRecordRateLimit(ipHash, nowMs);
    if (!allowed) {
      res.status(429).json({
        success: 'false',
        code: 'RATE_LIMITED',
        error: 'Too many enquiries sent. Please try again in a few minutes.',
      });
      return;
    }

    try {
      const result = await upsertEnquiryLead(parsed.data, nowMs);
      await sendEmail(parsed.data);
      res.status(200).json({ success: 'true', ...result });
    } catch {
      // Data store unavailable: enqueue 24h retry and still send email marked "Not added to CRM"
      await enqueueRetry({ ...parsed.data, enqueuedAtMs: nowMs }).catch(() => {});
      await sendEmail(parsed.data, 'Not added to CRM').catch(() => {});
      res.status(200).json({ success: 'true', crmQueued: true });
    }
  };

  const processRetryPayload = async (body: Record<string, unknown>) => {
    const parsed = parseWebsiteEnquiry(body);
    if (!parsed.data) {
      return { status: 400 as const, body: { error: parsed.error } };
    }

    const enqueuedAtMs = Number(body.enqueuedAtMs ?? 0);
    const nowMs = now();
    if (enqueuedAtMs > 0 && nowMs - enqueuedAtMs > RETRY_MAX_AGE_MS) {
      await sendEmail(parsed.data, 'Not added to CRM').catch(() => {});
      return { status: 200 as const, body: { ok: false, expired: true } };
    }

    try {
      const result = await upsertEnquiryLead(parsed.data, nowMs);
      return { status: 200 as const, body: { ok: true, ...result } };
    } catch {
      return { status: 503 as const, body: { error: 'Data store unavailable; retry scheduled' } };
    }
  };

  const retryEnquiry = async (req: Request, res: Response) => {
    const result = await processRetryPayload((req.body ?? {}) as Record<string, unknown>);
    res.status(result.status).json(result.body);
  };

  return {
    publicEnquiry,
    retryEnquiry,
    processRetryPayload,
  };
}
