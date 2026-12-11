import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '../src/lib/firebaseAdmin';
import { istToUtcDate, todayIst } from '../../shared/ist';

async function seedScale() {
  const today = todayIst();
  const nowMs = Date.now();
  const salesIds = ['scale_sales_1', 'scale_sales_2', 'scale_sales_3', 'scale_sales_4'];

  console.log('Seeding 2,000 leads and 10,000 agenda items...');
  for (let i = 0; i < 2000; i += 400) {
    const batch = adminDb.batch();
    for (let j = i; j < i + 400; j++) {
      const ownerId = salesIds[j % salesIds.length];
      const ref = adminDb.collection('leads').doc(`scale_lead_${j}`);
      batch.set(ref, {
        id: ref.id,
        businessName: `Scale Business ${j}`,
        contactName: `Contact ${j}`,
        mobile: `98000${String(j).padStart(5, '0')}`,
        email: '',
        city: 'Pune',
        address: '',
        product: j % 3 === 0 ? 'HMS' : j % 3 === 1 ? 'PMS' : 'Both',
        source: 'Field visit',
        leadDate: today,
        status: 'New',
        lostReason: null,
        lostReasonText: null,
        ownerId,
        ownerName: `Sales ${ownerId}`,
        releaseRequested: false,
        releaseRequestReason: null,
        releaseRequestedAtMs: null,
        releaseDecision: null,
        notes: '',
        version: 1,
        lastModifiedBy: ownerId,
        lastModifiedByName: `Sales ${ownerId}`,
        createdBy: ownerId,
        createdByName: `Sales ${ownerId}`,
        createdAtMs: nowMs - j * 1000,
        updatedAtMs: nowMs - j * 1000,
        createdAt: Timestamp.fromMillis(nowMs - j * 1000),
        updatedAt: Timestamp.fromMillis(nowMs - j * 1000),
      });
    }
    await batch.commit();
  }

  for (let i = 0; i < 10000; i += 400) {
    const batch = adminDb.batch();
    for (let j = i; j < i + 400; j++) {
      const ownerId = salesIds[j % salesIds.length];
      const dayOffset = j < 20 ? 0 : (j % 30) - 15;
      const d = new Date(Date.now() + dayOffset * 86_400_000);
      const dateStr = todayIst(d);
      const hour = String(9 + (j % 9)).padStart(2, '0');
      const startTime = `${hour}:00`;
      const ref = adminDb.collection('agendaItems').doc(`scale_ag_${j}`);
      batch.set(ref, {
        id: ref.id,
        kind: 'sales',
        ownerId,
        ownerName: `Sales ${ownerId}`,
        date: dateStr,
        startTime,
        startAtUtcMs: istToUtcDate(dateStr, startTime).getTime(),
        startAtUtc: istToUtcDate(dateStr, startTime),
        durationMinutes: 30,
        type: 'Call',
        location: 'Pune',
        notes: '',
        state: j % 5 === 0 ? 'Done' : 'Pending',
        outcome: j % 5 === 0 ? 'Completed' : null,
        completedAtMs: null,
        leadId: `scale_lead_${j % 2000}`,
        leadBusinessName: `Scale Business ${j % 2000}`,
        leadContactMobile: `98000${String(j % 2000).padStart(5, '0')}`,
        leadStatus: 'New',
        createdBy: ownerId,
        createdByName: `Sales ${ownerId}`,
        createdByAdmin: false,
        updatedBy: ownerId,
        updatedByName: `Sales ${ownerId}`,
        updatedByAdmin: false,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      });
    }
    await batch.commit();
  }
  console.log('Seed complete.');

  const t0 = Date.now();
  const leadsRes = await adminDb
    .collection('leads')
    .where('ownerId', '==', 'scale_sales_1')
    .orderBy('leadDate', 'desc')
    .limit(50)
    .get();
  const tLeads = Date.now() - t0;

  const t1 = Date.now();
  const agendaRes = await adminDb
    .collection('agendaItems')
    .where('ownerId', '==', 'scale_sales_1')
    .where('date', '==', today)
    .orderBy('startTime', 'asc')
    .get();
  const tAgenda = Date.now() - t1;

  console.log(
    `Scale query timings: My Leads (${leadsRes.size} rows / 2000 total) = ${tLeads} ms; My Agenda (${agendaRes.size} rows / 10000 total) = ${tAgenda} ms`,
  );
}

seedScale().catch((err) => {
  console.error(err);
  process.exit(1);
});
