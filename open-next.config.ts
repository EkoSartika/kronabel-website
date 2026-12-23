import { defineCloudflareConfig } from "@opennextjs/cloudflare";

/**
 * Konfigurasi OpenNext Cloudflare Adapter untuk Website KRONABEL.
 * Catatan: Incremental Cache dapat diaktifkan dengan R2 bucket di masa depan
 * bila diperlukan, namun default tanpa R2 menjaga konfigurasi nol-biaya awal.
 */
export default defineCloudflareConfig({
  routePreloadingBehavior: "none",
});
