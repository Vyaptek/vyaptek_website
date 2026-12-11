import { Timestamp } from 'firebase-admin/firestore';
import { adminAuth, adminDb, staffAuthEmail } from '../src/lib/firebaseAdmin';
import { isValidMobile, isValidPassword, isValidUsername } from '../../shared/validation';
import { writeAuditLog } from '../src/audit/logger';

async function main() {
  const username = (process.env.BOOTSTRAP_ADMIN_USERNAME ?? 'admin').trim();
  const fullName = (process.env.BOOTSTRAP_ADMIN_NAME ?? 'Vyaptek Admin').trim();
  const mobile = (process.env.BOOTSTRAP_ADMIN_MOBILE ?? '9999999999').trim();
  const tempPassword = process.env.BOOTSTRAP_ADMIN_TEMP_PASSWORD ?? '';

  if (!isValidUsername(username)) {
    throw new Error('BOOTSTRAP_ADMIN_USERNAME must be 3-32 valid characters');
  }
  if (!fullName) {
    throw new Error('BOOTSTRAP_ADMIN_NAME is required');
  }
  if (!isValidMobile(mobile)) {
    throw new Error('BOOTSTRAP_ADMIN_MOBILE must be 10 digits');
  }
  if (!isValidPassword(tempPassword)) {
    throw new Error('BOOTSTRAP_ADMIN_TEMP_PASSWORD must be at least 8 characters');
  }

  const existingAdmins = await adminDb
    .collection('users')
    .where('role', '==', 'admin')
    .where('active', '==', true)
    .limit(1)
    .get();

  if (!existingAdmins.empty) {
    console.log('Active admin already exists. Bootstrap skipped.');
    return;
  }

  const usernameLower = username.toLowerCase();
  const usernameRef = adminDb.collection('usernames').doc(usernameLower);
  const existingUsername = await usernameRef.get();
  if (existingUsername.exists) {
    throw new Error(`Username "${username}" is already taken`);
  }

  const uid = adminDb.collection('users').doc().id;
  const authEmail = staffAuthEmail(uid);
  const nowMs = Date.now();

  await adminAuth.createUser({
    uid,
    email: authEmail,
    password: tempPassword,
    displayName: fullName,
    disabled: false,
  });

  await adminAuth.setCustomUserClaims(uid, {
    role: 'admin',
    sessionVersion: 0,
    mustChangePassword: true,
  });

  await adminDb.runTransaction(async (tx) => {
    const uSnap = await tx.get(usernameRef);
    if (uSnap.exists) {
      throw new Error(`Username "${username}" is already taken`);
    }
    tx.set(usernameRef, { uid, username });
    tx.set(adminDb.collection('users').doc(uid), {
      uid,
      username,
      usernameLower,
      fullName,
      mobile,
      role: 'admin',
      active: true,
      mustChangePassword: true,
      downloadEnabled: true,
      failedLoginAttempts: 0,
      lockedUntilMs: null,
      sessionVersion: 0,
      lastActivityAtMs: nowMs,
      lastActivityAt: Timestamp.fromMillis(nowMs),
      authEmail,
      createdBy: 'bootstrap',
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    });
  });

  await writeAuditLog({
    action: 'user.created',
    actorId: 'bootstrap',
    actorName: 'Deployment Bootstrap',
    targetUserId: uid,
    targetName: fullName,
    details: `Bootstrapped initial Admin "${username}"`,
    nowMs,
  });

  console.log(`Bootstrapped Admin "${username}" (uid=${uid}). Password change required on first sign-in.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
