import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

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
    return nextResolve(specifier, context);
  },
});

const {
  DONATION_POPUP_COPY,
  DONATION_POPUP_SESSION_KEY,
  getSafeDonationUrl,
  markDonationPopupSeen,
  shouldShowDonationPopup,
} = await import(pathToFileURL(path.join(projectRoot, "src/lib/ui/donation-popup.ts")).href);

const { SITE_CONFIG } = await import(pathToFileURL(path.join(projectRoot, "src/config/site.ts")).href);

function createMockSessionStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, val) {
      map.set(key, String(val));
    },
  };
}

test("Donation Pop-up - Muncul tepat 1x per sesi termasuk di /unduh dan tidak muncul ulang saat pindah halaman", () => {
  const storage = createMockSessionStorage();

  // Sesi baru pada /unduh (atau /) harus menampilkan pop-up
  assert.equal(
    shouldShowDonationPopup({ pathname: "/unduh", storage, shownInMemory: false }),
    true
  );

  // Setelah ditandai muncul/ditutup, perpindahan ke /, /tentang, /dukungan tidak memunculkan lagi
  markDonationPopupSeen(storage);
  assert.equal(storage.getItem(DONATION_POPUP_SESSION_KEY), "1");

  for (const nextPath of ["/", "/tentang", "/dukungan", "/panduan", "/unduh"]) {
    assert.equal(
      shouldShowDonationPopup({ pathname: nextPath, storage, shownInMemory: false }),
      false,
      `Pop-up tidak boleh muncul ulang pada ${nextPath} dalam sesi yang sama`
    );
  }
});

test("Donation Pop-up - Tetap aman saat sessionStorage melempar error (mode privat) dan non-aktif di /admin", () => {
  const throwingStorage = {
    getItem() {
      throw new Error("SecurityError: sessionStorage blocked");
    },
    setItem() {
      throw new Error("SecurityError: sessionStorage blocked");
    },
  };

  assert.doesNotThrow(() => markDonationPopupSeen(throwingStorage));
  assert.equal(
    shouldShowDonationPopup({ pathname: "/", storage: throwingStorage, shownInMemory: false }),
    true
  );
  assert.equal(
    shouldShowDonationPopup({ pathname: "/unduh", storage: throwingStorage, shownInMemory: true }),
    false
  );

  const cleanStorage = createMockSessionStorage();
  for (const adminPath of ["/admin", "/admin/login", "/admin/konten", "/admin/users"]) {
    assert.equal(
      shouldShowDonationPopup({ pathname: adminPath, storage: cleanStorage, shownInMemory: false }),
      false,
      `Pop-up donasi dilarang tampil pada rute admin ${adminPath}`
    );
  }
});

test("Donation Pop-up - Copy sukarela, tombol tutup X / Nanti Saja, tautan Saweria resmi, A11y & reduced motion", () => {
  assert.equal(DONATION_POPUP_COPY.ctaLabel, "Dukung Pengembang");
  assert.equal(DONATION_POPUP_COPY.dismissLabel, "Nanti Saja");
  assert.ok(DONATION_POPUP_COPY.message.includes("sukarela"));
  assert.ok(DONATION_POPUP_COPY.message.includes("tidak ada kewajiban untuk berdonasi"));
  assert.equal(getSafeDonationUrl(), SITE_CONFIG.donation.url);
  assert.ok(getSafeDonationUrl().startsWith("https://saweria.co/"));
  assert.equal(
    getSafeDonationUrl("https://saweria.co/customdev"),
    "https://saweria.co/customdev"
  );
  assert.equal(getSafeDonationUrl("http://evil.invalid"), SITE_CONFIG.donation.url);

  const popupSource = fs.readFileSync(
    path.join(projectRoot, "src/components/DonationSupportPopup.tsx"),
    "utf8"
  );
  const layoutSource = fs.readFileSync(path.join(projectRoot, "src/app/layout.tsx"), "utf8");

  assert.ok(popupSource.includes('role="dialog"'));
  assert.ok(popupSource.includes('aria-modal="true"'));
  assert.ok(popupSource.includes('event.key === "Escape"'));
  assert.ok(popupSource.includes("motion-reduce:transition-none"));
  assert.ok(popupSource.includes('rel="noopener noreferrer"'));
  assert.ok(layoutSource.includes("<DonationSupportPopup"));
});

test("Responsive Web & Admin UI - Kontrak viewport mobile 360px+, touch target >=44px, dan anti-overflow", () => {
  const globalsCss = fs.readFileSync(path.join(projectRoot, "src/app/globals.css"), "utf8");
  const navbarTsx = fs.readFileSync(path.join(projectRoot, "src/components/Navbar.tsx"), "utf8");
  const homeTsx = fs.readFileSync(path.join(projectRoot, "src/app/page.tsx"), "utf8");
  const downloadTsx = fs.readFileSync(path.join(projectRoot, "src/app/unduh/page.tsx"), "utf8");
  const aboutTsx = fs.readFileSync(path.join(projectRoot, "src/app/tentang/page.tsx"), "utf8");
  const supportTsx = fs.readFileSync(path.join(projectRoot, "src/app/dukungan/page.tsx"), "utf8");
  const adminShellTsx = fs.readFileSync(
    path.join(projectRoot, "src/components/admin/AdminShell.tsx"),
    "utf8"
  );

  assert.ok(globalsCss.includes("overflow-x: hidden;"));
  assert.ok(navbarTsx.includes('aria-controls="mobile-nav-drawer"'));
  assert.ok(navbarTsx.includes("min-h-[44px]"));
  assert.ok(homeTsx.includes("max-w-[800px]"));
  assert.ok(!homeTsx.includes('w-[800px]"'));
  assert.ok(homeTsx.includes("right-2 top-2"));
  assert.ok(downloadTsx.includes("inline-block max-w-full"));
  assert.ok(downloadTsx.includes("break-words"));
  assert.ok(downloadTsx.includes("min-h-[48px]"));
  assert.ok(aboutTsx.includes("min-h-[44px]"));
  assert.ok(supportTsx.includes("p-5 sm:p-10 lg:p-12"));
  assert.ok(adminShellTsx.includes("overflow-x-hidden"));
  assert.ok(adminShellTsx.includes("max-w-[85vw]"));
  assert.ok(adminShellTsx.includes("z-[45]"));
  assert.ok(adminShellTsx.includes('aria-controls="admin-mobile-sidebar"'));
  assert.ok(adminShellTsx.includes('event.key === "Escape"'));
});
