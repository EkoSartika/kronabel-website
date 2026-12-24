import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/server") {
      return {
        url: pathToFileURL(path.join(projectRoot, "node_modules/next/server.js")).href,
        shortCircuit: true,
      };
    }
    if (specifier.startsWith("@/")) {
      const target = path.join(projectRoot, "src", specifier.slice(2));
      const tsPath = target.endsWith(".ts") ? target : `${target}.ts`;
      if (fs.existsSync(tsPath)) {
        return { url: pathToFileURL(tsPath).href, shortCircuit: true };
      }
      const idxPath = path.join(target, "index.ts");
      if (fs.existsSync(idxPath)) {
        return { url: pathToFileURL(idxPath).href, shortCircuit: true };
      }
    }
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && !path.extname(specifier)) {
      const parentPath = context.parentURL ? fileURLToPath(context.parentURL) : __filename;
      const candidate = path.resolve(path.dirname(parentPath), specifier);
      if (fs.existsSync(`${candidate}.ts`)) {
        return { url: pathToFileURL(`${candidate}.ts`).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  buildFeedbackDryRunPlan,
  buildFeedbackInsertSql,
  buildTargetedRollbackSql,
  computeSha256Hex,
  executeFeedbackImportOnD1,
  parseFeedbackExportContent,
  readD1FeedbackSnapshot,
  reconcileFeedbackMigration,
  validateAndNormalizeFeedbackExport,
} = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/db/feedback-migration.ts")).href
);
const { insertPublicFeedback } = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/db/repositories/feedback.ts")).href
);

function createEphemeralD1Database() {
  const sqlite = new DatabaseSync(":memory:");
  const migrationSql = fs.readFileSync(
    path.join(projectRoot, "d1/migrations/0001_kronabel_d1_init.sql"),
    "utf8"
  );
  sqlite.exec(migrationSql);

  const makeStatement = (sql, bound = []) => ({
    sql,
    bound,
    bind(...args) {
      return makeStatement(sql, args);
    },
    async first() {
      const stmt = sqlite.prepare(sql);
      return stmt.get(...bound) ?? null;
    },
    async all() {
      const stmt = sqlite.prepare(sql);
      return {
        results: stmt.all(...bound),
        success: true,
        meta: {},
      };
    },
    async run() {
      const stmt = sqlite.prepare(sql);
      const info = stmt.run(...bound);
      return {
        success: true,
        meta: {
          changes: Number(info.changes ?? 0),
          last_row_id: Number(info.lastInsertRowid ?? 0),
        },
      };
    },
  });

  return {
    sqlite,
    prepare(sql) {
      return makeStatement(sql);
    },
    async batch(statements) {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const results = [];
        for (const stmt of statements) {
          results.push(await stmt.run());
        }
        sqlite.exec("COMMIT");
        return results;
      } catch (err) {
        sqlite.exec("ROLLBACK");
        throw err;
      }
    },
    async exec(sql) {
      sqlite.exec(sql);
    },
  };
}

