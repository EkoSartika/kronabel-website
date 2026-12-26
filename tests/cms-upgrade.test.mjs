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
  DEFAULT_FEEDBACK_CONTENT,
  DEFAULT_GUIDE_CONTENT,
  DEFAULT_PRIVACY_CONTENT,
  DEFAULT_SUPPORT_CONTENT,
  sanitizeAboutContent,
  sanitizeChangelogContent,
  sanitizeCmsImagePath,
  sanitizeDownloadContent,
  sanitizeFeedbackContent,
  sanitizeGuideContent,
  sanitizePrivacyContent,
  sanitizeSupportContent,
  validateAndSanitizeCmsPayload,
} = await import("../src/lib/cms/structured-content.ts");
const { SITE_CONFIG } = await import("../src/config/site.ts");
const {
  DEFAULT_FOOTER_CONTENT,
  DEFAULT_HOME_ADVANTAGES_CONTENT,
  DEFAULT_HOME_CTA_BOTTOM_CONTENT,
  DEFAULT_HOME_FAQ_CONTENT,
  DEFAULT_HOME_FEATURES_CONTENT,
  DEFAULT_HOME_HERO_CONTENT,
  DEFAULT_HOME_REQUIREMENTS_CONTENT,
  DEFAULT_HOME_STEPS_CONTENT,
  sanitizeFooterContent,
  sanitizeHomeAdvantagesContent,
  sanitizeHomeCtaBottomContent,
  sanitizeHomeFaqContent,
  sanitizeHomeFeaturesContent,
  sanitizeHomeHeroContent,
  sanitizeHomeRequirementsContent,
  sanitizeHomeStepsContent,
} = await import("../src/lib/cms/home-footer-content.ts");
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

    // 3. Saran & Masukan (feedback.intro) roundtrip + fallback
    const customFeedback = validateAndSanitizeCmsPayload("feedback.intro", {
      ...DEFAULT_FEEDBACK_CONTENT,
      title: "Kirim Saran KRONABEL Sekolah",
      subtitle: "Sampaikan masukan langsung ke tim.",
      instructionText: "Sertakan versi Windows saat melapor.",
      submitButtonText: "Kirim Masukan Uji",
      successTitle: "Masukan Sudah Kami Terima",
      successMessage: "Terima kasih atas kontribusi Anda.",
      successButtonText: "Buat Masukan Baru",
    });
    await saveSiteContentWithHistory(db, "editor-1", "editor", {
      key: "feedback.intro",
      page: "masukan",
      section: "intro",
      title: "Saran & Masukan KRONABEL",
      content: customFeedback,
      status: "published",
    });
    const loadedFeedback = sanitizeFeedbackContent(
      await getPublicPageContent("feedback.intro", DEFAULT_FEEDBACK_CONTENT, { db })
    );
    assert.equal(loadedFeedback.title, "Kirim Saran KRONABEL Sekolah");
    assert.equal(loadedFeedback.submitButtonText, "Kirim Masukan Uji");
    assert.equal(loadedFeedback.successTitle, "Masukan Sudah Kami Terima");
  } finally {
    sqlite.close();
  }
});

