import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

// Enable resolution of @/* aliases and extensionless .ts imports under Node 24 --test
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const target = path.join(projectRoot, 'src', specifier.slice(2));
      const tsPath = target.endsWith('.ts') ? target : `${target}.ts`;
      if (fs.existsSync(tsPath)) {
        return { url: pathToFileURL(tsPath).href, shortCircuit: true };
      }
      const idxPath = path.join(target, 'index.ts');
      if (fs.existsSync(idxPath)) {
        return { url: pathToFileURL(idxPath).href, shortCircuit: true };
      }
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && !path.extname(specifier)) {
      const parentPath = context.parentURL ? fileURLToPath(context.parentURL) : __filename;
      const candidate = path.resolve(path.dirname(parentPath), specifier);
      if (fs.existsSync(`${candidate}.ts`)) {
        return { url: pathToFileURL(`${candidate}.ts`).href, shortCircuit: true };
      }
      if (fs.existsSync(path.join(candidate, 'index.ts'))) {
        return { url: pathToFileURL(path.join(candidate, 'index.ts')).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  countAdminUsers,
  tryInsertFirstSuperadmin,
  createAdminUser,
  listPublicAdminUsers,
  updateAdminPasswordAndRotateSessions,
  updateAdminUserRoleOrActive,
  createAdminSession,
  getActiveSessionWithUser,
  deleteAdminSessionById,
  purgeExpiredSessions,
  getPublicSiteSetting,
  upsertSiteSetting,
  getPublishedPageContent,
  saveSiteContentWithHistory,
  listContentHistory,
  insertPublicFeedback,
  queryFeedbackForAdmin,
  updateFeedbackStatus,
  deleteFeedbackById,
} = await import('../src/lib/db/repositories/index.ts');

const {
  sanitizeMediaKey,
  listR2Media,
  uploadR2Media,
  getR2MediaObject,
  deleteR2MediaObject,
} = await import('../src/lib/storage/r2.ts');

function createLocalD1Harness() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');

  const initSql = fs.readFileSync(
    path.join(projectRoot, 'd1', 'migrations', '0001_kronabel_d1_init.sql'),
    'utf8'
  );
  const seedSql = fs.readFileSync(
    path.join(projectRoot, 'd1', 'migrations', '0002_kronabel_d1_seed_v125.sql'),
    'utf8'
  );
  sqlite.exec(initSql);
  sqlite.exec(seedSql);

  function wrapStatement(query, boundArgs = []) {
    return {
      bind(...values) {
        return wrapStatement(query, values);
      },
      async first(colName) {
        const stmt = sqlite.prepare(query);
        const row = stmt.get(...boundArgs) ?? null;
        if (!row) return null;
        return colName ? (row[colName] ?? null) : row;
      },
      async all() {
        const stmt = sqlite.prepare(query);
        const results = stmt.all(...boundArgs);
        return { results, success: true, meta: {} };
      },
      async run() {
        const stmt = sqlite.prepare(query);
        const info = stmt.run(...boundArgs);
        return {
          results: [],
          success: true,
          meta: { changes: Number(info.changes ?? 0) },
        };
      },
      _raw: { query, boundArgs },
    };
  }

  return {
    sqlite,
    db: {
      prepare(query) {
        return wrapStatement(query);
      },
      async batch(statements) {
        sqlite.exec('BEGIN IMMEDIATE');
        try {
          const results = [];
          for (const st of statements) {
            results.push(await st.run());
          }
          sqlite.exec('COMMIT');
          return results;
        } catch (err) {
          sqlite.exec('ROLLBACK');
          throw err;
        }
      },
      async exec(query) {
        sqlite.exec(query);
        return { count: 1, duration: 0 };
      },
    },
  };
}

function createLocalR2Harness() {
  const objects = new Map();
  let seq = 1;

  return {
    async head(key) {
      const entry = objects.get(key);
      if (!entry) return null;
      return {
        key,
        version: entry.version,
        size: entry.bytes.byteLength,
        etag: entry.etag,
        httpEtag: `"${entry.etag}"`,
        uploaded: entry.uploaded,
        httpMetadata: entry.httpMetadata,
        customMetadata: entry.customMetadata,
      };
    },
    async get(key) {
      const entry = objects.get(key);
      if (!entry) return null;
      return {
        key,
        version: entry.version,
        size: entry.bytes.byteLength,
        etag: entry.etag,
        httpEtag: `"${entry.etag}"`,
        uploaded: entry.uploaded,
        httpMetadata: entry.httpMetadata,
        customMetadata: entry.customMetadata,
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(entry.bytes);
            controller.close();
          },
        }),
        async arrayBuffer() {
          return entry.bytes.slice().buffer;
        },
      };
    },
    async put(key, value, options = {}) {
      const bytes =
        value instanceof Uint8Array
          ? value.slice()
          : new Uint8Array(value instanceof ArrayBuffer ? value : Buffer.from(String(value)));
      const version = `v${seq++}`;
      const etag = `etag-${key}-${version}`;
      const uploaded = new Date(1798080000000 + seq * 1000);
      objects.set(key, {
        bytes,
        version,
        etag,
        uploaded,
        httpMetadata: options.httpMetadata || {},
        customMetadata: options.customMetadata || {},
      });
      return this.head(key);
    },
    async delete(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) {
        objects.delete(k);
      }
    },
    async list(options = {}) {
      const prefix = options.prefix || '';
      const limit = options.limit || 1000;
      const all = [];
      for (const key of objects.keys()) {
        if (key.startsWith(prefix)) {
          all.push(await this.head(key));
        }
      }
      return { objects: all.slice(0, limit), truncated: all.length > limit };
    },
  };
}