test("Phase 15 Feedback Migration - Parse JSON envelope & CSV (quoted newlines, BOM) dan verifikasi checksum", () => {
  const sampleRows = [
    {
      id: "550E8400-E29B-41D4-A716-446655440001",
      name: "  Kepala Sekolah  ",
      email: "kepsek@sman1.sch.id",
      category: "SARAN",
      message: "Tolong tambahkan dukungan audio jadwal ujian.",
      status: "selesai",
      ip_hash: "a".repeat(64),
      user_agent: "Mozilla/5.0",
      created_at: "2026-11-01 08:15:30.123456+07",
      updated_at: "2026-11-02T01:00:00.000Z",
    },
  ];

  const envelopeText = JSON.stringify({
    schema_version: 1,
    row_count: 1,
    rows: sampleRows,
  });
  const sha = computeSha256Hex(envelopeText);
  const parsedJson = parseFeedbackExportContent(envelopeText, {
    formatHint: "json",
    expectedSha256: sha,
  });
  assert.equal(parsedJson.format, "json-envelope");
  assert.equal(parsedJson.checksumMismatch, false);
  assert.equal(parsedJson.rowCountMismatch, false);

  const validated = validateAndNormalizeFeedbackExport(parsedJson);
  assert.equal(validated.invalidIssues.length, 0);
  assert.equal(validated.validRows.length, 1);
  assert.equal(validated.validRows[0].id, "550e8400-e29b-41d4-a716-446655440001");
  assert.equal(validated.validRows[0].category, "saran");
  assert.equal(validated.validRows[0].status, "selesai");
  assert.equal(validated.validRows[0].created_at, "2026-11-01T01:15:30.123Z");

  const csvText =
    '\uFEFFid,name,email,category,message,status,ip_hash,user_agent,created_at,updated_at\r\n' +
    '550e8400-e29b-41d4-a716-446655440002,"Operator ""Bel""",,bug,"Baris satu,\nBaris dua dengan koma",dibaca,,,2026-11-03T10:00:00+00:00,2026-11-03T10:05:00+00:00\r\n';
  const parsedCsv = parseFeedbackExportContent(csvText, { formatHint: "csv" });
  const validatedCsv = validateAndNormalizeFeedbackExport(parsedCsv);
  assert.equal(validatedCsv.invalidIssues.length, 0);
  assert.equal(validatedCsv.validRows.length, 1);
  assert.equal(validatedCsv.validRows[0].name, 'Operator "Bel"');
  assert.equal(validatedCsv.validRows[0].email, null);
  assert.equal(validatedCsv.validRows[0].status, "dibaca");
  assert.match(validatedCsv.validRows[0].message, /Baris satu,\nBaris dua/);
});

test("Phase 15 Feedback Migration - Menolak field invalid, duplikasi ID sumber, dan checksum/row_count tidak cocok tanpa bocor PII", () => {
  const badPayload = JSON.stringify({
    row_count: 99,
    rows: [
      {
        id: "not-a-uuid",
        name: "Budi",
        email: "email-salah",
        category: "invalid-cat",
        message: "abc",
        status: "admin-hacked",
        ip_hash: "x".repeat(65),
        user_agent: "y".repeat(201),
        created_at: "bukan-tanggal",
        updated_at: "bukan-tanggal",
      },
      {
        id: "550e8400-e29b-41d4-a716-446655440010",
        name: null,
        email: null,
        category: "fitur",
        message: "Pertama dengan ID duplikat.",
        status: "baru",
        ip_hash: null,
        user_agent: null,
        created_at: "2026-11-04T00:00:00.000Z",
        updated_at: "2026-11-04T00:00:00.000Z",
      },
      {
        id: "550E8400-E29B-41D4-A716-446655440010",
        name: null,
        email: null,
        category: "fitur",
        message: "Kedua dengan ID sama persis.",
        status: "diproses",
        ip_hash: null,
        user_agent: null,
        created_at: "2026-11-04T00:00:00.000Z",
        updated_at: "2026-11-04T00:00:00.000Z",
      },
    ],
  });

  const parsed = parseFeedbackExportContent(badPayload, {
    expectedSha256: "0000000000000000000000000000000000000000000000000000000000000000",
  });
  const validated = validateAndNormalizeFeedbackExport(parsed);

  assert.equal(validated.checksumMismatch, true);
  assert.equal(validated.rowCountMismatch, true);
  assert.equal(validated.invalidIssues.length, 9);
  assert.deepEqual(validated.duplicateSourceIds, ["550e8400-e29b-41d4-a716-446655440010"]);
  assert.equal(
    JSON.stringify(validated.invalidIssues).includes("email-salah"),
    false,
    "Laporan isu tidak boleh membocorkan nilai PII"
  );
});

