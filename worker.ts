// Custom Cloudflare Worker entrypoint yang membungkus OpenNext handler
// serta mengekspor Durable Object RateLimiterDO berbasis SQLite.

// @ts-ignore Berkas ./.open-next/worker.js dihasilkan saat build OpenNext Cloudflare
import { default as openNextHandler } from "./.open-next/worker.js";

export { RateLimiterDO } from "./src/lib/security/rate-limiter-do";

// Re-ekspor Durable Objects bawaan OpenNext bila digunakan oleh build output
// @ts-ignore Berkas ./.open-next/worker.js dihasilkan saat build OpenNext Cloudflare
export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from "./.open-next/worker.js";

export default {
  fetch: openNextHandler.fetch,
};
