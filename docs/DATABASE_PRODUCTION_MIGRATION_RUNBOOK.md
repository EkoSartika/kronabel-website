# Runbook Database Production D1 (`kronabel-db`) — Phase 16B

Dokumen ini merancang arsitektur database D1 Production yang terpisah penuh dari `kronabel-db-preview`, meliputi audit skema, identifikasi data legacy, serta prosedur backup, impor idempotent, rekonsiliasi, dan rollback tanpa kehilangan data.

*(Status saat ini: **PERANCANGAN & VALIDASI LOKAL SELESAI** — database Production belum dibuat di akun Cloudflare sesuai larangan pembuatan resource sebelum persetujuan khusus).*

---

## 1. Pemisahan Resource Preview vs Production

| Aspek | D1 Preview (`kronabel-db-preview`) | D1 Production (`kronabel-db`) *(Rancangan)* |
| --- | --- | --- |
| Nama Database | `kronabel-db-preview` | `kronabel-db` |
| Database ID | `f4a0c2b6-8a71-4a20-baee-83a25e752a90` | Diterbitkan setelah `wrangler d1 create kronabel-db` disetujui |
| Binding Worker | `env.preview.d1_databases[0].binding = "DB"` | `env.production.d1_databases[0].binding = "DB"` |
| Isolasi Data | Hanya data uji & akun Preview | Hanya data resmi & pengguna `kronabel.my.id` |

---

## 2. Audit Tabel, Relasi, Indeks, & Urutan Migrasi (`0001` + `0002`)

Sumber: `d1/migrations/0001_kronabel_d1_init.sql` dan `d1/migrations/0002_kronabel_d1_seed_v125.sql`.

| # | Tabel | Primary Key | Foreign Key & Aksi | Indeks | `CHECK` Constraints |
| --- | --- | --- | --- | --- | --- |
| 1 | `admin_users` | `id TEXT PRIMARY KEY` | — | `UNIQUE(email COLLATE NOCASE)`, `UNIQUE(username)`, `idx_admin_users_role_active` | `role IN ('superadmin','admin','editor')`, `is_active IN (0,1)`, `must_reset_password IN (0,1)` |
| 2 | `admin_sessions` | `id TEXT PRIMARY KEY` | `user_id -> admin_users(id) ON DELETE CASCADE` | `UNIQUE(token_hash)`, `idx_admin_sessions_user_id`, `idx_admin_sessions_expires_at` | — *(D1 menggunakan Cloudflare Access RS256; tabel dipertahankan untuk kompatibilitas audit/sesi)* |
| 3 | `site_settings` | `key TEXT PRIMARY KEY` | `updated_by -> admin_users(id) ON DELETE SET NULL` | `idx_site_settings_public` | `key IN ('general','donation','release')`, `json_valid(value)`, `is_public IN (0,1)` |
| 4 | `site_content` | `key TEXT PRIMARY KEY` | `updated_by -> admin_users(id) ON DELETE SET NULL` | `idx_site_content_page`, `idx_site_content_status` | `json_valid(content)`, `status IN ('draft','published')` |
| 5 | `feedback` | `id TEXT PRIMARY KEY` | — | `idx_feedback_category`, `idx_feedback_status`, `idx_feedback_ip_hash`, `idx_feedback_created_at` | `name <= 100`, `email <= 100`, `category` 5 nilai, `message` 5..3000, `status` 4 nilai, `ip_hash <= 64`, `user_agent <= 200` |
| 6 | `content_history` | `id TEXT PRIMARY KEY` | `changed_by -> admin_users(id) ON DELETE SET NULL` | `idx_content_history_key`, `idx_content_history_created_at` | `json_valid(content)`, `status IN ('draft','published')` |