test("Phase 15 Feedback Migration - Dry-run, impor idempotent ON CONFLICT DO NOTHING, rekonsiliasi, dan rollback selektif pada D1 SQLite", async () => {
  const db = createEphemeralD1Database();

  // Pra-isi 1 data eksisting yang statusnya sudah diubah ke 'selesai' oleh admin,
  // ditambah 1 masukan lain agar simulasi target non-kosong berjalan realistis.
  const existingOverlapId = "550e8400-e29b-41d4-a716-446655440100";
  const preExistingUniqueId = "550e8400-e29b-41d4-a716-446655440199";
  await db
    .prepare(
      `INSERT INTO feedback (id, name, email, category, message, status, created_at, updated_at)
       VALUES (?, 'Pengguna Lama', 'lama@sekolah.sch.id', 'bug', 'Versi terbaru sudah selesai diperbaiki di D1.', 'selesai', '2026-12-01T00:00:00.000Z', '2026-12-10T00:00:00.000Z')`
    )
    .bind(existingOverlapId)
    .run();
  await insertPublicFeedback(db, {
    id: preExistingUniqueId,
    category: "lainnya",
    message: "Feedback eksisting yang tidak ada di export.",
    nowMs: Date.parse("2026-12-20T05:00:00.000Z"),
  });

  const exportRows = [
    {
      id: existingOverlapId.toUpperCase(),
      name: "Timpa Palsu",
      email: "timpa@contoh.id",
      category: "bug",
      message: "Versi lama dari Supabase tidak boleh menimpa status selesai di D1.",
      status: "baru",
      ip_hash: null,
      user_agent: null,
      created_at: "2026-12-01T00:00:00.000Z",
      updated_at: "2026-12-01T00:00:00.000Z",
    },
    {
      id: "550e8400-e29b-41d4-a716-446655440101",
      name: "Guru Piket",
      email: "piket@smp2.sch.id",
      category: "fitur",
      message: "Mohon fitur jadwal ujian khusus hari Jumat.",
      status: "dibaca",
      ip_hash: null,
      user_agent: "Chrome/130",
      created_at: "2026-11-10T02:00:00+00:00",
      updated_at: "2026-11-11T04:00:00+00:00",
    },
    {
      id: "550e8400-e29b-41d4-a716-446655440102",
      name: null,
      email: null,
      category: "kritik",
      message: "Tombol unduh perlu dibuat lebih jelas di ponsel.",
      status: "diproses",
      ip_hash: null,
      user_agent: null,
      created_at: "2026-11-12T08:00:00.500Z",
      updated_at: "2026-11-13T09:00:00.500Z",
    },
  ];

  const parsed = parseFeedbackExportContent(
    JSON.stringify({ row_count: 3, rows: exportRows })
  );
  const validated = validateAndNormalizeFeedbackExport(parsed);
  const beforeSnapshot = await readD1FeedbackSnapshot(db);
  const plan = buildFeedbackDryRunPlan(validated, beforeSnapshot);

  assert.equal(plan.canExecute, true);
  assert.equal(plan.targetBeforeTotal, 2);
  assert.equal(plan.wouldInsertRows.length, 2);
  assert.deepEqual(plan.wouldSkipExistingIds, [existingOverlapId]);
  assert.equal(plan.projectedAfterTotal, 4);

  const sqlDump = buildFeedbackInsertSql(plan.wouldInsertRows);
  assert.match(sqlDump, /ON CONFLICT\(id\) DO NOTHING;/);
  assert.doesNotMatch(sqlDump, /INSERT OR REPLACE|DO UPDATE/i);

  const exec1 = await executeFeedbackImportOnD1(db, plan, 1);
  assert.equal(exec1.executed, true);
  assert.equal(exec1.batchCount, 2);
  assert.deepEqual(exec1.insertedIds.sort(), [
    "550e8400-e29b-41d4-a716-446655440101",
    "550e8400-e29b-41d4-a716-446655440102",
  ]);

  const afterSnapshot = await readD1FeedbackSnapshot(db);
  const recon = reconcileFeedbackMigration(plan, afterSnapshot);
  assert.equal(recon.passed, true, recon.mismatches.join("; "));
  assert.equal(recon.actualTotal, 4);
  assert.equal(recon.actualUnreadCount, 1);

  // Verifikasi baris overlap tidak tertimpa sama sekali
  const overlapRow = await db
    .prepare("SELECT status, message FROM feedback WHERE id = ?")
    .bind(existingOverlapId)
    .first();
  assert.equal(overlapRow.status, "selesai");
  assert.equal(overlapRow.message, "Versi terbaru sudah selesai diperbaiki di D1.");

  // Verifikasi status historis baris impor dipertahankan
  const importedRead = await db
    .prepare("SELECT status, created_at FROM feedback WHERE id = ?")
    .bind("550e8400-e29b-41d4-a716-446655440101")
    .first();
  assert.equal(importedRead.status, "dibaca");
  assert.equal(importedRead.created_at, "2026-11-10T02:00:00.000Z");

  // Jalankan ulang dry-run -> 0 akan di-insert (100% idempotent)
  const rerunPlan = buildFeedbackDryRunPlan(validated, afterSnapshot);
  assert.equal(rerunPlan.wouldInsertRows.length, 0);
  assert.equal(rerunPlan.wouldSkipExistingIds.length, 3);
  const exec2 = await executeFeedbackImportOnD1(db, rerunPlan);
  assert.equal(exec2.insertedIds.length, 0);

  // Simulasikan ada feedback baru setelah impor, lalu uji rollback selektif
  const postImportNew = await insertPublicFeedback(db, {
    category: "saran",
    message: "Masukan baru sesudah proses impor.",
    nowMs: Date.parse("2026-12-24T16:00:00.000Z"),
  });

  const rollbackSql = buildTargetedRollbackSql(exec1.insertedIds);
  assert.match(rollbackSql, /^DELETE FROM feedback WHERE id IN /);
  await db.exec(rollbackSql);

  const afterRollback = await readD1FeedbackSnapshot(db);
  assert.equal(afterRollback.total, 3);
  assert.equal(afterRollback.ids.has(existingOverlapId), true);
  assert.equal(afterRollback.ids.has(preExistingUniqueId), true);
  assert.equal(afterRollback.ids.has(postImportNew.id), true);
  assert.equal(afterRollback.ids.has("550e8400-e29b-41d4-a716-446655440101"), false);
  assert.equal(afterRollback.ids.has("550e8400-e29b-41d4-a716-446655440102"), false);
});

