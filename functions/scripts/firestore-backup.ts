/**
 * Firestore backup / restore / verify for the database relocation (nam5 -> asia-south1).
 *
 *   npx tsx scripts/firestore-backup.ts export <file.json>   dump every document (all collections, all depths)
 *   npx tsx scripts/firestore-backup.ts import <file.json>   write every document back (refuses a non-empty database)
 *   npx tsx scripts/firestore-backup.ts verify <file.json>   compare the live database with the file, doc by doc
 *   npx tsx scripts/firestore-backup.ts count                 per-collection document counts of the live database
 *
 * Credentials: Application Default Credentials (`gcloud auth application-default login`) and
 * GCLOUD_PROJECT, or the emulator via FIRESTORE_EMULATOR_HOST.
 *
 * Values are stored type-tagged so Timestamps, GeoPoints, references and bytes round-trip exactly.
 */
import { createHash } from 'crypto';
import { readFileSync, writeFileSync } from 'fs';
import { initializeApp } from 'firebase-admin/app';
import {
  DocumentReference,
  GeoPoint,
  Timestamp,
  getFirestore,
  type Firestore,
} from 'firebase-admin/firestore';

type Tagged =
  | null
  | boolean
  | number
  | string
  | Tagged[]
  | { $map: Record<string, Tagged> }
  | { $ts: [number, number] }
  | { $geo: [number, number] }
  | { $ref: string }
  | { $bytes: string };

interface BackupFile {
  projectId: string;
  exportedAt: string;
  docCount: number;
  checksum: string;
  docs: Record<string, Record<string, Tagged>>;
}

function encode(v: unknown): Tagged {
  if (v === null || v === undefined) return null;
  if (typeof v === 'boolean' || typeof v === 'number' || typeof v === 'string') return v;
  if (Array.isArray(v)) return v.map(encode);
  if (v instanceof Timestamp) return { $ts: [v.seconds, v.nanoseconds] };
  if (v instanceof GeoPoint) return { $geo: [v.latitude, v.longitude] };
  if (v instanceof DocumentReference) return { $ref: v.path };
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) return { $bytes: Buffer.from(v).toString('base64') };
  if (typeof v === 'object') {
    const out: Record<string, Tagged> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = encode(val);
    return { $map: out };
  }
  throw new Error(`Unsupported value type: ${typeof v}`);
}

function decode(t: Tagged, db: Firestore): unknown {
  if (t === null || typeof t !== 'object') return t;
  if (Array.isArray(t)) return t.map((x) => decode(x, db));
  if ('$ts' in t) return new Timestamp(t.$ts[0], t.$ts[1]);
  if ('$geo' in t) return new GeoPoint(t.$geo[0], t.$geo[1]);
  if ('$ref' in t) return db.doc(t.$ref);
  if ('$bytes' in t) return Buffer.from(t.$bytes, 'base64');
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(t.$map)) out[k] = decode(val, db);
  return out;
}

const stable = (x: unknown): string =>
  JSON.stringify(x, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]]))
      : v,
  );

function checksum(docs: BackupFile['docs']): string {
  const h = createHash('sha256');
  for (const path of Object.keys(docs).sort()) h.update(path + '\n' + stable(docs[path]) + '\n');
  return h.digest('hex');
}

/** Every document path -> encoded fields, including documents nested under any depth of subcollections. */
async function dumpAll(db: Firestore): Promise<BackupFile['docs']> {
  const docs: BackupFile['docs'] = {};
  const walkCollections = async (cols: FirebaseFirestore.CollectionReference[]) => {
    for (const col of cols) {
      // listDocuments also returns "missing" parents that only hold subcollections.
      const refs = await col.listDocuments();
      const snaps = refs.length ? await db.getAll(...refs) : [];
      for (const snap of snaps) {
        if (snap.exists) {
          const data = snap.data() ?? {};
          const enc: Record<string, Tagged> = {};
          for (const [k, v] of Object.entries(data)) enc[k] = encode(v);
          docs[snap.ref.path] = enc;
        }
        await walkCollections(await snap.ref.listCollections());
      }
    }
  };
  await walkCollections(await db.listCollections());
  return docs;
}

function countsByCollection(paths: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const p of paths) {
    const parts = p.split('/');
    // Collection "shape": leads/{id}/history/{id} -> leads/*/history
    const shape = parts.filter((_, i) => i % 2 === 0).join('/*/');
    counts[shape] = (counts[shape] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).sort());
}

async function main() {
  const [cmd, file] = process.argv.slice(2);
  initializeApp();
  const db = getFirestore();
  const projectId = process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT ?? '(unknown)';

  if (cmd === 'count') {
    const docs = await dumpAll(db);
    console.log(JSON.stringify({ projectId, total: Object.keys(docs).length, ...countsByCollection(Object.keys(docs)) }, null, 2));
    return;
  }

  if (!file) throw new Error('Give a backup file path');

  if (cmd === 'export') {
    const docs = await dumpAll(db);
    const backup: BackupFile = {
      projectId,
      exportedAt: new Date().toISOString(),
      docCount: Object.keys(docs).length,
      checksum: checksum(docs),
      docs,
    };
    writeFileSync(file, JSON.stringify(backup));
    // Re-read the file to prove it is complete and parseable before anyone relies on it.
    const reread = JSON.parse(readFileSync(file, 'utf8')) as BackupFile;
    if (checksum(reread.docs) !== backup.checksum) throw new Error('Written file does not match export');
    console.log(JSON.stringify({ file, docCount: backup.docCount, checksum: backup.checksum, ...countsByCollection(Object.keys(docs)) }, null, 2));
    return;
  }

  const backup = JSON.parse(readFileSync(file, 'utf8')) as BackupFile;
  if (checksum(backup.docs) !== backup.checksum) throw new Error('Backup file checksum mismatch');

  if (cmd === 'import') {
    const existing = await db.listCollections();
    if (existing.length > 0 && process.env.ALLOW_NON_EMPTY !== 'true') {
      throw new Error(`Target database is not empty (${existing.map((c) => c.id).join(', ')}); refusing to import`);
    }
    const writer = db.bulkWriter();
    for (const [path, fields] of Object.entries(backup.docs)) {
      const data: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(fields)) data[k] = decode(v, db);
      void writer.set(db.doc(path), data);
    }
    await writer.close();
    console.log(`Imported ${backup.docCount} documents`);
    return;
  }

  if (cmd === 'verify') {
    const live = await dumpAll(db);
    const missing = Object.keys(backup.docs).filter((p) => !(p in live));
    const extra = Object.keys(live).filter((p) => !(p in backup.docs));
    const changed = Object.keys(backup.docs).filter((p) => p in live && stable(live[p]) !== stable(backup.docs[p]));
    const ok = missing.length === 0 && extra.length === 0 && changed.length === 0;
    console.log(JSON.stringify({ ok, backupDocs: backup.docCount, liveDocs: Object.keys(live).length, missing: missing.slice(0, 20), extra: extra.slice(0, 20), changed: changed.slice(0, 20) }, null, 2));
    if (!ok) process.exitCode = 1;
    return;
  }

  throw new Error(`Unknown command: ${cmd}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
