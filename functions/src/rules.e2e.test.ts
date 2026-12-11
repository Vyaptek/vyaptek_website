import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { Timestamp, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

let testEnv: RulesTestEnvironment;

function nowTs(offsetMs = 0) {
  return Timestamp.fromMillis(Date.now() + offsetMs);
}

describe('Firestore security rules (FR-1, FR-2, NFR Security)', () => {
  beforeAll(async () => {
    const rules = readFileSync(resolve(__dirname, '../../firestore.rules'), 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: 'demo-vyaptek-portal',
      firestore: {
        rules,
        host: '127.0.0.1',
        port: 8080,
      },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', 'admin1'), {
        uid: 'admin1',
        role: 'admin',
        active: true,
        mustChangePassword: false,
        sessionVersion: 1,
        lastActivityAt: nowTs(-60_000),
      });
      await setDoc(doc(db, 'users', 'salesA'), {
        uid: 'salesA',
        role: 'sales',
        active: true,
        mustChangePassword: false,
        sessionVersion: 1,
        lastActivityAt: nowTs(-60_000),
      });
      await setDoc(doc(db, 'users', 'salesB'), {
        uid: 'salesB',
        role: 'sales',
        active: true,
        mustChangePassword: false,
        sessionVersion: 1,
        lastActivityAt: nowTs(-60_000),
      });
      await setDoc(doc(db, 'users', 'support1'), {
        uid: 'support1',
        role: 'support',
        active: true,
        mustChangePassword: false,
        sessionVersion: 1,
        lastActivityAt: nowTs(-60_000),
      });
      await setDoc(doc(db, 'users', 'expired1'), {
        uid: 'expired1',
        role: 'sales',
        active: true,
        mustChangePassword: false,
        sessionVersion: 1,
        lastActivityAt: nowTs(-13 * 60 * 60 * 1000),
      });
      await setDoc(doc(db, 'leads', 'leadA'), {
        businessName: 'Apollo Clinic',
        ownerId: 'salesA',
      });
      await setDoc(doc(db, 'leads', 'leadA', 'history', 'h1'), {
        type: 'created',
        message: 'Created',
      });
      await setDoc(doc(db, 'leads', 'leadB'), {
        businessName: 'Spice Garden',
        ownerId: 'salesB',
      });
      await setDoc(doc(db, 'agendaItems', 'agA'), {
        ownerId: 'salesA',
        kind: 'sales',
      });
      await setDoc(doc(db, 'agendaItems', 'agSup'), {
        ownerId: 'support1',
        kind: 'support',
      });
      await setDoc(doc(db, 'auditLogs', 'log1'), {
        action: 'auth.login',
      });
      await setDoc(doc(db, 'installerCatalogInternal', 'hms'), {
        repo: 'Vyaptek/hms_installer',
        assetId: 123,
      });
      await setDoc(doc(db, 'downloadTickets', 't1'), {
        uid: 'salesA',
      });
      await setDoc(doc(db, 'downloadLogs', 'dl1'), {
        uid: 'salesA',
        product: 'hms',
        downloadedAtMs: Date.now(),
      });
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  it('isolates leads and history by owner for Sales and blocks Support completely (AC-4.2, AC-6.3)', async () => {
    const salesA = testEnv.authenticatedContext('salesA', { sessionVersion: 1 }).firestore();
    const support = testEnv.authenticatedContext('support1', { sessionVersion: 1 }).firestore();
    const admin = testEnv.authenticatedContext('admin1', { sessionVersion: 1 }).firestore();

    await assertSucceeds(getDoc(doc(salesA, 'leads', 'leadA')));
    await assertSucceeds(getDoc(doc(salesA, 'leads', 'leadA', 'history', 'h1')));
    await assertFails(getDoc(doc(salesA, 'leads', 'leadB')));
    await assertFails(getDoc(doc(support, 'leads', 'leadA')));
    await assertSucceeds(getDoc(doc(admin, 'leads', 'leadB')));
  });

  it('prevents client writes to leads, history, users, and auditLogs', async () => {
    const salesA = testEnv.authenticatedContext('salesA', { sessionVersion: 1 }).firestore();
    const admin = testEnv.authenticatedContext('admin1', { sessionVersion: 1 }).firestore();

    await assertFails(updateDoc(doc(salesA, 'leads', 'leadA', 'history', 'h1'), { message: 'tamper' }));
    await assertFails(setDoc(doc(admin, 'auditLogs', 'x'), { action: 'fake' }));
    await assertFails(updateDoc(doc(salesA, 'users', 'salesA'), { role: 'admin' }));
  });

  it('blocks users whose session expired (>12h) or whose sessionVersion mismatched (AC-1.5, AC-2.3)', async () => {
    const expired = testEnv.authenticatedContext('expired1', { sessionVersion: 1 }).firestore();
    const staleToken = testEnv.authenticatedContext('salesA', { sessionVersion: 0 }).firestore();

    await assertFails(getDoc(doc(expired, 'agendaItems', 'agA')));
    await assertFails(getDoc(doc(staleToken, 'leads', 'leadA')));
  });

  it('restricts auditLogs reads to Admin only', async () => {
    const salesA = testEnv.authenticatedContext('salesA', { sessionVersion: 1 }).firestore();
    const admin = testEnv.authenticatedContext('admin1', { sessionVersion: 1 }).firestore();

    await assertFails(getDoc(doc(salesA, 'auditLogs', 'log1')));
    await assertSucceeds(getDoc(doc(admin, 'auditLogs', 'log1')));
  });

  it('denies client access to installerCatalogInternal/downloadTickets and restricts downloadLogs to Admin read-only', async () => {
    const salesA = testEnv.authenticatedContext('salesA', { sessionVersion: 1 }).firestore();
    const support = testEnv.authenticatedContext('support1', { sessionVersion: 1 }).firestore();
    const admin = testEnv.authenticatedContext('admin1', { sessionVersion: 1 }).firestore();

    await assertFails(getDoc(doc(admin, 'installerCatalogInternal', 'hms')));
    await assertFails(getDoc(doc(admin, 'downloadTickets', 't1')));
    await assertFails(setDoc(doc(admin, 'downloadLogs', 'dl2'), { uid: 'admin1' }));
    await assertFails(getDoc(doc(salesA, 'downloadLogs', 'dl1')));
    await assertFails(getDoc(doc(support, 'downloadLogs', 'dl1')));
    await assertSucceeds(getDoc(doc(admin, 'downloadLogs', 'dl1')));
  });
});