test("Phase 15 Stage C & E - Kontrak POST /api/feedback D1 & pengujian 10 skenario endpoint lengkap", async () => {
  const routeCode = fs.readFileSync(
    path.join(projectRoot, "src/app/api/feedback/route.ts"),
    "utf8"
  );
  assert.match(routeCode, /resolveD1Database/);
  assert.match(routeCode, /insertPublicFeedback/);
  assert.match(routeCode, /await checkRateLimit\(/);
  assert.match(routeCode, /\.unavailable/);
  assert.match(routeCode, /Retry-After/);
  assert.match(routeCode, /honeypot/);
  assert.doesNotMatch(routeCode, /createAdminClient|@\/lib\/supabase/);

  const { POST } = await import(
    pathToFileURL(path.join(projectRoot, "src/app/api/feedback/route.ts")).href
  );
  const { queryFeedbackForAdmin } = await import(
    pathToFileURL(path.join(projectRoot, "src/lib/db/repositories/feedback.ts")).href
  );

  function createMockRateLimiterNamespace(limitMode = "normal") {
    const counters = new Map();
    return {
      idFromName(name) {
        return name;
      },
      get(id) {
        const bucket = String(id);
        return {
          async fetch(_url, init) {
            if (limitMode === "down") {
              return new Response(JSON.stringify({ error: "DO down" }), { status: 500 });
            }
            const parsed = JSON.parse(String(init?.body || "{}"));
            const limit = Number(parsed.limit ?? 5);
            const windowMs = Number(parsed.windowMs ?? 600000);
            const count = (counters.get(bucket) || 0) + 1;
            counters.set(bucket, count);
            const allowed = count <= limit;
            return new Response(
              JSON.stringify({
                allowed,
                remaining: Math.max(0, limit - count),
                retryAfterSeconds: allowed ? 0 : Math.ceil(windowMs / 1000),
              }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            );
          },
        };
      },
    };
  }

  const cfContextSym = Symbol.for("__cloudflare-context__");
  const prevCfContext = globalThis[cfContextSym];
  const prevSalt = process.env.RATE_LIMIT_SALT;
  const prevPlatform = process.env.TRUSTED_PROXY_PLATFORM;

  process.env.RATE_LIMIT_SALT = "test-feedback-salt-phase15";
  process.env.TRUSTED_PROXY_PLATFORM = "cloudflare";

  const makeReq = (body, ip = "203.0.113.10") =>
    new Request("https://preview.example/api/feedback", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": ip,
        "user-agent": "KronabelTestBrowser/1.0\u0007",
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });

  try {
    // 1) Pengiriman feedback valid -> tersimpan & terbaca kembali + tidak ada transaksi ganda
    const db = createEphemeralD1Database();
    globalThis[cfContextSym] = {
      env: { DB: db, RATE_LIMITER: createMockRateLimiterNamespace() },
    };

    const validRes = await POST(
      makeReq(
        {
          name: " Operator\tSekolah ",
          email: "operator@sman1.sch.id",
          category: "SARAN",
          message: "Tolong\u0000 pertahankan jadwal bel hari Jumat.\nTerima kasih.",
        },
        "198.51.100.1"
      )
    );
    assert.equal(validRes.status, 200);
    const validJson = await validRes.json();
    assert.equal(validJson.success, true);

    // 9 & 10) Data berhasil tersimpan & terbaca kembali via queryFeedbackForAdmin, tepat 1 baris (no duplicate tx)
    const adminView = await queryFeedbackForAdmin(db, "superadmin", {});
    assert.equal(adminView.total, 1);
    assert.equal(adminView.unreadCount, 1);
    assert.equal(adminView.items[0].category, "saran");
    assert.equal(adminView.items[0].status, "baru");
    assert.equal(adminView.items[0].name, "Operator Sekolah");
    assert.equal(adminView.items[0].email, "operator@sman1.sch.id");
    assert.equal(
      adminView.items[0].message,
      "Tolong pertahankan jadwal bel hari Jumat.\nTerima kasih."
    );
    assert.equal(adminView.items[0].user_agent, "KronabelTestBrowser/1.0");
    assert.ok(adminView.items[0].ip_hash && adminView.items[0].ip_hash.length === 32);

    // 2) Field wajib kosong (message kosong, category kosong, whitespace-only, payload non-object, JSON rusak)
    const invalidBodies = [
      { category: "saran", message: "" },
      { category: "saran", message: "     \n\t   " },
      { category: "", message: "Pesan cukup panjang untuk diuji." },
      {},
      "[]",
      "{bad json",
    ];
    for (let idx = 0; idx < invalidBodies.length; idx += 1) {
      const r = await POST(makeReq(invalidBodies[idx], `198.51.100.${20 + idx}`));
      assert.equal(r.status, 400);
    }

    // 3) Email & nama bertipe tidak valid (format email salah, > 100 char, serta name non-string)
    for (const badEmail of ["bukan-email", `${"a".repeat(95)}@test.id`]) {
      const r = await POST(
        makeReq(
          { category: "bug", email: badEmail, message: "Pesan valid untuk cek email." },
          "198.51.100.3"
        )
      );
      assert.equal(r.status, 400);
    }
    const badNameTypeRes = await POST(
      makeReq(
        { name: 12345, category: "bug", message: "Pesan valid untuk cek tipe nama." },
        "198.51.100.13"
      )
    );
    assert.equal(badNameTypeRes.status, 400);

    // 4) Kategori tidak dikenal
    const badCatRes = await POST(
      makeReq(
        { category: "promosi", message: "Kategori ini harus ditolak." },
        "198.51.100.4"
      )
    );
    assert.equal(badCatRes.status, 400);

    // 5) Pesan di bawah (< 5) dan di atas (> 3000) batas panjang
    const shortRes = await POST(
      makeReq({ category: "kritik", message: "abcd" }, "198.51.100.5")
    );
    assert.equal(shortRes.status, 400);

    const longRes = await POST(
      makeReq({ category: "kritik", message: "x".repeat(3001) }, "198.51.100.5")
    );
    assert.equal(longRes.status, 400);

    // 6) Honeypot terisi -> silent 200 tanpa menulis ke D1
    const countBeforeHoneypot = (await readD1FeedbackSnapshot(db)).total;
    const honeypotRes = await POST(
      makeReq(
        {
          category: "saran",
          message: "Bot spam mengisi honeypot.",
          honeypot: "https://spam.invalid",
        },
        "198.51.100.6"
      )
    );
    assert.equal(honeypotRes.status, 200);
    assert.equal((await readD1FeedbackSnapshot(db)).total, countBeforeHoneypot);

    // 7) Rate limit terlampaui -> percobaan ke-6 menghasilkan 429 + Retry-After, 0 write tambahan
    const rlNamespace = createMockRateLimiterNamespace();
    globalThis[cfContextSym] = { env: { DB: db, RATE_LIMITER: rlNamespace } };
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const okAttempt = await POST(
        makeReq(
          { category: "saran", message: `Uji rate limit valid percobaan ${attempt}.` },
          "198.51.100.7"
        )
      );
      assert.equal(okAttempt.status, 200);
    }
    const countBeforeBlocked = (await readD1FeedbackSnapshot(db)).total;
    const throttledRes = await POST(
      makeReq(
        { category: "saran", message: "Percobaan keenam harus ditolak 429." },
        "198.51.100.7"
      )
    );
    assert.equal(throttledRes.status, 429);
    assert.ok(Number(throttledRes.headers.get("Retry-After")) >= 1);
    assert.equal((await readD1FeedbackSnapshot(db)).total, countBeforeBlocked);

    // RateLimiterDO unavailable -> fail-closed 503 + Retry-After
    globalThis[cfContextSym] = {
      env: { DB: db, RATE_LIMITER: createMockRateLimiterNamespace("down") },
    };
    const rlDownRes = await POST(
      makeReq({ category: "saran", message: "Saat DO down harus 503." }, "198.51.100.8")
    );
    assert.equal(rlDownRes.status, 503);
    assert.ok(rlDownRes.headers.get("Retry-After"));

    // 8) Kegagalan D1: binding DB tidak ada (503) & error runtime SQLite (500), ZERO sukses palsu
    globalThis[cfContextSym] = {
      env: { RATE_LIMITER: createMockRateLimiterNamespace() },
    };
    const noDbRes = await POST(
      makeReq({ category: "saran", message: "DB tidak tersedia harus 503." }, "198.51.100.9")
    );
    assert.equal(noDbRes.status, 503);

    const failingDb = {
      prepare() {
        return {
          bind() {
            return {
              async run() {
                throw new Error("SIMULATED_D1_WRITE_FAILURE");
              },
            };
          },
        };
      },
    };
    globalThis[cfContextSym] = {
      env: { DB: failingDb, RATE_LIMITER: createMockRateLimiterNamespace() },
    };
    const dbErrRes = await POST(
      makeReq({ category: "saran", message: "Saat write D1 gagal tidak boleh 200." }, "198.51.100.10")
    );
    assert.equal(dbErrRes.status, 500);
    const dbErrBody = await dbErrRes.json();
    assert.notEqual(dbErrBody.success, true);

    // Total baris di db valid hanya 1 + 5 = 6, tidak ada duplikasi atau penulisan hantu
    assert.equal((await readD1FeedbackSnapshot(db)).total, 6);
  } finally {
    if (prevCfContext === undefined) {
      delete globalThis[cfContextSym];
    } else {
      globalThis[cfContextSym] = prevCfContext;
    }
    if (prevSalt === undefined) {
      delete process.env.RATE_LIMIT_SALT;
    } else {
      process.env.RATE_LIMIT_SALT = prevSalt;
    }
    if (prevPlatform === undefined) {
      delete process.env.TRUSTED_PROXY_PLATFORM;
    } else {
      process.env.TRUSTED_PROXY_PLATFORM = prevPlatform;
    }
  }
});
