import { Timestamp } from 'firebase-admin/firestore';
import type { AuditAction } from '../../../shared/types';
import { adminDb } from '../lib/firebaseAdmin';

export interface WriteAuditInput {
  action: AuditAction;
  actorId: string;
  actorName: string;
  targetUserId?: string;
  targetName?: string;
  details: string;
  nowMs?: number;
}

export async function writeAuditLog(
  input: WriteAuditInput,
  db = adminDb,
): Promise<string> {
  const nowMs = input.nowMs ?? Date.now();
  const docRef = db.collection('auditLogs').doc();
  await docRef.set({
    action: input.action,
    actorId: input.actorId,
    actorName: input.actorName,
    ...(input.targetUserId ? { targetUserId: input.targetUserId } : {}),
    ...(input.targetName ? { targetName: input.targetName } : {}),
    details: input.details,
    createdAtMs: nowMs,
    createdAt: Timestamp.fromMillis(nowMs),
  });
  return docRef.id;
}
