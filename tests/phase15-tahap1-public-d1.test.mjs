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

const { getPublicPageContent, getPublicSiteSettingValue } = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/cms/public-content.ts")).href
);
const { saveSiteContentWithHistory } = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/db/repositories/content.ts")).href
);
const { insertPublicFeedback } = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/db/repositories/feedback.ts")).href
);

function readRepoFile(relativePath) {
  return fs.readFileSync(path.join(projectRoot, relativePath), "utf8");
}

function createSqliteD1Adapter() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec(readRepoFile("d1/migrations/0001_kronabel_d1_init.sql"));
  sqlite.exec(readRepoFile("d1/migrations/0002_kronabel_d1_seed_v125.sql"));

  class BoundStmt {
    constructor(sql, values = []) {
      this.sql = sql;
      this.values = values;
    }
    bind(...args) {
      return new BoundStmt(this.sql, args);
    }
    async first() {
      const stmt = sqlite.prepare(this.sql);
      const row = stmt.get(...this.values);
      return row ?? null;
    }
    async all() {
      const stmt = sqlite.prepare(this.sql);
      const results = stmt.all(...this.values);
      return { results, success: true, meta: {} };
    }
    async run() {
      const stmt = sqlite.prepare(this.sql);
      const info = stmt.run(...this.values);
      return {
        results: [],
        success: true,
        meta: {
          changes: Number(info.changes ?? 0),
          last_row_id: Number(info.lastInsertRowid ?? 0),
        },
      };
    }
  }

  return {
    sqlite,
    d1: {
      prepare(sql) {
        return new BoundStmt(sql);
      },
      async batch(statements) {
        const out = [];
        sqlite.exec("BEGIN");
        try {
          for (const st of statements) {
            out.push(await st.run());
          }
          sqlite.exec("COMMIT");
          return out;
        } catch (err) {
          sqlite.exec("ROLLBACK");
          throw err;
        }
      },
      async exec(sql) {
        sqlite.exec(sql);
        return { count: 1, duration: 0 };
      },
    },
  };
}