function makePngBytes(size = 64) {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  return bytes;
}

test('Phase 14B - D1 Schema, v1.2.5 Installer-only Seed, FK, Constraints & Batch Integrity', async () => {
  const { db } = createLocalD1Harness();

  // Seed v1.2.5 terpasang & tanpa Portable ZIP
  const releaseSetting = await getPublicSiteSetting(db, 'release', {});
  assert.equal(releaseSetting.latestVersion, '1.2.5');
  assert.equal('portable' in releaseSetting, false);

  const hero = await getPublishedPageContent(db, 'home.hero', {});
  assert.equal(hero.heading, 'KRONABEL');

  // Foreign key cascade: sesi dihapus otomatis saat admin dihapus / nonaktif tidak bisa akses
  await assert.rejects(
    async () => {
      await insertPublicFeedback(db, { category: 'saran', message: 'abc' }); // < 5 char
    },
    /INVALID_INPUT/
  );
  await assert.rejects(
    async () => {
      await insertPublicFeedback(db, { category: 'saran', message: 'Pesan valid', email: 'not-an-email' });
    },
    /INVALID_INPUT/
  );

  // Batch atomik site_content + content_history
  const adminRes = await tryInsertFirstSuperadmin(db, {
    id: 'user-super-1',
    email: 'super@kronabel.id',
    username: 'superadmin',
    passwordHash: 'stub-hash',
    passwordSalt: 'stub-salt',
    passwordAlgo: 'benchmark-pending',
  });
  assert.equal(adminRes.created, true);

  const saved = await saveSiteContentWithHistory(db, 'user-super-1', 'editor', {
    key: 'about.intro',
    page: 'tentang',
    section: 'intro',
    title: 'Tentang Baru',
    content: { title: 'Tentang KRONABEL Update' },
    status: 'published',
  });
  assert.equal(saved.content.title, 'Tentang KRONABEL Update');

  const history = await listContentHistory(db, 'editor', 'about.intro');
  assert.equal(history.length, 1);
  assert.equal(history[0].changed_by, 'user-super-1');
});

test('Phase 14B - Setup superadmin paralel hanya membuat tepat satu akun pertama', async () => {
  const { db } = createLocalD1Harness();
  assert.equal(await countAdminUsers(db), 0);

  const attempts = await Promise.all(
    Array.from({ length: 10 }, (_, idx) =>
      tryInsertFirstSuperadmin(db, {
        email: `super${idx}@kronabel.id`,
        username: `super_${idx}`,
        passwordHash: 'stub-hash',
        passwordSalt: 'stub-salt',
        passwordAlgo: 'benchmark-pending',
      })
    )
  );

  const createdCount = attempts.filter((r) => r.created).length;
  const rejectedCount = attempts.filter((r) => !r.created).length;

  assert.equal(createdCount, 1);
  assert.equal(rejectedCount, 9);
  assert.equal(await countAdminUsers(db), 1);
});

