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

/**
 * Builds an audit log doc (ref + data) so callers can include it in the same
 * batch/transaction as the change it records: one commit, one round trip.
 */
export function auditLogEntry(
  input: WriteAuditInput,
  db = adminDb,
): { ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown> } {
  const nowMs = input.nowMs ?? Date.now();
  const ref = db.collection('auditLogs').doc();
  return {
    ref,
    data: {
      action: input.action,
      actorId: input.actorId,
      actorName: input.actorName,
      ...(input.targetUserId ? { targetUserId: input.targetUserId } : {}),
      ...(input.targetName ? { targetName: input.targetName } : {}),
      details: input.details,
      createdAtMs: nowMs,
      createdAt: Timestamp.fromMillis(nowMs),
    },
  };
}

export async function writeAuditLog(
  input: WriteAuditInput,
  db = adminDb,
): Promise<string> {
  const { ref, data } = auditLogEntry(input, db);
  await ref.set(data);
  return ref.id;
}
