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

const cryptoMod = await import("node:crypto");

const { listR2Media, sanitizeMediaKey } = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/storage/r2.ts")).href
);
const {
  normalizeLegacyMediaKey,
  normalizeAndValidateLegacyMediaKeys,
  validateProductionMigrationBundle,
} = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/db/production-migration.ts")).href
);
const { DEFAULT_HERO_PREVIEW_IMAGE, resolveSafeHeroPreviewImage } = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/cms/public-content.ts")).href
);
const { clearAccessJwksCache } = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/auth/cloudflare-access.ts")).href
);
const mediaAdminRoute = await import(
  pathToFileURL(path.join(projectRoot, "src/app/api/admin/media/route.ts")).href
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

async function createRsaTestSigner() {
  const { publicKey, privateKey } = cryptoMod.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = publicKey.export({ format: "jwk" });
  jwk.kid = "test-kid-16d3";
  jwk.use = "sig";
  jwk.alg = "RS256";

  const signEmail = (email) => {
    const headerB64 = Buffer.from(
      JSON.stringify({ alg: "RS256", typ: "JWT", kid: "test-kid-16d3" })
    ).toString("base64url");
    const nowSec = Math.floor(Date.now() / 1000);
    const payloadB64 = Buffer.from(
      JSON.stringify({
        aud: ["aud-test-16d3-min16chars"],
        iss: "https://test-team.cloudflareaccess.com",
        email,
        iat: nowSec - 10,
        nbf: nowSec - 10,
        exp: nowSec + 300,
        sub: `sub-${email}`,
      })
    ).toString("base64url");

    const signer = cryptoMod.createSign("RSA-SHA256");
    signer.update(`${headerB64}.${payloadB64}`);
    const sigB64 = signer.sign(privateKey).toString("base64url");
    return `${headerB64}.${payloadB64}.${sigB64}`;
  };

  return {
    jwks: { keys: [jwk] },
    signEmail,
  };
}

function createR2Harness(initialKeys = []) {
  const objects = new Map();
  let seq = 1;
  for (const k of initialKeys) {
    const version = `v${seq++}`;
    objects.set(k, {
      bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]),
      version,
      etag: `etag-${k}`,
      uploaded: new Date(1798080000000 + seq * 1000),
      httpMetadata: { contentType: "image/png" },
      customMetadata: {},
    });
  }

  return {
    objects,
    async head(key) {
      const e = objects.get(key);
      if (!e) return null;
      return {
        key,
        version: e.version,
        size: e.bytes.byteLength,
        etag: e.etag,
        httpEtag: `"${e.etag}"`,
        uploaded: e.uploaded,
        httpMetadata: e.httpMetadata,
        customMetadata: e.customMetadata,
      };
    },
    async get(key) {
      const e = objects.get(key);
      if (!e) return null;
      return {
        ...(await this.head(key)),
        body: new ReadableStream({
          start(c) {
            c.enqueue(e.bytes);
            c.close();
          },
        }),
        async arrayBuffer() {
          return e.bytes.slice().buffer;
        },
      };
    },
    async put(key, val, options = {}) {
      const bytes = val instanceof Uint8Array ? val.slice() : new Uint8Array(val);
      const version = `v${seq++}`;
      objects.set(key, {
        bytes,
        version,
        etag: `etag-${key}-${version}`,
        uploaded: new Date(1798080000000 + seq * 1000),
        httpMetadata: options.httpMetadata || {},
        customMetadata: options.customMetadata || {},
      });
      return this.head(key);
    },
    async delete(keys) {
      for (const k of Array.isArray(keys) ? keys : [keys]) {
        objects.delete(k);
      }
    },
    async list(options = {}) {
      const limit = Math.min(1000, Math.max(1, options.limit ?? 1000));
      const start = options.cursor ? Number(options.cursor) : 0;
      const all = [];
      for (const k of objects.keys()) {
        if (!options.prefix || k.startsWith(options.prefix)) {
          all.push(await this.head(k));
        }
      }
      const slice = all.slice(start, start + limit);
      const nextIdx = start + slice.length;
      const truncated = nextIdx < all.length;
      return {
        objects: slice,
        truncated,
        ...(truncated ? { cursor: String(nextIdx) } : {}),
      };
    },
  };
}

function makePngBytes(size = 64) {
  const b = new Uint8Array(size);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  return b;
}