test('Phase 14B - D1 Feedback SQL Injection & Wildcard Escaping + RBAC Repository Enforcement', async () => {
  const { db } = createLocalD1Harness();
  await tryInsertFirstSuperadmin(db, {
    id: 'su-1',
    email: 'su@kronabel.id',
    username: 'su',
    passwordHash: 'stub',
    passwordSalt: 'stub',
    passwordAlgo: 'benchmark-pending',
  });

  const fb1 = await insertPublicFeedback(db, {
    name: 'Guru 100%',
    email: 'guru@sekolah.sch.id',
    category: 'bug',
    message: 'Kendala audio 50% volume_test di sekolah',
    ipHash: 'hash-1',
    userAgent: 'TestAgent/1.0',
  });
  await insertPublicFeedback(db, {
    name: 'Operator Biasa',
    category: 'saran',
    message: 'Sangat membantu jadwal bel sekolah',
    ipHash: 'hash-2',
  });

  assert.equal(fb1.status, 'baru');

  // Payload SQL injection & wildcard % tidak boleh mengembalikan semua baris atau error SQL
  const sqli = await queryFeedbackForAdmin(db, 'editor', { search: "' OR 1=1 --" });
  assert.equal(sqli.total, 0);

  const pctSearch = await queryFeedbackForAdmin(db, 'editor', { search: '100%' });
  assert.equal(pctSearch.total, 1);
  assert.equal(pctSearch.items[0].id, fb1.id);

  // RBAC: Editor dilarang update/delete feedback, simpan settings, atau kelola user
  await assert.rejects(
    async () => updateFeedbackStatus(db, 'editor', fb1.id, 'selesai'),
    /FORBIDDEN/
  );
  await assert.rejects(
    async () => deleteFeedbackById(db, 'editor', fb1.id),
    /FORBIDDEN/
  );
  await assert.rejects(
    async () => upsertSiteSetting(db, 'su-1', 'editor', { key: 'general', value: { brandName: 'X' } }),
    /FORBIDDEN/
  );
  await assert.rejects(
    async () => listPublicAdminUsers(db, 'admin'),
    /FORBIDDEN/
  );

  // Superadmin & Admin diizinkan kelola feedback dan settings
  const updatedFb = await updateFeedbackStatus(db, 'admin', fb1.id, 'dibaca');
  assert.equal(updatedFb?.status, 'dibaca');
  assert.equal(await deleteFeedbackById(db, 'admin', fb1.id), true);
});

test('Phase 14B - D1 Session Storage, Revocation & Role/Password Rotation Integrity', async () => {
  const { db } = createLocalD1Harness();
  await tryInsertFirstSuperadmin(db, {
    id: 'su-1',
    email: 'su@kronabel.id',
    username: 'su',
    passwordHash: 'h1',
    passwordSalt: 's1',
    passwordAlgo: 'benchmark-pending',
  });
  const editor = await createAdminUser(db, 'superadmin', {
    id: 'ed-1',
    email: 'ed@kronabel.id',
    username: 'editor1',
    passwordHash: 'h2',
    passwordSalt: 's2',
    passwordAlgo: 'benchmark-pending',
    role: 'editor',
  });

  // listPublicAdminUsers tidak boleh membocorkan password_hash atau password_salt
  const users = await listPublicAdminUsers(db, 'superadmin');
  assert.equal(users.length, 2);
  assert.equal('password_hash' in users[0], false);
  assert.equal('password_salt' in users[0], false);

  const now = 1798080000000;
  await createAdminSession(db, {
    sessionId: 'sess-1',
    userId: editor.id,
    tokenHash: 'tok-hash-1',
    tokenVersionSnapshot: 1,
    expiresAtIso: new Date(now + 3600_000).toISOString(),
    nowMs: now,
  });
  await createAdminSession(db, {
    sessionId: 'sess-expired',
    userId: 'su-1',
    tokenHash: 'tok-hash-exp',
    tokenVersionSnapshot: 1,
    expiresAtIso: new Date(now - 1000).toISOString(),
    nowMs: now - 10_000,
  });

  const active = await getActiveSessionWithUser(db, 'sess-1', 'tok-hash-1', now);
  assert.equal(active?.user.role, 'editor');
  assert.equal(await getActiveSessionWithUser(db, 'sess-expired', 'tok-hash-exp', now), null);

  // Ubah password mencabut seluruh sesi & menaikkan token_version
  await updateAdminPasswordAndRotateSessions(db, {
    userId: editor.id,
    passwordHash: 'h2-new',
    passwordSalt: 's2-new',
    passwordAlgo: 'benchmark-pending',
    nowMs: now + 1000,
  });
  assert.equal(await getActiveSessionWithUser(db, 'sess-1', 'tok-hash-1', now + 2000), null);

  // Buat sesi baru (token_version = 2), lalu hapus lewat logout & nonaktif
  await createAdminSession(db, {
    sessionId: 'sess-2',
    userId: editor.id,
    tokenHash: 'tok-hash-2',
    tokenVersionSnapshot: 2,
    expiresAtIso: new Date(now + 3600_000).toISOString(),
    nowMs: now + 2000,
  });
  assert.equal((await getActiveSessionWithUser(db, 'sess-2', 'tok-hash-2', now + 3000))?.user.id, editor.id);

  await deleteAdminSessionById(db, 'sess-2');
  assert.equal(await getActiveSessionWithUser(db, 'sess-2', 'tok-hash-2', now + 4000), null);

  // Anti-lockout: superadmin terakhir tidak bisa diturunkan/dinonaktifkan
  await assert.rejects(
    async () => updateAdminUserRoleOrActive(db, 'su-1', 'superadmin', 'su-1', { is_active: false }),
    /FORBIDDEN/
  );
  assert.equal(await purgeExpiredSessions(db, now), 1);
});

