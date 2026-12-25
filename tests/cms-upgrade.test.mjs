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

const {
  DEFAULT_ABOUT_CONTENT,
  DEFAULT_CHANGELOG_CONTENT,
  DEFAULT_DOWNLOAD_CONTENT,
  DEFAULT_GUIDE_CONTENT,
  sanitizeAboutContent,
  sanitizeChangelogContent,
  sanitizeCmsImagePath,
  sanitizeDownloadContent,
  sanitizeGuideContent,
  validateAndSanitizeCmsPayload,
} = await import("../src/lib/cms/structured-content.ts");
const { getPublicPageContent } = await import("../src/lib/cms/public-content.ts");
const {
  listContentHistory,
  listSiteContentsForAdmin,
  saveSiteContentWithHistory,
} = await import("../src/lib/db/repositories/content.ts");

function createTestD1Adapter() {
  const sqlite = new DatabaseSync(":memory:");
  const migrationSql = fs.readFileSync(
    path.resolve("d1/migrations/0001_kronabel_d1_init.sql"),
    "utf8"
  );
  sqlite.exec(migrationSql);

  const makeStmt = (sql, bound = []) => ({
    bind: (...args) => makeStmt(sql, args),
    first: async () => sqlite.prepare(sql).get(...bound) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...bound) }),
    run: async () => {
      const info = sqlite.prepare(sql).run(...bound);
      return { success: true, meta: { changes: info.changes } };
    },
    _exec: () => sqlite.prepare(sql).run(...bound),
  });

  const db = {
    prepare: (sql) => makeStmt(sql),
    batch: async (stmts) => {
      sqlite.exec("BEGIN");
      try {
        const res = stmts.map((s) => s._exec());
        sqlite.exec("COMMIT");
        return res;
      } catch (err) {
        sqlite.exec("ROLLBACK");
        throw err;
      }
    },
  };

  return { db, sqlite };
}

test("CMS Sync - Unduh dan Tentang deskripsi ringkas tersinkronisasi tanpa menimpa nilai CMS", async () => {
  assert.equal(
    DEFAULT_DOWNLOAD_CONTENT.subtitle,
    "Gratis, bebas iklan, dan berjalan 100% offline di komputer sekolah."
  );

  const tentangCode = fs.readFileSync(path.resolve("src/app/tentang/page.tsx"), "utf8");
  assert.ok(!tentangCode.includes("Ketertiban waktu belajar dengan pengoperasian praktis"));
  assert.ok(!tentangCode.includes("100% Offline Lokal"));
  assert.ok(!tentangCode.includes("Gratis Tanpa Lisensi"));
  assert.ok(!tentangCode.includes("Dukungan Sukarela"));
  assert.ok(!tentangCode.includes("Dapatkan installer resmi dan ikuti panduan"));
  assert.ok(tentangCode.includes("ctaDownloadText"));
  assert.ok(tentangCode.includes("ctaGuideText"));

  const unduhCode = fs.readFileSync(path.resolve("src/app/unduh/page.tsx"), "utf8");
  assert.ok(!unduhCode.includes("Pelajari cara mengatur jadwal bel, menambahkan audio, dan mencadangkan database."));
  assert.ok(unduhCode.includes("max-w-3xl mx-auto bg-emerald-950 rounded-3xl p-5 sm:p-7"));

  const { db, sqlite } = createTestD1Adapter();
  try {
    sqlite.exec(
      "INSERT INTO admin_users (id, email, username, password_hash, password_salt, role) VALUES ('admin-1', 'admin@kronabel.invalid', 'admin1', 'h', 's', 'superadmin');"
    );
    await saveSiteContentWithHistory(db, "admin-1", "superadmin", {
      key: "download.header",
      page: "unduh",
      section: "header",
      title: "Pusat Unduhan",
      content: {
        ...DEFAULT_DOWNLOAD_CONTENT,
        subtitle: "",
        ctaGuideTitle: "Panduan Khusus",
      },
      status: "published",
    });

    const loaded = await getPublicPageContent("download.header", DEFAULT_DOWNLOAD_CONTENT, { db });
    const clean = sanitizeDownloadContent(loaded);
    assert.equal(clean.subtitle, "", "Nilai kosong dari CMS tidak boleh tertimpa fallback default");
    assert.equal(clean.ctaGuideTitle, "Panduan Khusus");
  } finally {
    sqlite.close();
  }
});

