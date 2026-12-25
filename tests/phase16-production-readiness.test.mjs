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

const { SITE_CONFIG } = await import(
  pathToFileURL(path.join(projectRoot, "src/config/site.ts")).href
);
const {
  buildProductionRollbackSql,
  executeProductionBundleOnD1,
  readProductionTableCounts,
  rewriteLegacyMediaUrlsInValue,
  validateProductionMigrationBundle,
} = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/db/production-migration.ts")).href
);
const { hasAdminPermission } = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/auth/d1-access-auth.ts")).href
);

function createSqliteD1() {
  const sqlite = new DatabaseSync(":memory:");
  const initSql = fs.readFileSync(
    path.join(projectRoot, "d1/migrations/0001_kronabel_d1_init.sql"),
    "utf8"
  );
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec(initSql);

  const makeStatement = (sql, bound = []) => ({
    bind(...args) {
      return makeStatement(sql, args);
    },
    async first() {
      return sqlite.prepare(sql).get(...bound) ?? null;
    },
    async all() {
      return { results: sqlite.prepare(sql).all(...bound), success: true, meta: {} };
    },
    async run() {
      const info = sqlite.prepare(sql).run(...bound);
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
        const res = [];
        for (const s of statements) res.push(await s.run());
        sqlite.exec("COMMIT");
        return res;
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

test("Phase 16 Tahap A - Canonical domain kronabel.my.id, /api/media/[filename], dan workflow guard fail-closed", async () => {
  assert.equal(SITE_CONFIG.siteUrl, "https://kronabel.my.id");

  const seedSql = fs.readFileSync(
    path.join(projectRoot, "d1/migrations/0002_kronabel_d1_seed_v125.sql"),
    "utf8"
  );
  assert.ok(seedSql.includes("https://kronabel.my.id"));
  assert.ok(!seedSql.includes("kronabel.vercel.app"));

  const prodWorkflow = fs.readFileSync(
    path.join(projectRoot, ".github/workflows/cloudflare-free-production.yml"),
    "utf8"
  );
  assert.match(prodWorkflow, /workflow_dispatch:/);
  assert.match(prodWorkflow, /DEPLOY_PRODUCTION/);
  assert.match(prodWorkflow, /d1_databases/);
  assert.match(prodWorkflow, /ACCESS_POLICY_AUD/);

  const mediaRouteMod = await import(
    pathToFileURL(path.join(projectRoot, "src/app/api/media/[filename]/route.ts")).href
  );

  const cfSym = Symbol.for("__cloudflare-context__");
  const prevCf = globalThis[cfSym];

  try {
    // 1) R2 unbound -> 503 STORAGE_UNAVAILABLE
    globalThis[cfSym] = { env: {} };
    const noBucketRes = await mediaRouteMod.GET(new Request("https://kronabel.my.id/api/media/hero.png"), {
      params: Promise.resolve({ filename: "hero.png" }),
    });
    assert.equal(noBucketRes.status, 503);

    // 2) R2 bound: traversal 400, missing 404, forbidden MIME 403, valid image 200
    const fakeBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const fakeBucket = {
      async get(key) {
        if (key === "hero.png") {
          return {
            key,
            size: fakeBytes.byteLength,
            etag: '"etag-hero"',
            httpEtag: '"etag-hero"',
            uploaded: new Date("2026-12-24T00:00:00.000Z"),
            httpMetadata: {
              contentType: "image/png",
              cacheControl: "public, max-age=31536000, immutable",
            },
            body: fakeBytes,
          };
        }
        if (key === "evil.svg") {
          return {
            key,
            size: 10,
            etag: '"etag-svg"',
            httpEtag: '"etag-svg"',
            uploaded: new Date("2026-12-24T00:00:00.000Z"),
            httpMetadata: { contentType: "image/svg+xml" },
            body: new Uint8Array([60, 115, 118, 103]),
          };
        }
        return null;
      },
    };
    globalThis[cfSym] = { env: { MEDIA_BUCKET: fakeBucket } };

    const traversalRes = await mediaRouteMod.GET(
      new Request("https://kronabel.my.id/api/media/..%2Fsecret.png"),
      { params: Promise.resolve({ filename: "../secret.png" }) }
    );
    assert.equal(traversalRes.status, 400);

    const missingRes = await mediaRouteMod.GET(
      new Request("https://kronabel.my.id/api/media/tidak-ada.png"),
      { params: Promise.resolve({ filename: "tidak-ada.png" }) }
    );
    assert.equal(missingRes.status, 404);

    const svgRes = await mediaRouteMod.GET(
      new Request("https://kronabel.my.id/api/media/evil.svg"),
      { params: Promise.resolve({ filename: "evil.svg" }) }
    );
    assert.equal(svgRes.status, 403);

    const validRes = await mediaRouteMod.GET(
      new Request("https://kronabel.my.id/api/media/hero.png"),
      { params: Promise.resolve({ filename: "hero.png" }) }
    );
    assert.equal(validRes.status, 200);
    assert.equal(validRes.headers.get("Content-Type"), "image/png");
    assert.equal(validRes.headers.get("X-Content-Type-Options"), "nosniff");
    const returnedBuf = new Uint8Array(await validRes.arrayBuffer());
    assert.deepEqual(returnedBuf, fakeBytes);
  } finally {
    if (prevCf === undefined) delete globalThis[cfSym];
    else globalThis[cfSym] = prevCf;
  }
});

test("Phase 16 Tahap B - Multi-table D1 Production migration, URL rewrite, FK safety, anti-overwrite seed & rollback", async () => {
  const keys = new Set();
  const rewritten = rewriteLegacyMediaUrlsInValue(
    {
      banner: "https://xyz.supabase.co/storage/v1/object/public/website-media/hero%20banner.png",
      localFallback: "/images/screenshot_real_compact.png",
    },
    keys
  );
  assert.equal(rewritten.rewriteCount, 1);
  assert.match(rewritten.value.banner, /^\/api\/media\/hero-banner-[0-9a-f]{8}\.png$/);
  assert.equal(rewritten.value.localFallback, "/images/screenshot_real_compact.png");
  const extracted = Array.from(keys);
  assert.equal(extracted.length, 1);
  assert.match(extracted[0], /^hero-banner-[0-9a-f]{8}\.png$/);

  const adminId = "11111111-1111-4111-8111-111111111111";
  const orphanUserId = "99999999-9999-4999-8999-999999999999";
  const bundle = {
    admin_users: [
      {
        id: adminId,
        email: "AdminProd@Kronabel.My.Id",
        username: "superadmin_prod",
        role: "superadmin",
      },
    ],
    site_settings: [
      {
        key: "general",
        value: { brandName: "KRONABEL Custom", siteUrl: "https://kronabel.my.id" },
        is_public: true,
        updated_by: adminId,
      },
    ],
    site_content: [
      {
        key: "home.hero",
        page: "beranda",
        section: "hero",
        title: "Hero Custom Produksi",
        content: {
          heading: "KRONABEL Produksi",
          previewImage: "https://xyz.supabase.co/storage/v1/object/public/website-media/screen.webp",
        },
        status: "published",
        updated_by: orphanUserId,
      },
    ],
    content_history: [
      {
        id: "22222222-2222-4222-8222-222222222222",
        content_key: "home.hero",
        page: "beranda",
        section: "hero",
        content: { heading: "Revisi 1" },
        status: "published",
        changed_by: adminId,
      },
    ],
    feedback: [],
  };

  const validated = validateProductionMigrationBundle(bundle);
  assert.equal(validated.validationErrors.length, 0);
  assert.deepEqual(validated.referencedMediaKeys, ["screen.webp"]);

  const db = createSqliteD1();
  const manifest = await executeProductionBundleOnD1(db, validated);
  assert.equal(manifest.insertedAdminUserIds.length, 1);
  assert.equal(manifest.insertedSettingKeys.length, 1);
  assert.equal(manifest.insertedContentKeys.length, 1);
  assert.equal(manifest.insertedHistoryIds.length, 1);

  // Terapkan seed 0002 setelah migrasi -> home.hero custom tidak tertimpa, sisanya terisi
  const seedSql = fs.readFileSync(
    path.join(projectRoot, "d1/migrations/0002_kronabel_d1_seed_v125.sql"),
    "utf8"
  );
  db.sqlite.exec(seedSql);

  const counts = await readProductionTableCounts(db);
  assert.equal(counts.admin_users, 1);
  assert.equal(counts.site_settings, 3);
  assert.equal(counts.site_content, 4);
  assert.equal(counts.content_history, 1);
  assert.equal(counts.feedback, 0);

  const heroRow = await db.prepare("SELECT content FROM site_content WHERE key = 'home.hero'").first();
  assert.match(heroRow.content, /\/api\/media\/screen\.webp/);
  assert.match(heroRow.content, /KRONABEL Produksi/);

  const fkViolations = db.sqlite.prepare("PRAGMA foreign_key_check;").all();
  assert.equal(fkViolations.length, 0);

  const rollbackSql = buildProductionRollbackSql(manifest);
  await db.exec(rollbackSql);
  const afterRollback = await readProductionTableCounts(db);
  assert.equal(afterRollback.admin_users, 0);
  assert.equal(afterRollback.content_history, 0);
  assert.equal(afterRollback.site_content, 3);
  assert.equal(afterRollback.site_settings, 2);

  // LOW-01 guard: deteksi duplikasi internal site_settings / site_content / content_history
  const dupCheck = validateProductionMigrationBundle({
    site_settings: [
      { key: "general", value: { a: 1 } },
      { key: "general", value: { a: 2 } },
    ],
    site_content: [
      { key: "home.hero", page: "beranda", section: "hero", content: { h: 1 } },
      { key: "home.hero", page: "beranda", section: "hero", content: { h: 2 } },
    ],
    content_history: [
      { id: "33333333-3333-4333-8333-333333333333", content_key: "home.hero", page: "beranda", section: "hero", content: { h: 1 } },
      { id: "33333333-3333-4333-8333-333333333333", content_key: "home.hero", page: "beranda", section: "hero", content: { h: 2 } },
    ],
  });
  assert.equal(dupCheck.validationErrors.length, 3);
});

test("Phase 16 Tahap C - UI pengelolaan pengguna, AdminShell, dan matriks RBAC admin/editor/superadmin", () => {
  const usersPageCode = fs.readFileSync(
    path.join(projectRoot, "src/app/admin/users/page.tsx"),
    "utf8"
  );
  assert.match(usersPageCode, /adminFetch\(["']\/api\/admin\/users["']\)/);
  assert.match(usersPageCode, /adminFetch\(["']\/api\/auth\/me["']\)/);
  assert.match(usersPageCode, /Cloudflare Access/);
  assert.doesNotMatch(usersPageCode, /type=["']password["']/i);

  const shellCode = fs.readFileSync(
    path.join(projectRoot, "src/components/admin/AdminShell.tsx"),
    "utf8"
  );
  assert.match(shellCode, /\/admin\/users/);
  assert.match(shellCode, /adminUser\?\.role === ["']superadmin["']/);
  assert.doesNotMatch(shellCode, /\/admin\/halaman/);
  assert.doesNotMatch(shellCode, /\/admin\/media/);

  // Audit matriks RBAC
  assert.equal(hasAdminPermission("superadmin", "users:read"), true);
  assert.equal(hasAdminPermission("superadmin", "users:manage"), true);
  assert.equal(hasAdminPermission("admin", "users:read"), false);
  assert.equal(hasAdminPermission("admin", "users:manage"), false);
  assert.equal(hasAdminPermission("editor", "users:read"), false);
  assert.equal(hasAdminPermission("editor", "media:delete"), false);
  assert.equal(hasAdminPermission("editor", "feedback:delete"), false);
  assert.equal(hasAdminPermission("editor", "settings:write"), false);
  assert.equal(hasAdminPermission("editor", "content:write"), true);

  for (const uiFile of [
    "src/app/admin/halaman/page.tsx",
    "src/app/admin/masukan/page.tsx",
    "src/app/admin/pengaturan/page.tsx",
  ]) {
    const code = fs.readFileSync(path.join(projectRoot, uiFile), "utf8");
    assert.doesNotMatch(code, /Supabase/i, `${uiFile} tidak boleh lagi menyebut Supabase di UI`);
  }
});