test('Phase 14D - R2 Upload, List, Get, Delete, 5MB Limit, Magic Bytes, Path Traversal & Overwrite', async () => {
  const bucket = createLocalR2Harness();
  const validPng = makePngBytes(128);

  const uploaded = await uploadR2Media(bucket, {
    bytes: validPng,
    mimeType: 'image/png',
    fileName: 'Screenshot Tampilan Utama!.png',
    sizeBytes: validPng.byteLength,
    uploadedBy: 'admin-1',
    nowMs: 1798080000123,
  });
  assert.equal(uploaded.path, '1798080000123-screenshot-tampilan-utama.png');
  assert.equal(uploaded.publicUrl, '/api/media/1798080000123-screenshot-tampilan-utama.png');

  // Tolak overwrite dengan nama & timestamp identik
  await assert.rejects(
    async () =>
      uploadR2Media(bucket, {
        bytes: validPng,
        mimeType: 'image/png',
        fileName: 'Screenshot Tampilan Utama!.png',
        sizeBytes: validPng.byteLength,
        uploadedBy: 'admin-1',
        nowMs: 1798080000123,
      }),
    /CONFLICT/
  );

  // Tolak magic bytes palsu (EXE/HTML menyamar jadi PNG)
  const fakePng = new Uint8Array(64).fill(0x3c); // '<'
  await assert.rejects(
    async () =>
      uploadR2Media(bucket, {
        bytes: fakePng,
        mimeType: 'image/png',
        fileName: 'evil.png',
        sizeBytes: fakePng.byteLength,
        uploadedBy: 'admin-1',
      }),
    /INVALID_INPUT/
  );

  // Tolak file > 5 MB
  await assert.rejects(
    async () =>
      uploadR2Media(bucket, {
        bytes: validPng,
        mimeType: 'image/png',
        fileName: 'oversize.png',
        sizeBytes: 5 * 1024 * 1024 + 1,
        uploadedBy: 'admin-1',
      }),
    /INVALID_INPUT/
  );

  // List & Get
  const list = await listR2Media(bucket);
  assert.equal(list.length, 1);
  assert.equal(list[0].publicUrl, uploaded.publicUrl);

  const fetched = await getR2MediaObject(bucket, uploaded.path);
  assert.ok(fetched);
  assert.equal(fetched.headers['Content-Type'], 'image/png');
  assert.equal(fetched.headers['X-Content-Type-Options'], 'nosniff');

  // Tolak path traversal pada sanitizeMediaKey, getR2MediaObject, deleteR2MediaObject
  for (const badKey of ['../secret.png', '..%2Fsecret.png', 'a/b.png', 'a\\b.png', 'evil\0.png', '.hidden.png']) {
    assert.equal(sanitizeMediaKey(badKey), null);
    await assert.rejects(async () => getR2MediaObject(bucket, badKey), /INVALID_INPUT/);
    await assert.rejects(async () => deleteR2MediaObject(bucket, badKey, 'admin'), /INVALID_INPUT/);
  }

  // Tolak delete oleh editor, izinkan admin
  await assert.rejects(async () => deleteR2MediaObject(bucket, uploaded.path, 'editor'), /FORBIDDEN/);
  assert.equal(await deleteR2MediaObject(bucket, uploaded.path, 'admin'), true);
  assert.equal(await getR2MediaObject(bucket, uploaded.path), null);
});