test("Navigasi Publik, Urutan Tab CMS, Editor Saran, dan Sidebar Admin", () => {
  // 1. Urutan menu utama website publik
  assert.deepEqual(
    SITE_CONFIG.navLinks.map((item) => [item.name, item.href]),
    [
      ["Beranda", "/"],
      ["Panduan", "/panduan"],
      ["Riwayat Versi", "/riwayat-versi"],
      ["Tentang", "/tentang"],
      ["Unduh", "/unduh"],
      ["Saran", "/masukan"],
    ]
  );

  // 2. Urutan 9 tab CMS menyamai struktur satu pusat pengelolaan konten (termasuk Privasi sebelum Footer)
  const kontenCode = fs.readFileSync(path.join(projectRoot, "src/app/admin/konten/page.tsx"), "utf8");
  const tabLabels = [...kontenCode.matchAll(/label:\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(tabLabels.slice(0, 9), [
    "Beranda",
    "Panduan",
    "Riwayat Versi",
    "Tentang",
    "Unduh",
    "Saran",
    "Dukungan",
    "Privasi",
    "Footer",
  ]);
  assert.match(kontenCode, /"feedback\.intro"/);
  assert.match(kontenCode, /"privacy\.header"/);
  assert.ok(kontenCode.includes("Editor Konten Website (CMS)"));
  assert.ok(
    !kontenCode.includes("Kelola teks, subjudul, tombol, dan media seluruh halaman publik KRONABEL."),
    "Keterangan di bawah judul CMS harus dihapus"
  );

  // 3. Sidebar admin meniadakan Halaman, Pustaka Media, dan Pengaturan; Dashboard tanpa link /admin/pengaturan
  const adminShell = fs.readFileSync(path.join(projectRoot, "src/components/admin/AdminShell.tsx"), "utf8");
  assert.doesNotMatch(adminShell, /\/admin\/halaman|\/admin\/media|Pustaka Media|\/admin\/pengaturan|name:\s*"Pengaturan"/);
  assert.match(adminShell, /\/admin\/konten/);
  assert.match(adminShell, /\/admin\/masukan/);

  const adminHome = fs.readFileSync(path.join(projectRoot, "src/app/admin/page.tsx"), "utf8");
  assert.doesNotMatch(adminHome, /\/admin\/media|Pustaka Media|\/admin\/pengaturan/);
  assert.equal(fs.existsSync(path.join(projectRoot, "src/app/admin/media/page.tsx")), false);

  // 4. Halaman /masukan membaca CMS + revalidatePath + validasi menolak payload Saran invalid
  const masukanPage = fs.readFileSync(path.join(projectRoot, "src/app/masukan/page.tsx"), "utf8");
  assert.match(masukanPage, /getPublicPageContent/);
  assert.match(masukanPage, /"feedback\.intro"/);
  const contentApi = fs.readFileSync(path.join(projectRoot, "src/app/api/admin/content/route.ts"), "utf8");
  assert.match(contentApi, /revalidatePath\(["']\/masukan["']\)/);

  assert.throws(
    () => validateAndSanitizeCmsPayload("feedback.intro", { title: "   ", submitButtonText: "Kirim" }),
    /INVALID_INPUT/
  );
  assert.throws(
    () => validateAndSanitizeCmsPayload("feedback.intro", { title: "Saran", submitButtonText: "   " }),
    /INVALID_INPUT/
  );

  // 5. Layout halaman /masukan satu kolom penuh tanpa kartu sidebar Privasi Pengguna & Kendala Teknis
  const feedbackFormCode = fs.readFileSync(path.join(projectRoot, "src/components/FeedbackForm.tsx"), "utf8");
  assert.doesNotMatch(feedbackFormCode, /Privasi Pengguna|Mengalami Kendala Teknis|Buka Solusi Masalah|lg:col-span-8|lg:col-span-4/);
  assert.match(feedbackFormCode, /max-w-\[1200px\]/);
  assert.match(feedbackFormCode, /\/api\/feedback/);
  assert.match(feedbackFormCode, /cms\.privacyNote/);
});

test("Upgrade CMS Beranda Lengkap (7 section) & Footer CMS Roundtrip + Fallback + Validasi", async () => {
  // 1. Kompatibilitas data lama (parsial) -> fallback aman tanpa kehilangan nilai tersimpan
  const legacyHero = sanitizeHomeHeroContent({
    heading: "KRONABEL Sekolah",
    tagline: "Bel Sekolah Presisi",
    previewImage: "/images/screenshot_real_compact.png",
  });
  assert.equal(legacyHero.heading, "KRONABEL Sekolah");
  assert.equal(legacyHero.subheadline, DEFAULT_HOME_HERO_CONTENT.subheadline);
  assert.equal(legacyHero.badgeTopRight, DEFAULT_HOME_HERO_CONTENT.badgeTopRight);

  const legacyCta = sanitizeHomeCtaBottomContent({
    title: "CTA Tersimpan",
    description: "Deskripsi lama",
  });
  assert.equal(legacyCta.enabled, false, "CTA Bawah lama tanpa enabled wajib tetap nonaktif");
  assert.equal(legacyCta.title, "CTA Tersimpan");

  const legacyFooter = sanitizeFooterContent({
    brandName: "KRONABEL",
    brandSubtitle: "Tagline Lama",
    copyrightText: "© 2026 KRONABEL",
  });
  assert.equal(legacyFooter.logoUrl, "/logo-kronabel.png");
  assert.equal(legacyFooter.appImageUrl, "/images/screenshot_real_compact.png");
  assert.equal(legacyFooter.navLinks.length, DEFAULT_FOOTER_CONTENT.navLinks.length);
  assert.equal(legacyFooter.saweriaUrl, DEFAULT_FOOTER_CONTENT.saweriaUrl);

  // 2. Validasi menolak input berbahaya / kosong
  assert.throws(
    () => validateAndSanitizeCmsPayload("home.hero", { heading: "KRONABEL", previewImage: "https://evil.invalid/x.png" }),
    /INVALID_INPUT/
  );
  assert.throws(
    () => validateAndSanitizeCmsPayload("home.advantages", { title: "Keunggulan", items: [{ title: "" }] }),
    /INVALID_INPUT/
  );
  assert.throws(
    () => validateAndSanitizeCmsPayload("home.requirements", { title: "Spek", items: [{ label: "RAM", value: "" }] }),
    /INVALID_INPUT/
  );
  assert.throws(
    () => validateAndSanitizeCmsPayload("home.faq", { title: "FAQ", items: [{ q: "Tanya?", a: "" }] }),
    /INVALID_INPUT/
  );
  assert.throws(
    () =>
      validateAndSanitizeCmsPayload("footer.general", {
        brandName: "KRONABEL",
        copyrightText: "© 2026",
        saweriaUrl: "http://saweria.co/insecure",
      }),
    /INVALID_INPUT/
  );
  assert.throws(
    () =>
      validateAndSanitizeCmsPayload("footer.general", {
        brandName: "KRONABEL",
        copyrightText: "© 2026",
        navLinks: [{ name: "XSS", href: "javascript:alert(1)" }],
      }),
    /INVALID_INPUT/
  );

  // 3. Roundtrip D1 seluruh 7 key Beranda + Footer
  const { db, sqlite } = createTestD1Adapter();
  try {
    sqlite.exec(
      "INSERT INTO admin_users (id, email, username, password_hash, password_salt, role) VALUES ('editor-hf', 'editor-hf@example.invalid', 'editor_hf', 'h', 's', 'editor');"
    );

    const payloads = [
      ["home.hero", "hero", validateAndSanitizeCmsPayload("home.hero", { ...DEFAULT_HOME_HERO_CONTENT, subheadline: "Subjudul Hero CMS", badgeTopRight: "Ringkas CMS" })],
      ["home.advantages", "advantages", validateAndSanitizeCmsPayload("home.advantages", { ...DEFAULT_HOME_ADVANTAGES_CONTENT, title: "Keunggulan CMS", items: [...DEFAULT_HOME_ADVANTAGES_CONTENT.items, { icon: "check", tone: "gold", title: "Mudah Dipakai", description: "Cocok untuk tata usaha." }] })],
      ["home.features", "features", validateAndSanitizeCmsPayload("home.features", { ...DEFAULT_HOME_FEATURES_CONTENT, title: "Fitur CMS", items: DEFAULT_HOME_FEATURES_CONTENT.items.slice(0, 3) })],
      ["home.steps", "steps", validateAndSanitizeCmsPayload("home.steps", { ...DEFAULT_HOME_STEPS_CONTENT, title: "3 Langkah CMS", items: [{ title: "Langkah A", description: "Desc A" }] })],
      ["home.requirements", "requirements", validateAndSanitizeCmsPayload("home.requirements", { ...DEFAULT_HOME_REQUIREMENTS_CONTENT, title: "Spek CMS", items: [{ label: "OS", value: "Windows 11", note: "64-bit" }] })],
      ["home.faq", "faq", validateAndSanitizeCmsPayload("home.faq", { ...DEFAULT_HOME_FAQ_CONTENT, title: "FAQ CMS", items: [{ q: "Pertanyaan CMS?", a: "Jawaban CMS lengkap." }] })],
      ["home.cta_bottom", "cta_bottom", validateAndSanitizeCmsPayload("home.cta_bottom", { ...DEFAULT_HOME_CTA_BOTTOM_CONTENT, enabled: true, title: "CTA Aktif CMS" })],
      ["footer.general", "footer", validateAndSanitizeCmsPayload("footer.general", { ...DEFAULT_FOOTER_CONTENT, brandName: "KRONABEL EDU", navTitle: "Menu Footer CMS", navLinks: [{ name: "Beranda", href: "/" }, { name: "Saran", href: "/masukan" }], copyrightText: "© 2026 KRONABEL EDU." })],
    ];

    for (const [key, section, content] of payloads) {
      await saveSiteContentWithHistory(db, "editor-hf", "editor", {
        key,
        page: key === "footer.general" ? "footer" : "beranda",
        section,
        title: `Judul ${key}`,
        content,
        status: "published",
      });
    }

    assert.equal(sanitizeHomeHeroContent(await getPublicPageContent("home.hero", DEFAULT_HOME_HERO_CONTENT, { db })).subheadline, "Subjudul Hero CMS");
    assert.equal(sanitizeHomeAdvantagesContent(await getPublicPageContent("home.advantages", DEFAULT_HOME_ADVANTAGES_CONTENT, { db })).items.length, 5);
    assert.equal(sanitizeHomeFeaturesContent(await getPublicPageContent("home.features", DEFAULT_HOME_FEATURES_CONTENT, { db })).items.length, 3);
    assert.equal(sanitizeHomeStepsContent(await getPublicPageContent("home.steps", DEFAULT_HOME_STEPS_CONTENT, { db })).items.length, 1);
    assert.equal(sanitizeHomeRequirementsContent(await getPublicPageContent("home.requirements", DEFAULT_HOME_REQUIREMENTS_CONTENT, { db })).items[0].value, "Windows 11");
    assert.equal(sanitizeHomeFaqContent(await getPublicPageContent("home.faq", DEFAULT_HOME_FAQ_CONTENT, { db })).items[0].q, "Pertanyaan CMS?");
    assert.equal(sanitizeHomeCtaBottomContent(await getPublicPageContent("home.cta_bottom", DEFAULT_HOME_CTA_BOTTOM_CONTENT, { db })).enabled, true);
    const loadedFooter = sanitizeFooterContent(await getPublicPageContent("footer.general", DEFAULT_FOOTER_CONTENT, { db }));
    assert.equal(loadedFooter.brandName, "KRONABEL EDU");
    assert.equal(loadedFooter.navLinks.length, 2);

    // 4. Kontrak Integrasi SSR page.tsx, layout.tsx, Footer.tsx & Editor komponen
    const homeCode = fs.readFileSync(path.join(projectRoot, "src/app/page.tsx"), "utf8");
    for (const key of ["home.hero", "home.advantages", "home.features", "home.steps", "home.requirements", "home.faq", "home.cta_bottom"]) {
      assert.match(homeCode, new RegExp(`"${key}"`));
    }
    const layoutCode = fs.readFileSync(path.join(projectRoot, "src/app/layout.tsx"), "utf8");
    assert.match(layoutCode, /"footer\.general"/);
    assert.match(layoutCode, /<Footer content=\{footerContent\} \/>/);
    const footerCode = fs.readFileSync(path.join(projectRoot, "src/components/Footer.tsx"), "utf8");
    assert.match(footerCode, /cms\.navTitle/);
    assert.match(footerCode, /cms\.saweriaUrl/);
    assert.ok(fs.existsSync(path.join(projectRoot, "src/components/admin/HomeCmsEditor.tsx")));
    assert.ok(fs.existsSync(path.join(projectRoot, "src/components/admin/FooterCmsEditor.tsx")));
    assert.ok(fs.existsSync(path.join(projectRoot, "src/components/admin/PrivacyCmsEditor.tsx")));
  } finally {
    sqlite.close();
  }
});

test("Restrukturisasi CMS 9 Tab - Unduh (SHA-256 & GitHub), Dukungan (Status & Saweria), dan Privasi CMS", async () => {
  // 1. Kompatibilitas mundur data download.header & support.intro lama
  const legacyDownload = sanitizeDownloadContent({
    title: "Unduh Kronabel v1.2.5",
    installerFilename: "KRONABEL_Setup_v1.2.5.exe",
  });
  assert.equal(legacyDownload.latestVersion, DEFAULT_DOWNLOAD_CONTENT.latestVersion);
  assert.equal(legacyDownload.installerSha256, DEFAULT_DOWNLOAD_CONTENT.installerSha256);
  assert.equal(legacyDownload.githubReleaseUrl, DEFAULT_DOWNLOAD_CONTENT.githubReleaseUrl);

  const legacySupport = sanitizeSupportContent({
    title: "Dukung KRONABEL",
    buttonText: "Dukung Sekarang",
  });
  assert.equal(legacySupport.supportStatus, "active");
  assert.equal(legacySupport.saweriaUrl, DEFAULT_SUPPORT_CONTENT.saweriaUrl);

  // 2. Validasi menolak SHA-256 cacat, URL tidak aman, atau bagian Privasi tanpa judul
  assert.throws(
    () =>
      validateAndSanitizeCmsPayload("download.header", {
        ...DEFAULT_DOWNLOAD_CONTENT,
        installerSha256: "bukan-sha256-valid",
      }),
    /INVALID_INPUT/
  );
  assert.throws(
    () =>
      validateAndSanitizeCmsPayload("download.header", {
        ...DEFAULT_DOWNLOAD_CONTENT,
        githubReleaseUrl: "javascript:alert(1)",
      }),
    /INVALID_INPUT/
  );
  assert.throws(
    () =>
      validateAndSanitizeCmsPayload("support.intro", {
        ...DEFAULT_SUPPORT_CONTENT,
        saweriaUrl: "http://saweria.co/tidak-https",
      }),
    /INVALID_INPUT/
  );
  assert.throws(
    () =>
      validateAndSanitizeCmsPayload("privacy.header", {
        ...DEFAULT_PRIVACY_CONTENT,
        sections: [{ id: "bad", icon: "shield", title: "   ", description: "x", items: [] }],
      }),
    /INVALID_INPUT/
  );

  // 3. Roundtrip D1 untuk download.header, support.intro, dan privacy.header (+ Draft fallback)
  const { db, sqlite } = createTestD1Adapter();
  try {
    sqlite.exec(
      "INSERT INTO admin_users (id, email, username, password_hash, password_salt, role) VALUES ('editor-restruct', 'editor-r@example.invalid', 'editor_r', 'h', 's', 'editor');"
    );

    const customSha = "a".repeat(64);
    await saveSiteContentWithHistory(db, "editor-restruct", "editor", {
      key: "download.header",
      page: "unduh",
      section: "header",
      title: "Unduhan v1.2.6",
      content: validateAndSanitizeCmsPayload("download.header", {
        ...DEFAULT_DOWNLOAD_CONTENT,
        latestVersion: "1.2.6",
        releaseDate: "30 Desember 2026",
        installerSha256: customSha,
        githubReleaseUrl: "https://github.com/EkoSartika/kronabel/releases/tag/v1.2.6",
      }),
      status: "published",
    });

    await saveSiteContentWithHistory(db, "editor-restruct", "editor", {
      key: "support.intro",
      page: "dukungan",
      section: "intro",
      title: "Dukungan Uji",
      content: validateAndSanitizeCmsPayload("support.intro", {
        ...DEFAULT_SUPPORT_CONTENT,
        supportStatus: "inactive",
        saweriaUrl: "https://saweria.co/kronabel-uji",
        buttonText: "Kirim Dukungan",
      }),
      status: "published",
    });

    await saveSiteContentWithHistory(db, "editor-restruct", "editor", {
      key: "privacy.header",
      page: "privasi",
      section: "header",
      title: "Kebijakan Privasi Uji",
      content: validateAndSanitizeCmsPayload("privacy.header", {
        ...DEFAULT_PRIVACY_CONTENT,
        lastUpdated: "26 Desember 2026",
        sections: [
          ...DEFAULT_PRIVACY_CONTENT.sections,
          {
            id: "bagian-tambahan",
            icon: "file",
            title: "5. Kebijakan Retensi Log",
            description: "Log sistem dibersihkan berkala.",
            items: ["Retensi: Maksimal 30 hari."],
            note: "Catatan retensi tambahan.",
          },
        ],
      }),
      status: "published",
    });

    const loadedDl = sanitizeDownloadContent(await getPublicPageContent("download.header", DEFAULT_DOWNLOAD_CONTENT, { db }));
    assert.equal(loadedDl.latestVersion, "1.2.6");
    assert.equal(loadedDl.installerSha256, customSha);
    assert.equal(loadedDl.githubReleaseUrl, "https://github.com/EkoSartika/kronabel/releases/tag/v1.2.6");

    const loadedSupport = sanitizeSupportContent(await getPublicPageContent("support.intro", DEFAULT_SUPPORT_CONTENT, { db }));
    assert.equal(loadedSupport.supportStatus, "inactive");
    assert.equal(loadedSupport.saweriaUrl, "https://saweria.co/kronabel-uji");
    assert.equal(loadedSupport.buttonText, "Kirim Dukungan");

    const loadedPrivacy = sanitizePrivacyContent(await getPublicPageContent("privacy.header", DEFAULT_PRIVACY_CONTENT, { db }));
    assert.equal(loadedPrivacy.lastUpdated, "26 Desember 2026");
    assert.equal(loadedPrivacy.sections.length, 5);
    assert.equal(loadedPrivacy.sections[4].note, "Catatan retensi tambahan.");

    // Uji Draft privasi fallback ke default
    await saveSiteContentWithHistory(db, "editor-restruct", "editor", {
      key: "privacy.header",
      page: "privasi",
      section: "header",
      title: "Draft Privasi",
      content: validateAndSanitizeCmsPayload("privacy.header", {
        ...DEFAULT_PRIVACY_CONTENT,
        title: "PRIVASI DRAFT RAHASIA",
      }),
      status: "draft",
    });
    const draftFallbackPrivacy = sanitizePrivacyContent(
      await getPublicPageContent("privacy.header", DEFAULT_PRIVACY_CONTENT, { db })
    );
    assert.equal(draftFallbackPrivacy.title, DEFAULT_PRIVACY_CONTENT.title);

    // 4. Verifikasi sumber halaman publik membaca CMS
    const privasiPage = fs.readFileSync(path.join(projectRoot, "src/app/privasi/page.tsx"), "utf8");
    assert.match(privasiPage, /getPublicPageContent\("privacy\.header"/);
    const unduhPage = fs.readFileSync(path.join(projectRoot, "src/app/unduh/page.tsx"), "utf8");
    assert.match(unduhPage, /content\.githubReleaseUrl/);
    assert.doesNotMatch(unduhPage, /Checksum SHA-256 Installer/);
    assert.doesNotMatch(unduhPage, /CopyHashButton/);
    assert.doesNotMatch(unduhPage, /content\.installerSha256/);
    const dukunganPage = fs.readFileSync(path.join(projectRoot, "src/app/dukungan/page.tsx"), "utf8");
    assert.match(dukunganPage, /support\.saweriaUrl/);
    assert.match(dukunganPage, /support\.supportStatus/);
  } finally {
    sqlite.close();
  }
});

test("CHK-RESTRUCT - Single Source of Truth Identitas Merek Global pada footer.general & Isolasi Hero", () => {
  const globalConfigCode = fs.readFileSync(path.join(projectRoot, "src/lib/cms/global-config.ts"), "utf8");
  assert.match(globalConfigCode, /getGlobalBrandIdentity/);
  assert.match(globalConfigCode, /"footer\.general"/);

  const layoutCode = fs.readFileSync(path.join(projectRoot, "src/app/layout.tsx"), "utf8");
  assert.match(layoutCode, /export async function generateMetadata\(\)/);
  assert.match(layoutCode, /getGlobalBrandIdentity\(\)/);
  assert.match(layoutCode, /brandName=\{footerContent\.brandName\}/);
  assert.match(layoutCode, /brandSubtitle=\{footerContent\.brandSubtitle\}/);
  assert.match(layoutCode, /logoUrl=\{footerContent\.logoUrl\}/);
  assert.match(layoutCode, /<Footer content=\{footerContent\} \/>/);

  const jsonLdCode = fs.readFileSync(path.join(projectRoot, "src/components/JsonLd.tsx"), "utf8");
  assert.match(jsonLdCode, /getGlobalBrandIdentity/);
  assert.match(jsonLdCode, /brand\.brandName/);
  assert.match(jsonLdCode, /brand\.logoUrl/);

  const popupCode = fs.readFileSync(path.join(projectRoot, "src/components/DonationSupportPopup.tsx"), "utf8");
  assert.match(popupCode, /Dukung Pengembangan \$\{brandName\}/);

  const homeEditorCode = fs.readFileSync(path.join(projectRoot, "src/components/admin/HomeCmsEditor.tsx"), "utf8");
  assert.ok(!homeEditorCode.includes("Judul Aplikasi"), "Hero tidak boleh dilabeli Judul Aplikasi global");
  assert.ok(homeEditorCode.includes("Judul Utama Hero"));
  assert.match(homeEditorCode, /Identitas merek global.*dikelola di tab Footer/);

  const homePageCode = fs.readFileSync(path.join(projectRoot, "src/app/page.tsx"), "utf8");
  assert.match(homePageCode, /export async function generateMetadata\(\)/);
  assert.ok(!homePageCode.includes("<Navbar"), "page.tsx tidak boleh merender sumber identitas global terpisah");
});
