# Panduan Konfigurasi & Parity Cloudflare Workers Production (`kronabel.my.id`)

Dokumen ini menjadi acuan transisi konfigurasi dari `env.preview` ke `env.production` saat Project Owner menyetujui penyediaan infrastruktur Production (Phase 16/17).

## 1. Perbandingan Preview vs Production Target

| Komponen | `env.preview` (`kronabel-website-preview`) | `env.production` (`kronabel-website`) |
| --- | --- | --- |
| Hostname | `kronabel-website-preview.sartikamuhammadeko.workers.dev` | `kronabel.my.id` (utama), redirect `www.kronabel.my.id` -> `https://kronabel.my.id` |
| D1 Database (`DB`) | `kronabel-db-preview` (`f4a0c2b6-8a71-4a20-baee-83a25e752a90`) | `kronabel-db` (database Production terpisah) |
| Durable Object | `RATE_LIMITER` (`RateLimiterDO`) | `RATE_LIMITER` (`RateLimiterDO`) |
| R2 Bucket (`MEDIA_BUCKET`) | Opsional / belum aktif (`503`) | `kronabel-media` *(jika R2 Dashboard diaktifkan)* |
| Cloudflare Access App | `KRONABEL CMS Preview Admin Paths` | `KRONABEL CMS Production` (`/admin*`, `/api/admin*` di `kronabel.my.id`) |
| Canonical `SITE_CONFIG.siteUrl` | `https://kronabel.my.id` | `https://kronabel.my.id` |
| Secrets (`wrangler secret put`) | `RATE_LIMIT_SALT`, `ADMIN_SETUP_SECRET` | `RATE_LIMIT_SALT` (>=32 char acak baru), `ADMIN_SETUP_SECRET` (>=32 char acak baru) |
| Observability Logs | Aktif (`head_sampling_rate: 1`) | Aktif (`head_sampling_rate: 1`) |

## 2. Template Blok `env.production` di `wrangler.jsonc` (Terapkan Hanya Setelah Resource Dibuat)

```jsonc
"production": {
  "name": "kronabel-website",
  "workers_dev": false,
  "observability": {
    "logs": {
      "enabled": true,
      "head_sampling_rate": 1,
      "invocation_logs": true,
      "persist": true
    }
  },
  "routes": [
    { "pattern": "kronabel.my.id", "custom_domain": true }
  ],
  "services": [
    { "binding": "WORKER_SELF_REFERENCE", "service": "kronabel-website" }
  ],
  "durable_objects": {
    "bindings": [
      { "name": "RATE_LIMITER", "class_name": "RateLimiterDO" }
    ]
  },
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "kronabel-db",
      "database_id": "<REPLACE_WITH_PRODUCTION_D1_ID>",
      "migrations_dir": "d1/migrations"
    }
  ],
  "r2_buckets": [
    {
      "binding": "MEDIA_BUCKET",
      "bucket_name": "kronabel-media"
    }
  ],
  "vars": {
    "NEXTJS_ENV": "production",
    "TRUSTED_PROXY_PLATFORM": "cloudflare",
    "ACCESS_TEAM_DOMAIN": "https://damp-butterfly-b44a.cloudflareaccess.com",
    "ACCESS_POLICY_AUD": "<REPLACE_WITH_PRODUCTION_ACCESS_AUD>"
  }
}
```

## 3. Pengaturan Canonical `www.kronabel.my.id` -> `https://kronabel.my.id`
1. Pada Cloudflare DNS zona `kronabel.my.id`, tambahkan record `CNAME` `www` -> `kronabel.my.id` (Proxied / Orange Cloud) saat cutover.
2. Tambahkan Cloudflare Single Redirect Rule (`http.host eq "www.kronabel.my.id"` -> Static `301` redirect ke `concat("https://kronabel.my.id", http.request.uri.path)` dengan `preserve_query_string: true`).
3. Jangan menerbitkan Cloudflare Access Application pada `www.kronabel.my.id`; pastikan seluruh sesi admin selalu diarahkan ke `https://kronabel.my.id/admin`.