test("CMS Structured Content - Validasi URL gambar, Riwayat Versi CRUD/reorder, dan Panduan roundtrip D1", async () => {
  assert.equal(sanitizeCmsImagePath("/images/screenshot_real_compact.png"), "/images/screenshot_real_compact.png");
  assert.equal(sanitizeCmsImagePath("/api/media/guide-step-1.png"), "/api/media/guide-step-1.png");
  assert.equal(sanitizeCmsImagePath("javascript:alert(1)"), "");
  assert.equal(sanitizeCmsImagePath("https://evil.example.com/x.png"), "");
  assert.equal(sanitizeCmsImagePath("/images/../secret.png"), "");

  assert.throws(
    () =>
      validateAndSanitizeCmsPayload("guide.header", {
        sections: [{ id: "bad", title: "Bab X", imageUrl: "javascript:alert(1)" }],
      }),
    /INVALID_INPUT/
  );
  assert.throws(
    () => validateAndSanitizeCmsPayload("changelog.header", { versions: "not-an-array" }),
    /INVALID_INPUT/
  );
  assert.throws(
    () =>
      validateAndSanitizeCmsPayload("download.header", {
        installerDownloadUrl: "http://insecure.example.com/file.exe",
      }),
    /INVALID_INPUT/
  );

  const { db, sqlite } = createTestD1Adapter();
  try {
    // Seed admin user to satisfy FK if enforced
    sqlite.exec(
      "INSERT INTO admin_users (id, email, username, password_hash, password_salt, role) VALUES ('editor-1', 'editor@kronabel.invalid', 'editor1', 'h', 's', 'editor');"
    );

    // 1. Save Changelog with reordered & added version
    const customChangelog = validateAndSanitizeCmsPayload("changelog.header", {
      ...DEFAULT_CHANGELOG_CONTENT,
      subtitle: "Catatan rilis terbaru dari CMS.",
      versions: [
        {
          version: "1.2.6",
          date: "26 Desember 2026",
          badge: "Rilis Terbaru (Stabil)",
          badgeTone: "latest",
          isLatest: true,
          title: "Pembaruan Uji CMS",
          summary: "Simpan dan urutkan versi via CMS.",
          changes: [{ category: "Perbaikan", items: ["Item uji CMS"] }],
        },
        ...DEFAULT_CHANGELOG_CONTENT.versions.slice(0, 1).map((v) => ({ ...v, isLatest: false })),
      ],
    });

    await saveSiteContentWithHistory(db, "editor-1", "editor", {
      key: "changelog.header",
      page: "riwayat-versi",
      section: "header",
      title: "Riwayat Versi KRONABEL",
      content: customChangelog,
      status: "published",
    });

    // 2. Save Panduan with added & deleted/reordered chapters + supporting image
    const customGuide = validateAndSanitizeCmsPayload("guide.header", {
      ...DEFAULT_GUIDE_CONTENT,
      subtitle: "Panduan resmi dikelola melalui CMS.",
      sections: [
        {
          id: "pengenalan-cms",
          title: "0. Pengenalan Cepat",
          subtitle: "Bab tambahan dari CMS",
          paragraphs: ["Paragraf panduan CMS."],
          stepsTitle: "Langkah Cepat:",
          steps: ["Buka KRONABEL", "Pilih Profil"],
          imageUrl: "/images/screenshot_real_compact.png",
          imageCaption: "Tampilan aplikasi",
        },
        ...DEFAULT_GUIDE_CONTENT.sections.slice(0, 2),
      ],
    });

    await saveSiteContentWithHistory(db, "editor-1", "editor", {
      key: "guide.header",
      page: "panduan",
      section: "header",
      title: "Panduan Penggunaan KRONABEL",
      content: customGuide,
      status: "published",
    });

    const loadedChangelog = sanitizeChangelogContent(
      await getPublicPageContent("changelog.header", DEFAULT_CHANGELOG_CONTENT, { db })
    );
    assert.equal(loadedChangelog.subtitle, "Catatan rilis terbaru dari CMS.");
    assert.equal(loadedChangelog.versions.length, 2);
    assert.equal(loadedChangelog.versions[0].version, "1.2.6");
    assert.equal(loadedChangelog.versions[0].isLatest, true);
    assert.equal(loadedChangelog.versions[1].isLatest, false);

    const loadedGuide = sanitizeGuideContent(
      await getPublicPageContent("guide.header", DEFAULT_GUIDE_CONTENT, { db })
    );
    assert.equal(loadedGuide.subtitle, "Panduan resmi dikelola melalui CMS.");
    assert.equal(loadedGuide.sections.length, 3);
    assert.equal(loadedGuide.sections[0].id, "pengenalan-cms");
    assert.equal(loadedGuide.sections[0].imageUrl, "/images/screenshot_real_compact.png");

    // Empty array saved explicitly when deleting all items stays empty (no silent fallback overwrite)
    const emptyVersions = validateAndSanitizeCmsPayload("changelog.header", {
      ...DEFAULT_CHANGELOG_CONTENT,
      versions: [],
    });
    await saveSiteContentWithHistory(db, "editor-1", "editor", {
      key: "changelog.header",
      page: "riwayat-versi",
      section: "header",
      title: "Riwayat Versi KRONABEL",
      content: emptyVersions,
      status: "published",
    });
    const reloadedEmpty = sanitizeChangelogContent(
      await getPublicPageContent("changelog.header", DEFAULT_CHANGELOG_CONTENT, { db })
    );
    assert.equal(reloadedEmpty.versions.length, 0);

    // History trail recorded
    const history = await listContentHistory(db, "editor", "changelog.header");
    assert.equal(history.length, 2);
    const adminList = await listSiteContentsForAdmin(db, "editor");
    assert.equal(adminList.length, 2);

    // Sanitizer guarantees about/default fields exist
    const aboutClean = sanitizeAboutContent({ ...DEFAULT_ABOUT_CONTENT });
    assert.equal(aboutClean.ctaDownloadText, "Halaman Unduhan");
  } finally {
    sqlite.close();
  }
});
