import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

/**
 * Konfigurasi OpenNext Cloudflare Adapter untuk Website KRONABEL (Phase 18).
 * - staticAssetsIncrementalCache + enableCacheInterception menyajikan rute statis non-CMS
 *   (/unduh, /panduan, /privasi, /riwayat-versi, /masukan, /robots.txt, /sitemap.xml)
 *   langsung dari Workers ASSETS tanpa mengeksekusi SSR server function.
 * - Halaman CMS (/, /dukungan, /tentang) dan seluruh /admin/* memakai `force-dynamic`
 *   sehingga tidak masuk prerender-manifest dan tidak di-intercept oleh cache statis.
 */
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true,
  routePreloadingBehavior: "none",
});