**Urutan Inisialisasi yang Aman (Anti-Overwrite Data Lama):**
1. Terapkan `0001_kronabel_d1_init.sql` (membuat 6 tabel & 10 indeks kosong).
2. Eksekusi impor data legacy tervalidasi (`src/lib/db/production-migration.ts` memakai `ON CONFLICT DO NOTHING`) dalam urutan FK: `admin_users` -> `site_settings` -> `site_content` -> `content_history` -> `feedback`.
3. Terapkan `0002_kronabel_d1_seed_v125.sql` **setelah** impor data legacy: karena `0002` menggunakan `INSERT OR IGNORE`, key yang sudah dimigrasikan dari sistem lama **tidak akan tertimpa**, sementara key bawaan yang belum pernah dibuat di sistem lama terisi otomatis (`siteUrl: https://kronabel.my.id`).

---

## 3. Identifikasi Data Lama & Transformasi Tanpa Kehilangan Data

| Sumber Lama (`Supabase`) | Wajib Dipertahankan | Transformasi Penting |
| --- | --- | --- |
| `auth.users` + `public.admin_users` | `id`, `email`, `username`, `role` | Gabungkan `email` dari `auth.users` ke `admin_users.email`; tetapkan marker `!CF_ACCESS_MANAGED!` / `cloudflare-access-rs256` (tanpa password bcrypt). |
| `public.site_settings` | `general`, `donation`, `release` | Rewrite URL media `website-media` -> `/api/media/<file>`, perbarui `general.siteUrl` ke `https://kronabel.my.id`, resolve `updated_by` FK (`NULL` jika user tak ada). |
| `public.site_content` | Seluruh blok `published` dan `draft` | Pertahankan status `draft`/`published`, rewrite URL media ke `/api/media/<file>`, pastikan `json_valid`. |
| `public.content_history` | Seluruh jejak audit suntingan | Pertahankan `created_at` asli dalam ISO UTC, rewrite URL media, resolve `changed_by` (`NULL` bila perlu). |
| `public.feedback` | Cek final pra-cutover (`0` saat audit sebelumnya; cek ulang di Tahap D) | Normalisasi UUID lowercase, UTC ISO timestamp, pertahankan `status` historis (`baru/dibaca/diproses/selesai`). |
| Storage `website-media` | Seluruh berkas PNG/JPG/WebP | Daftar `referencedMediaKeys` dicocokkan 100% terhadap objek yang diunggah ke R2 `MEDIA_BUCKET`. |

---

## 4. Prosedur Backup, Impor, Rekonsiliasi, & Rollback

1. **Backup Pra-Migrasi (Luar Git `D:\BelOtomatisSekolah\backups_source\prod_cutover_YYYYMMDD\`):**
   - Ekspor JSON read-only seluruh 5 tabel Supabase + manifest SHA-256 + berkas media `website-media`.
   - Ambil snapshot D1 kosong/pra-impor (`wrangler d1 export kronabel-db --env production --remote`).
   - Simpan arsip record DNS Cloudflare awal.
2. **Dry-Run & Impor Idempotent:**
   - Jalankan `validateProductionMigrationBundle()` dan pastikan `validationErrors.length === 0`.
   - Jalankan `executeProductionBundleOnD1()` yang hanya memakai `ON CONFLICT(...) DO NOTHING` dan menghasilkan `ProductionExecutionManifest` (daftar tepat ID/key yang baru masuk).
3. **Rekonsiliasi Wajib (`100% Match`):**
   - Cocokkan `readProductionTableCounts()` terhadap jumlah sumber + pre-existing.
   - Jalankan `PRAGMA foreign_key_check; PRAGMA quick_check;` -> wajib `0` pelanggaran FK & `"ok"`.
   - Pastikan seluruh `referencedMediaKeys` tersaji HTTP `200` melalui `/api/media/<filename>`.
4. **Rollback Terukur:**
   - **Database:** `buildProductionRollbackSql(manifest)` mengeksekusi `DELETE` berurutan balik (`feedback` -> `content_history` -> `site_content` -> `site_settings` -> `admin_users`) hanya untuk baris pada `manifest`, atau restore snapshot `wrangler d1 export` pra-impor.
   - **Trafik Website:** Kembalikan record DNS Cloudflare `kronabel.my.id` ke origin lama (Vercel/Supabase lama tetap dibekukan read-only selama jendela verifikasi, **tidak dihapus** sampai cutover dinyatakan stabil).