test("Phase 15 Tahap 1 - Helper public-content stateless dan bebas cookies/auth/supabase", () => {
  const helperCode = readRepoFile("src/lib/cms/public-content.ts");
  const codeWithoutComments = helperCode.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  assert.doesNotMatch(
    codeWithoutComments,
    /from\s+["']next\/headers["']|cookies\(|cloudflare-access|d1-access-auth|admin-api|@\/lib\/supabase/,
    "public-content.ts harus bebas cookies(), auth admin, dan Supabase"
  );
  assert.match(helperCode, /resolveD1Database/);
  assert.match(helperCode, /getPublishedPageContent/);
  assert.match(helperCode, /getPublicSiteSetting/);

  for (const dynamicPublicPage of [
    "src/app/page.tsx",
    "src/app/dukungan/page.tsx",
    "src/app/tentang/page.tsx",
  ]) {
    const code = readRepoFile(dynamicPublicPage);
    assert.match(code, /@\/lib\/cms\/public-content/, `${dynamicPublicPage} harus memanggil D1 public-content`);
    assert.match(code, /getPublicPageContent/, `${dynamicPublicPage} harus memakai getPublicPageContent`);
    assert.doesNotMatch(code, /@\/lib\/supabase\/content/, `${dynamicPublicPage} tidak boleh memanggil supabase/content`);
    assert.match(code, /export const dynamic\s*=\s*["']force-dynamic["'];/);
  }
});

test("Phase 15 Tahap 1 - getPublicPageContent & getPublicSiteSettingValue D1 read, draft/private filter, merge & error fallback", async () => {
  const { sqlite, d1 } = createSqliteD1Adapter();
  const nowMs = Date.UTC(2026, 11, 24, 16, 0, 0);

  // 1) Membaca seed v1.2.5 yang berstatus published
  const heroFallback = {
    heading: "DEFAULT",
    ctaDownloadHref: "/unduh",
    ctaSupportHref: "/dukungan",
  };
  const hero = await getPublicPageContent("home.hero", heroFallback, { db: d1 });
  assert.equal(hero.heading, "KRONABEL");
  assert.equal(hero.ctaDownloadHref, "/unduh");

  const support = await getPublicPageContent("support.intro", { title: "DEFAULT", badge: "B" }, { db: d1 });
  assert.equal(support.title, "Dukung Pengembangan KRONABEL");
  assert.equal(support.badge, "Dukungan Pengembang");

  const about = await getPublicPageContent("about.intro", { title: "DEFAULT" }, { db: d1 });
  assert.equal(about.title, "Mengenal KRONABEL");

  // 2) Konten parsial dari admin merge rapi dengan fallback tanpa menghilangkan href default
  await saveSiteContentWithHistory(d1, null, "editor", {
    key: "home.hero",
    page: "beranda",
    section: "hero",
    title: "Hero Updated Partial",
    content: { heading: "KRONABEL CMS LIVE" },
    status: "published",
    nowMs,
  });
  const partialMerged = await getPublicPageContent("home.hero", heroFallback, { db: d1 });
  assert.equal(partialMerged.heading, "KRONABEL CMS LIVE");
  assert.equal(partialMerged.ctaDownloadHref, "/unduh");
  assert.equal(partialMerged.ctaSupportHref, "/dukungan");

  // 3) Konten berstatus 'draft' TIDAK boleh tampil di halaman publik (fallback ke defaultValue)
  await saveSiteContentWithHistory(d1, null, "editor", {
    key: "about.intro",
    page: "tentang",
    section: "intro",
    title: "Draft About",
    content: { title: "DRAFT RAHASIA" },
    status: "draft",
    nowMs: nowMs + 1000,
  });
  const draftFallback = { title: "Mengenal KRONABEL Default" };
  const aboutAfterDraft = await getPublicPageContent("about.intro", draftFallback, { db: d1 });
  assert.equal(aboutAfterDraft.title, "Mengenal KRONABEL Default");

  // 4) Pengaturan publik (is_public = 1) terbaca, sedangkan is_public = 0 ditolak
  const releaseSetting = await getPublicSiteSettingValue("release", { latestVersion: "0.0.0" }, { db: d1 });
  assert.equal(releaseSetting.latestVersion, "1.2.5");

  sqlite.prepare("UPDATE site_settings SET is_public = 0 WHERE key = 'donation'").run();
  const privateSetting = await getPublicSiteSettingValue(
    "donation",
    { platform: "Fallback", url: "https://example.invalid" },
    { db: d1 }
  );
  assert.equal(privateSetting.platform, "Fallback");

  // 5) Fallback aman saat DB gagal / melempar error
  const brokenDb = {
    prepare() {
      return {
        bind() {
          return {
            async first() {
              throw new Error("D1_SIMULATED_OUTAGE");
            },
          };
        },
      };
    },
  };
  const errFallback = await getPublicPageContent("home.hero", heroFallback, { db: brokenDb });
  assert.equal(errFallback.heading, "DEFAULT");
  assert.equal(errFallback.ctaDownloadHref, "/unduh");

  const errSettingFallback = await getPublicSiteSettingValue("general", { brandName: "SAFE" }, { db: brokenDb });
  assert.equal(errSettingFallback.brandName, "SAFE");
});

test("Phase 15 Tahap 1 - Repository insertPublicFeedback & kontrol keamanan dasar /api/feedback", async () => {
  const { d1 } = createSqliteD1Adapter();
  const nowMs = Date.UTC(2026, 11, 24, 16, 5, 0);

  // Validasi D1 repository insertPublicFeedback tetap siap pakai
  const saved = await insertPublicFeedback(d1, {
    name: "Guru Piket",
    email: "piket@sekolah.sch.id",
    category: "saran",
    message: "Aplikasi berjalan baik pada Windows 11.",
    ipHash: "0123456789abcdef0123456789abcdef",
    userAgent: "TestAgent/1.0",
    nowMs,
  });
  assert.equal(saved.status, "baru");
  assert.equal(saved.category, "saran");

  await assert.rejects(
    () =>
      insertPublicFeedback(d1, {
        category: "invalid_cat",
        message: "Pesan cukup panjang",
      }),
    /INVALID_INPUT/
  );
  await assert.rejects(
    () =>
      insertPublicFeedback(d1, {
        category: "bug",
        message: "abc",
      }),
    /INVALID_INPUT/
  );

  // Pastikan kontrol keamanan inti tetap aktif pada /api/feedback
  const feedbackRoute = readRepoFile("src/app/api/feedback/route.ts");
  assert.match(feedbackRoute, /checkRateLimit/);
  assert.match(feedbackRoute, /honeypot/);
  assert.match(feedbackRoute, /status:\s*503/);
});