async function withAdminRouteContext({ role = "admin", db, bucket, jwks }, fn) {
  const cfSym = Symbol.for("__cloudflare-context__");
  const prevCf = globalThis[cfSym];
  const prevFetch = globalThis.fetch;
  clearAccessJwksCache();

  if (db) {
    db.sqlite
      .prepare(
        `INSERT OR REPLACE INTO admin_users (id, email, username, password_hash, password_salt, password_algo, role, is_active)
         VALUES (?, ?, ?, '!CF_ACCESS_MANAGED!', 'none', 'cloudflare-access-rs256', ?, 1)`
      )
      .run(`id-${role}`, `${role}@kronabel.my.id`, `user_${role}`, role);
  }

  globalThis[cfSym] = {
    env: {
      ...(db ? { DB: db } : {}),
      ...(bucket ? { MEDIA_BUCKET: bucket } : {}),
      ACCESS_TEAM_DOMAIN: "https://test-team.cloudflareaccess.com",
      ACCESS_POLICY_AUD: "aud-test-16d3-min16chars",
    },
  };

  globalThis.fetch = async (url) => {
    if (String(url).includes("cdn-cgi/access/certs")) {
      return new Response(JSON.stringify(jwks), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error(`Unexpected fetch in test: ${url}`);
  };

  try {
    return await fn();
  } finally {
    globalThis.fetch = prevFetch;
    if (prevCf === undefined) delete globalThis[cfSym];
    else globalThis[cfSym] = prevCf;
    clearAccessJwksCache();
  }
}

test("Phase 16D.3 S-01 - Upload checks Content-Length, pre-validates file.size/MIME/ext before arrayBuffer, and re-checks actual bytes", async () => {
  const db = createSqliteD1();
  const bucket = createR2Harness();
  const { jwks, signEmail } = await createRsaTestSigner();
  const jwt = signEmail("admin@kronabel.my.id");

  await withAdminRouteContext({ role: "admin", db, bucket, jwks }, async () => {
    // 1) Header Content-Length > batas menolak 413 sebelum memanggil request.formData()
    let formDataCalled = false;
    const reqOversizeHeader = {
      headers: new Headers({
        "cf-access-jwt-assertion": jwt,
        "content-length": String(6 * 1024 * 1024),
      }),
      async formData() {
        formDataCalled = true;
        return new FormData();
      },
    };
    const res1 = await mediaAdminRoute.POST(reqOversizeHeader);
    assert.equal(res1.status, 413);
    assert.equal(formDataCalled, false);
    assert.equal((await res1.json()).code, "PAYLOAD_TOO_LARGE");

    // 2) Content-Length tidak valid (non-numerik) ditolak 400
    const resBadLen = await mediaAdminRoute.POST({
      headers: new Headers({
        "cf-access-jwt-assertion": jwt,
        "content-length": "abc",
      }),
      async formData() {
        throw new Error("Should not parse formData");
      },
    });
    assert.equal(resBadLen.status, 400);

    // 3) Tanpa Content-Length, file.size > 5 MB ditolak 413 SEBELUM arrayBuffer()
    let arrayBufferCalledOversize = false;
    const fakeOversizeFile = {
      name: "big.png",
      type: "image/png",
      size: 5 * 1024 * 1024 + 1,
      async arrayBuffer() {
        arrayBufferCalledOversize = true;
        return makePngBytes(64).buffer;
      },
    };
    const res3 = await mediaAdminRoute.POST({
      headers: new Headers({ "cf-access-jwt-assertion": jwt }),
      async formData() {
        return { get: (k) => (k === "file" ? fakeOversizeFile : null) };
      },
    });
    assert.equal(res3.status, 413);
    assert.equal(arrayBufferCalledOversize, false);

    // 4) Tanpa Content-Length, MIME palsu/tidak cocok ekstensi ditolak 400 SEBELUM arrayBuffer()
    let arrayBufferCalledBadMime = false;
    const fakeMismatchFile = {
      name: "photo.jpg",
      type: "image/png",
      size: 128,
      async arrayBuffer() {
        arrayBufferCalledBadMime = true;
        return makePngBytes(128).buffer;
      },
    };
    const res4 = await mediaAdminRoute.POST({
      headers: new Headers({ "cf-access-jwt-assertion": jwt }),
      async formData() {
        return { get: (k) => (k === "file" ? fakeMismatchFile : null) };
      },
    });
    assert.equal(res4.status, 400);
    assert.equal(arrayBufferCalledBadMime, false);

    // 5) Defense-in-depth: file.size dipalsukan kecil, namun isi arrayBuffer() > 5 MB tetap ditolak 413
    const hugeBuf = makePngBytes(5 * 1024 * 1024 + 10);
    const spoofedSmallMetaFile = {
      name: "spoof.png",
      type: "image/png",
      size: 1024,
      async arrayBuffer() {
        return hugeBuf.buffer;
      },
    };
    const res5 = await mediaAdminRoute.POST({
      headers: new Headers({ "cf-access-jwt-assertion": jwt }),
      async formData() {
        return { get: (k) => (k === "file" ? spoofedSmallMetaFile : null) };
      },
    });
    assert.equal(res5.status, 413);
    assert.equal(bucket.objects.size, 0);

    // 6) Magic bytes palsu (EXE/HTML menyamar sebagai PNG) tetap ditolak 400
    const evilBytes = new Uint8Array(64).fill(0x4d); // 'M'
    const evilFile = new File([evilBytes], "fake.png", { type: "image/png" });
    const fdEvil = new FormData();
    fdEvil.append("file", evilFile);
    const res6 = await mediaAdminRoute.POST(
      new Request("https://kronabel.my.id/api/admin/media", {
        method: "POST",
        headers: { "cf-access-jwt-assertion": jwt },
        body: fdEvil,
      })
    );
    assert.equal(res6.status, 400);

    // 7) Upload PNG sah berhasil 200
    const goodBytes = makePngBytes(128);
    const goodFile = new File([goodBytes], "valid-hero.png", { type: "image/png" });
    const fdGood = new FormData();
    fdGood.append("file", goodFile);
    const res7 = await mediaAdminRoute.POST(
      new Request("https://kronabel.my.id/api/admin/media", {
        method: "POST",
        headers: { "cf-access-jwt-assertion": jwt },
        body: fdGood,
      })
    );
    assert.equal(res7.status, 200);
    const body7 = await res7.json();
    assert.equal(body7.success, true);
    assert.match(body7.file.publicUrl, /^\/api\/media\/.+-valid-hero\.png$/);
  });
});

test("Phase 16D.3 S-02 - DELETE rejects 409 MEDIA_IN_USE for published/draft/settings refs & fails closed on D1 error", async () => {
  const db = createSqliteD1();
  const bucket = createR2Harness([
    "published-hero.png",
    "draft-hero.png",
    "setting-logo.png",
    "orphan-old.png",
  ]);

  db.sqlite
    .prepare(
      `INSERT INTO site_content (key, page, section, title, content, status) VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      "home.hero",
      "beranda",
      "hero",
      "Hero",
      JSON.stringify({ previewImage: "/api/media/published-hero.png" }),
      "published"
    );

  db.sqlite
    .prepare(
      `INSERT INTO site_content (key, page, section, title, content, status) VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      "about.banner",
      "tentang",
      "intro",
      "Banner Draft",
      JSON.stringify({ imageUrl: "https://kronabel.my.id/api/media/draft-hero.png?v=2" }),
      "draft"
    );

  db.sqlite
    .prepare(
      `INSERT INTO site_settings (key, value, description, is_public) VALUES (?, ?, ?, ?)`
    )
    .run(
      "general",
      JSON.stringify({ logoUrl: "/api/media/setting-logo.png" }),
      "General",
      1
    );

  const { jwks, signEmail } = await createRsaTestSigner();
  const adminJwt = signEmail("admin@kronabel.my.id");
  const editorJwt = signEmail("editor@kronabel.my.id");

  await withAdminRouteContext({ role: "admin", db, bucket, jwks }, async () => {
    // Pastikan GET menandai inUse / orphan secara akurat
    const listRes = await mediaAdminRoute.GET(
      new Request("https://kronabel.my.id/api/admin/media", {
        headers: { "cf-access-jwt-assertion": adminJwt },
      })
    );
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    const byName = new Map(listData.media.map((m) => [m.name, m]));
    assert.equal(byName.get("published-hero.png").inUse, true);
    assert.equal(byName.get("draft-hero.png").inUse, true);
    assert.equal(byName.get("setting-logo.png").inUse, true);
    assert.equal(byName.get("orphan-old.png").inUse, false);

    // Tolak 409 untuk published, draft, dan settings
    for (const activeKey of ["published-hero.png", "draft-hero.png", "setting-logo.png"]) {
      const delRes = await mediaAdminRoute.DELETE(
        Object.assign(
          new Request(`https://kronabel.my.id/api/admin/media?name=${encodeURIComponent(activeKey)}`, {
            method: "DELETE",
            headers: { "cf-access-jwt-assertion": adminJwt },
          }),
          { nextUrl: new URL(`https://kronabel.my.id/api/admin/media?name=${encodeURIComponent(activeKey)}`) }
        )
      );
      assert.equal(delRes.status, 409);
      const delJson = await delRes.json();
      assert.equal(delJson.code, "MEDIA_IN_USE");
      assert.equal(bucket.objects.has(activeKey), true);
    }

    // Fail-closed jika pemeriksaan referensi D1 gagal (simulasi kegagalan kueri saat membaca site_content/site_settings)
    const origPrepare = db.prepare.bind(db);
    db.prepare = (sql) => {
      if (sql.includes("FROM site_content") || sql.includes("FROM site_settings")) {
        return {
          bind() {
            return this;
          },
          async all() {
            throw new Error("SIMULATED_D1_FAILURE");
          },
        };
      }
      return origPrepare(sql);
    };
    const failCheckRes = await mediaAdminRoute.DELETE(
      Object.assign(
        new Request("https://kronabel.my.id/api/admin/media?name=orphan-old.png", {
          method: "DELETE",
          headers: { "cf-access-jwt-assertion": adminJwt },
        }),
        { nextUrl: new URL("https://kronabel.my.id/api/admin/media?name=orphan-old.png") }
      )
    );
    assert.equal(failCheckRes.status, 503);
    assert.equal((await failCheckRes.json()).code, "REFERENCE_CHECK_FAILED");
    assert.equal(bucket.objects.has("orphan-old.png"), true);
    db.prepare = origPrepare;

    // Editor ditolak 403 saat mencoba menghapus orphan
    db.sqlite
      .prepare(
        `INSERT OR REPLACE INTO admin_users (id, email, username, password_hash, password_salt, password_algo, role, is_active)
         VALUES ('id-editor', 'editor@kronabel.my.id', 'user_editor', '!CF_ACCESS_MANAGED!', 'none', 'cloudflare-access-rs256', 'editor', 1)`
      )
      .run();
    const editorDelRes = await mediaAdminRoute.DELETE(
      Object.assign(
        new Request("https://kronabel.my.id/api/admin/media?name=orphan-old.png", {
          method: "DELETE",
          headers: { "cf-access-jwt-assertion": editorJwt },
        }),
        { nextUrl: new URL("https://kronabel.my.id/api/admin/media?name=orphan-old.png") }
      )
    );
    assert.equal(editorDelRes.status, 403);
    assert.equal(bucket.objects.has("orphan-old.png"), true);

    // Admin berhasil menghapus orphan yang tidak direferensikan
    const okDelRes = await mediaAdminRoute.DELETE(
      Object.assign(
        new Request("https://kronabel.my.id/api/admin/media?name=orphan-old.png", {
          method: "DELETE",
          headers: { "cf-access-jwt-assertion": adminJwt },
        }),
        { nextUrl: new URL("https://kronabel.my.id/api/admin/media?name=orphan-old.png") }
      )
    );
    assert.equal(okDelRes.status, 200);
    assert.equal(bucket.objects.has("orphan-old.png"), false);
  });
});

test("Phase 16D.3 Pagination - listR2Media handles 0, <500, 500, >500, multi-page, repeated/missing cursor, page errors & max limits", async () => {
  // 1) 0 objek
  assert.equal((await listR2Media(createR2Harness([]))).length, 0);

  // 2) Kurang dari 500 objek (120)
  const keys120 = Array.from({ length: 120 }, (_, i) => `item-${i}.png`);
  assert.equal((await listR2Media(createR2Harness(keys120))).length, 120);

  // 3) Tepat 500 objek
  const keys500 = Array.from({ length: 500 }, (_, i) => `item-${i}.png`);
  assert.equal((await listR2Media(createR2Harness(keys500))).length, 500);

  // 4) Lebih dari 500 objek (507 objek dengan default pageSize 500 -> 2 halaman)
  const keys507 = Array.from({ length: 507 }, (_, i) => `item-${i}.png`);
  const list507 = await listR2Media(createR2Harness(keys507));
  assert.equal(list507.length, 507);

  // 5) Beberapa halaman dengan pageSize kecil
  const keys8 = Array.from({ length: 8 }, (_, i) => `multi-${i}.png`);
  const multiPage = await listR2Media(createR2Harness(keys8), { pageSize: 3, maxPages: 10 });
  assert.equal(multiPage.length, 8);

  // 6a) Cursor hilang ketika truncated=true -> gagal fail-closed
  const missingCursorBucket = {
    async list() {
      return {
        objects: [{ key: "a.png", size: 10, etag: "1", httpEtag: "1", version: "1", uploaded: new Date() }],
        truncated: true,
        cursor: "",
      };
    },
  };
  await assert.rejects(() => listR2Media(missingCursorBucket), /STORAGE_PAGINATION_ERROR/);

  // 6b) Cursor berulang -> gagal fail-closed
  const repeatedCursorBucket = {
    async list() {
      return {
        objects: [{ key: "a.png", size: 10, etag: "1", httpEtag: "1", version: "1", uploaded: new Date() }],
        truncated: true,
        cursor: "same-cursor",
      };
    },
  };
  await assert.rejects(() => listR2Media(repeatedCursorBucket), /STORAGE_PAGINATION_ERROR/);

  // 7) Error pada halaman kedua -> gagal fail-closed (tidak mengembalikan data parsial)
  let calls = 0;
  const page2ErrorBucket = {
    async list() {
      calls += 1;
      if (calls === 1) {
        return {
          objects: [{ key: "a.png", size: 10, etag: "1", httpEtag: "1", version: "1", uploaded: new Date() }],
          truncated: true,
          cursor: "page-2",
        };
      }
      throw new Error("R2_PAGE2_TIMEOUT");
    },
  };
  await assert.rejects(() => listR2Media(page2ErrorBucket), /R2_PAGE2_TIMEOUT/);

  // 8) Batas maksimum halaman/objek tercapai -> gagal fail-closed
  const keys10 = Array.from({ length: 10 }, (_, i) => `cap-${i}.png`);
  await assert.rejects(
    () => listR2Media(createR2Harness(keys10), { pageSize: 3, maxPages: 2 }),
    /STORAGE_LIST_LIMIT/
  );
  await assert.rejects(
    () => listR2Media(createR2Harness(keys10), { pageSize: 4, maxPages: 10, maxObjects: 5 }),
    /STORAGE_LIST_LIMIT/
  );
});

test("Phase 16D.3 Legacy Normalization - Deterministic, traversal-safe, <=128 chars, Unicode, extensions & collision failure", () => {
  // 1) Nama biasa sah dipertahankan
  const normal = normalizeLegacyMediaKey("screen.webp");
  assert.equal(normal.ok, true);
  assert.equal(normal.normalizedKey, "screen.webp");
  assert.equal(normal.transformed, false);

  // 2) Deterministik + subfolder dibersihkan + tanpa '/'
  const sub1 = normalizeLegacyMediaKey("banners/2025/Hero Sekolah.PNG");
  const sub2 = normalizeLegacyMediaKey("banners/2025/Hero Sekolah.PNG");
  assert.equal(sub1.ok, true);
  assert.equal(sub1.normalizedKey, sub2.normalizedKey);
  assert.ok(!sub1.normalizedKey.includes("/"));
  assert.ok(sub1.normalizedKey.endsWith(".png"));
  assert.ok(sanitizeMediaKey(sub1.normalizedKey));

  // Subfolder berbeda dengan nama file sama menghasilkan hash berbeda -> tidak bergabung
  const folderA = normalizeLegacyMediaKey("folderA/hero.png");
  const folderB = normalizeLegacyMediaKey("folderB/hero.png");
  assert.notEqual(folderA.normalizedKey, folderB.normalizedKey);

  // 3) Karakter ilegal, awalan titik, Unicode, nama super panjang > 128 char
  const unicodeRes = normalizeLegacyMediaKey("Jadwâl Bél Sekolah 🔔.jpeg");
  assert.equal(unicodeRes.ok, true);
  assert.ok(unicodeRes.normalizedKey.endsWith(".jpeg"));
  assert.ok(sanitizeMediaKey(unicodeRes.normalizedKey));

  const leadingDot = normalizeLegacyMediaKey(".hidden_logo!.jpg");
  assert.equal(leadingDot.ok, true);
  assert.ok(leadingDot.normalizedKey.endsWith(".jpg"));
  assert.ok(sanitizeMediaKey(leadingDot.normalizedKey));

  const veryLong = normalizeLegacyMediaKey(`${"panjang-".repeat(25)}akhir.webp`);
  assert.equal(veryLong.ok, true);
  assert.ok(veryLong.normalizedKey.length <= 128);
  assert.ok(veryLong.normalizedKey.endsWith(".webp"));
  assert.ok(sanitizeMediaKey(veryLong.normalizedKey));

  // 4) Traversal & ekstensi terlarang ditolak keras
  assert.equal(normalizeLegacyMediaKey("../secret.png").ok, false);
  assert.equal(normalizeLegacyMediaKey("payload.svg").ok, false);
  assert.equal(normalizeLegacyMediaKey("tanpa-ekstensi").ok, false);

  // Stem sama setelah sanitasi karakter spesial namun berbeda di sumber -> SHA-256 mencegah benturan
  const realDiff = normalizeAndValidateLegacyMediaKeys(["a/banner.png", "a?banner.png"]);
  assert.equal(realDiff.collisions.length, 0);
  assert.equal(realDiff.mappings.length, 2);
  assert.notEqual(realDiff.mappings[0].normalizedKey, realDiff.mappings[1].normalizedKey);

  // 5) Deteksi collision dua objek berbeda yang memetakan key sama -> gagal keras
  const colCheck = normalizeAndValidateLegacyMediaKeys(
    ["a/banner.png", "a?banner.png"],
    { hashFn: () => "deadbeef" }
  );
  assert.equal(colCheck.collisions.length, 1);
  assert.ok(colCheck.errors.some((e) => e.includes("COLLISION")));

  // 6) validateProductionMigrationBundle menolak ekstensi ilegal atau traversal pada URL legacy
  const badBundle = validateProductionMigrationBundle({
    site_content: [
      {
        key: "home.hero",
        page: "beranda",
        section: "hero",
        content: {
          previewImage: "https://xyz.supabase.co/storage/v1/object/public/website-media/evil.svg",
        },
        status: "published",
      },
    ],
  });
  assert.ok(badBundle.validationErrors.length >= 1);
});

test("Phase 16D.3 Cutover Without R2 & Admin UI - Hero SSR fallback & /admin/media UI contracts", async () => {
  // 1) /api/media/* tanpa R2 -> fallback statis
  const noR2 = async () => null;
  assert.equal(
    await resolveSafeHeroPreviewImage("/api/media/179808-hero.png", { resolveBucket: noR2 }),
    DEFAULT_HERO_PREVIEW_IMAGE
  );
  assert.equal(
    await resolveSafeHeroPreviewImage("https://kronabel.my.id/api/media/179808-hero.png", {
      resolveBucket: noR2,
    }),
    DEFAULT_HERO_PREVIEW_IMAGE
  );

  // 2) /api/media/* dengan R2 aktif -> dipertahankan
  const withR2 = async () => createR2Harness(["179808-hero.png"]);
  assert.equal(
    await resolveSafeHeroPreviewImage("/api/media/179808-hero.png", { resolveBucket: withR2 }),
    "/api/media/179808-hero.png"
  );

  // 3) Nilai kosong, tidak valid, atau host luar -> fallback statis
  for (const invalidInput of [
    "",
    null,
    undefined,
    "javascript:alert(1)",
    "data:image/png;base64,AAA",
    "https://evil.example.com/hero.png",
    "https://xyz.supabase.co/storage/v1/object/public/website-media/a.png",
    "/images/../secret.png",
    "//evil.com/x.png",
    "/api/media/..%2Fsecret.png",
  ]) {
    assert.equal(
      await resolveSafeHeroPreviewImage(invalidInput, { resolveBucket: withR2 }),
      DEFAULT_HERO_PREVIEW_IMAGE
    );
  }

  // 4) Path aset statis valid tetap dipertahankan tanpa butuh R2
  assert.equal(
    await resolveSafeHeroPreviewImage("/images/screenshot_real_compact.png", { resolveBucket: noR2 }),
    "/images/screenshot_real_compact.png"
  );

  // 5) Kontrak halaman beranda, pembersihan UI /admin/media, & keberlangsungan aset lokal
  const homePageCode = fs.readFileSync(path.join(projectRoot, "src/app/page.tsx"), "utf8");
  assert.match(homePageCode, /resolveSafeHeroPreviewImage/);
  assert.equal(
    fs.existsSync(path.join(projectRoot, "src/app/admin/media/page.tsx")),
    false,
    "Halaman /admin/media harus dihapus setelah Pustaka Media dinonaktifkan"
  );
  assert.equal(
    fs.existsSync(path.join(projectRoot, "public/images/screenshot_real_compact.png")),
    true,
    "Aset gambar lokal di public/images wajib tetap tersedia"
  );
});

function buildExactMultipartPayload(pngBytes, targetTotalBytes, boundary = "----KronabelBoundary16D31") {
  const filePartHeader = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="five-mb.png"\r\nContent-Type: image/png\r\n\r\n`,
    "utf8"
  );
  const paddingPrefix = Buffer.from(
    `\r\n--${boundary}\r\nContent-Disposition: form-data; name="pad"\r\n\r\n`,
    "utf8"
  );
  const ending = Buffer.from(`\r\n--${boundary}--\r\n`, "utf8");
  const baseLen =
    filePartHeader.byteLength +
    pngBytes.byteLength +
    paddingPrefix.byteLength +
    ending.byteLength;
  const padLen = targetTotalBytes - baseLen;
  if (padLen < 0) {
    throw new Error(`Target ${targetTotalBytes} lebih kecil dari base ${baseLen}`);
  }
  return Buffer.concat([
    filePartHeader,
    Buffer.from(pngBytes),
    paddingPrefix,
    Buffer.alloc(padLen, 0x61),
    ending,
  ]);
}

function makeChunkedStream(buffer, chunkSize = 64 * 1024) {
  let offset = 0;
  const stats = { chunksPulled: 0, bytesPulled: 0, canceledReason: null };
  const stream = new ReadableStream(
    {
      pull(controller) {
        if (offset >= buffer.byteLength) {
          controller.close();
          return;
        }
        const nextEnd = Math.min(offset + chunkSize, buffer.byteLength);
        const slice = new Uint8Array(buffer.subarray(offset, nextEnd));
        offset = nextEnd;
        stats.chunksPulled += 1;
        stats.bytesPulled += slice.byteLength;
        controller.enqueue(slice);
      },
      cancel(reason) {
        stats.canceledReason = String(reason ?? "canceled");
      },
    },
    { highWaterMark: 0 }
  );
  return { stream, stats };
}

test("Phase 16D.3.1 M-01 - Bounded streaming multipart request body stops early without Content-Length & covers all boundaries", async () => {
  const MAX_FILE_BYTES = 5 * 1024 * 1024;
  const MAX_REQUEST_BYTES = MAX_FILE_BYTES + 256 * 1024;
  const boundary = "----KronabelBoundary16D31";
  const contentTypeHeader = `multipart/form-data; boundary=${boundary}`;

  const db = createSqliteD1();
  const { jwks, signEmail } = await createRsaTestSigner();
  const jwt = signEmail("admin@kronabel.my.id");

  // 1) Content-Length di atas batas ditolak 413 sebelum menyentuh stream
  {
    const bucket = createR2Harness();
    let streamRead = false;
    const req = {
      headers: new Headers({
        "cf-access-jwt-assertion": jwt,
        "content-type": contentTypeHeader,
        "content-length": String(MAX_REQUEST_BYTES + 1),
      }),
      body: new ReadableStream(
        {
          pull() {
            streamRead = true;
          },
        },
        { highWaterMark: 0 }
      ),
    };
    await withAdminRouteContext({ role: "admin", db, bucket, jwks }, async () => {
      const res = await mediaAdminRoute.POST(req);
      assert.equal(res.status, 413);
      assert.equal(streamRead, false);
    });
  }

  // 2) Streaming chunked tanpa Content-Length yang jauh melebihi batas (~12 MB):
  // pembacaan HARUS dihentikan segera saat batas 5.25 MB tercapai (tidak membaca seluruh 12 MB)
  {
    const bucket = createR2Harness();
    const bigBuffer = Buffer.alloc(12 * 1024 * 1024, 0x41);
    const totalChunksPossible = Math.ceil(bigBuffer.byteLength / (64 * 1024));
    const { stream, stats } = makeChunkedStream(bigBuffer, 64 * 1024);

    const req = new Request("https://kronabel.my.id/api/admin/media", {
      method: "POST",
      headers: {
        "cf-access-jwt-assertion": jwt,
        "content-type": contentTypeHeader,
      },
      body: stream,
      duplex: "half",
    });

    await withAdminRouteContext({ role: "admin", db, bucket, jwks }, async () => {
      const res = await mediaAdminRoute.POST(req);
      assert.equal(res.status, 413);
      assert.equal((await res.json()).code, "PAYLOAD_TOO_LARGE");
      assert.ok(
        stats.bytesPulled <= MAX_REQUEST_BYTES + 64 * 1024,
        `Pulled ${stats.bytesPulled} bytes; expected early stop near ${MAX_REQUEST_BYTES}`
      );
      assert.ok(
        stats.chunksPulled < totalChunksPossible / 2,
        `Expected early stop (< ${totalChunksPossible / 2} chunks), got ${stats.chunksPulled}`
      );
      assert.equal(stats.canceledReason, "PAYLOAD_TOO_LARGE");
      assert.equal(bucket.objects.size, 0);
    });
  }

  // 3) Body tepat 1 byte di bawah batas (MAX_REQUEST_BYTES - 1) dengan file valid tepat 5 MB -> 200
  {
    const bucket = createR2Harness();
    const exact5MbPng = makePngBytes(MAX_FILE_BYTES);
    const payload = buildExactMultipartPayload(exact5MbPng, MAX_REQUEST_BYTES - 1, boundary);
    assert.equal(payload.byteLength, MAX_REQUEST_BYTES - 1);
    const { stream } = makeChunkedStream(payload, 256 * 1024);

    const req = new Request("https://kronabel.my.id/api/admin/media", {
      method: "POST",
      headers: {
        "cf-access-jwt-assertion": jwt,
        "content-type": contentTypeHeader,
      },
      body: stream,
      duplex: "half",
    });

    await withAdminRouteContext({ role: "admin", db, bucket, jwks }, async () => {
      const res = await mediaAdminRoute.POST(req);
      assert.equal(res.status, 200);
      assert.equal(bucket.objects.size, 1);
    });
  }

  // 4) Body TEPAT di batas (MAX_REQUEST_BYTES) dengan file valid tepat 5 MB -> 200
  {
    const bucket = createR2Harness();
    const exact5MbPng = makePngBytes(MAX_FILE_BYTES);
    const payload = buildExactMultipartPayload(exact5MbPng, MAX_REQUEST_BYTES, boundary);
    assert.equal(payload.byteLength, MAX_REQUEST_BYTES);
    const { stream } = makeChunkedStream(payload, 256 * 1024);

    const req = new Request("https://kronabel.my.id/api/admin/media", {
      method: "POST",
      headers: {
        "cf-access-jwt-assertion": jwt,
        "content-type": contentTypeHeader,
      },
      body: stream,
      duplex: "half",
    });

    await withAdminRouteContext({ role: "admin", db, bucket, jwks }, async () => {
      const res = await mediaAdminRoute.POST(req);
      assert.equal(res.status, 200);
      assert.equal(bucket.objects.size, 1);
    });
  }

  // 5) Body TEPAT 1 byte di atas batas (MAX_REQUEST_BYTES + 1) tanpa Content-Length -> 413
  {
    const bucket = createR2Harness();
    const exact5MbPng = makePngBytes(MAX_FILE_BYTES);
    const payload = buildExactMultipartPayload(exact5MbPng, MAX_REQUEST_BYTES + 1, boundary);
    assert.equal(payload.byteLength, MAX_REQUEST_BYTES + 1);
    const { stream, stats } = makeChunkedStream(payload, 256 * 1024);

    const req = new Request("https://kronabel.my.id/api/admin/media", {
      method: "POST",
      headers: {
        "cf-access-jwt-assertion": jwt,
        "content-type": contentTypeHeader,
      },
      body: stream,
      duplex: "half",
    });

    await withAdminRouteContext({ role: "admin", db, bucket, jwks }, async () => {
      const res = await mediaAdminRoute.POST(req);
      assert.equal(res.status, 413);
      assert.equal(stats.canceledReason, "PAYLOAD_TOO_LARGE");
      assert.equal(bucket.objects.size, 0);
    });
  }

  // 6) File > 5 MB (5 MB + 1 byte) dalam request multipart < MAX_REQUEST_BYTES -> ditolak 413
  {
    const bucket = createR2Harness();
    const oversizeFileBytes = makePngBytes(MAX_FILE_BYTES + 1);
    const payload = buildExactMultipartPayload(oversizeFileBytes, MAX_FILE_BYTES + 1024, boundary);
    const { stream } = makeChunkedStream(payload, 256 * 1024);

    const req = new Request("https://kronabel.my.id/api/admin/media", {
      method: "POST",
      headers: {
        "cf-access-jwt-assertion": jwt,
        "content-type": contentTypeHeader,
      },
      body: stream,
      duplex: "half",
    });

    await withAdminRouteContext({ role: "admin", db, bucket, jwks }, async () => {
      const res = await mediaAdminRoute.POST(req);
      assert.equal(res.status, 413);
      assert.equal(bucket.objects.size, 0);
    });
  }

  // 7) Multipart rusak dalam batas ukuran -> 400 INVALID_INPUT
  {
    const bucket = createR2Harness();
    const broken = Buffer.from("--not-a-valid-multipart-body-at-all", "utf8");
    const { stream } = makeChunkedStream(broken, 16);
    const req = new Request("https://kronabel.my.id/api/admin/media", {
      method: "POST",
      headers: {
        "cf-access-jwt-assertion": jwt,
        "content-type": contentTypeHeader,
      },
      body: stream,
      duplex: "half",
    });

    await withAdminRouteContext({ role: "admin", db, bucket, jwks }, async () => {
      const res = await mediaAdminRoute.POST(req);
      assert.equal(res.status, 400);
      assert.equal((await res.json()).code, "INVALID_INPUT");
    });
  }

  // 8) MIME palsu & Magic bytes tidak cocok via streaming -> 400 INVALID_INPUT
  {
    const bucket = createR2Harness();
    const fakeMimePart = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="bad.jpg"\r\nContent-Type: image/png\r\n\r\n`,
      "utf8"
    );
    const ending = Buffer.from(`\r\n--${boundary}--\r\n`, "utf8");
    const fakeMimeBuf = Buffer.concat([fakeMimePart, Buffer.from(makePngBytes(64)), ending]);

    const badMagicPart = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="badmagic.png"\r\nContent-Type: image/png\r\n\r\n`,
      "utf8"
    );
    const badMagicBuf = Buffer.concat([
      badMagicPart,
      Buffer.from("<svg><script>alert(1)</script></svg>", "utf8"),
      ending,
    ]);

    await withAdminRouteContext({ role: "admin", db, bucket, jwks }, async () => {
      const resMime = await mediaAdminRoute.POST(
        new Request("https://kronabel.my.id/api/admin/media", {
          method: "POST",
          headers: { "cf-access-jwt-assertion": jwt, "content-type": contentTypeHeader },
          body: makeChunkedStream(fakeMimeBuf, 64).stream,
          duplex: "half",
        })
      );
      assert.equal(resMime.status, 400);

      const resMagic = await mediaAdminRoute.POST(
        new Request("https://kronabel.my.id/api/admin/media", {
          method: "POST",
          headers: { "cf-access-jwt-assertion": jwt, "content-type": contentTypeHeader },
          body: makeChunkedStream(badMagicBuf, 64).stream,
          duplex: "half",
        })
      );
      assert.equal(resMagic.status, 400);
    });
  }

  // 9) Stream error, AbortController abort, dan body stream kosong -> ditolak aman 400
  {
    const bucket = createR2Harness();
    await withAdminRouteContext({ role: "admin", db, bucket, jwks }, async () => {
      // Stream error di tengah pembacaan
      let pulledOnce = false;
      const errStream = new ReadableStream({
        pull(controller) {
          if (!pulledOnce) {
            pulledOnce = true;
            controller.enqueue(new Uint8Array([0x2d, 0x2d]));
            return;
          }
          controller.error(new Error("SIMULATED_STREAM_RESET"));
        },
      });
      const resErr = await mediaAdminRoute.POST(
        new Request("https://kronabel.my.id/api/admin/media", {
          method: "POST",
          headers: { "cf-access-jwt-assertion": jwt, "content-type": contentTypeHeader },
          body: errStream,
          duplex: "half",
        })
      );
      assert.equal(resErr.status, 400);
      assert.equal((await resErr.json()).code, "STREAM_ERROR");

      // Request abort
      const ac = new AbortController();
      ac.abort();
      const resAborted = await mediaAdminRoute.POST(
        new Request("https://kronabel.my.id/api/admin/media", {
          method: "POST",
          headers: { "cf-access-jwt-assertion": jwt, "content-type": contentTypeHeader },
          body: makeChunkedStream(Buffer.from("--partial", "utf8"), 4).stream,
          duplex: "half",
          signal: ac.signal,
        })
      );
      assert.equal(resAborted.status, 400);
      assert.equal((await resAborted.json()).code, "REQUEST_ABORTED");

      // Empty stream body
      const emptyStream = new ReadableStream({
        start(controller) {
          controller.close();
        },
      });
      const resEmpty = await mediaAdminRoute.POST(
        new Request("https://kronabel.my.id/api/admin/media", {
          method: "POST",
          headers: { "cf-access-jwt-assertion": jwt, "content-type": contentTypeHeader },
          body: emptyStream,
          duplex: "half",
        })
      );
      assert.equal(resEmpty.status, 400);
      assert.equal((await resEmpty.json()).code, "INVALID_INPUT");
    });
  }
});
