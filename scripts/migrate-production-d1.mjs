#!/usr/bin/env node
/**
 * KRONABEL Website - Remote Cloudflare D1 Production Migration Executor (Phase 16E.4.9.2 / CHK-01D Final)
 *
 * Acuan logika: src/lib/db/production-migration.ts
 * Pengaman Wajib:
 *   - R-02: Snapshot anti-overwrite (nama unik + tolak path existing), verifikasi ukuran > 0, SHA-256,
 *           dan validasi kelengkapan seluruh 5 tabel wajib pada snapshot JSON maupun SQL.
 *   - R-03A: Fingerprint baris mencakup SELURUH kolom yang ditulis oleh INSERT pada ke-5 tabel.
 *   - R-03B: Recovery atomik (`BEGIN IMMEDIATE ... COMMIT` / `ROLLBACK`) pada SQLite lokal, dan
 *            fail-closed menolak recovery otomatis pada remote D1 CLI (tidak menjanjikan atomisitas palsu).
 *   - R-04A: Perbandingan data lama mencakup seluruh kolom tabel (bukan hanya PK/status).
 *   - R-04B: Verifikasi target kanonis ketat (superadmin !CF_ACCESS_MANAGED!, release v1.2.5 lengkap,
 *            domain kronabel.my.id, nol Portable ZIP, seluruh site_content rekonsiliasi). Konflik
 *            data lama tidak ditimpa diam-diam dan menghasilkan status `BLOCKED` + tindakan manual.
 *   - Tidak pernah membaca, menyimpan, atau mencetak secrets/token.
 */

import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "..");

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const target = path.join(PROJECT_ROOT, "src", specifier.slice(2));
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
      if (fs.existsSync(path.join(candidate, "index.ts"))) {
        return { url: pathToFileURL(path.join(candidate, "index.ts")).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  validateProductionMigrationBundle,
  executeProductionBundleOnD1,
  readProductionTableCounts,
} = await import(pathToFileURL(path.join(PROJECT_ROOT, "src/lib/db/production-migration.ts")).href);

const {
  PREVIEW_D1_DATABASE_NAME,
  PREVIEW_D1_DATABASE_ID,
  EXPECTED_PRODUCTION_D1_NAME,
  parseJsonc,
} = await import(pathToFileURL(path.join(PROJECT_ROOT, "scripts/validate-production-config.mjs")).href);

export const REQUIRED_EXECUTE_CONFIRMATION = "MIGRATE_PRODUCTION_D1";
export const REQUIRED_RESTORE_CONFIRMATION = "RESTORE_SNAPSHOT_D1";

const REQUIRED_SNAPSHOT_TABLES = [
  "admin_users",
  "site_settings",
  "site_content",
  "content_history",
  "feedback",
];

const FORBIDDEN_PREVIEW_IDENTIFIERS = [
  PREVIEW_D1_DATABASE_NAME.toLowerCase(),
  PREVIEW_D1_DATABASE_ID.toLowerCase(),
  "kronabel-website-preview",
];

const EXPECTED_CANONICAL_RELEASE = {
  latestVersion: "1.2.5",
  releaseDate: "23 Desember 2026",
  framework: "Python 3.11.9 + PySide6 (Qt 6.12 Native)",
  architecture: "Windows x64 (64-bit)",
  githubReleaseUrl: "https://github.com/EkoSartika/kronabel/releases/tag/v1.2.5",
  repositoryUrl: "https://github.com/EkoSartika/kronabel",
  installer: {
    filename: "KRONABEL_Setup_v1.2.5.exe",
    size: "45.67 MB",
    sha256: "115776e7f45b9fb9dff54117bd5db622e07590cefdd4c15aa806ece8f4c58122",
    downloadUrl:
      "https://github.com/EkoSartika/kronabel/releases/download/v1.2.5/KRONABEL_Setup_v1.2.5.exe",
  },
};

function sha256Buffer(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function sqlLiteral(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  return `'${String(value).replace(/'/g, "''")}'`;
}

function sqlPredicate(column, value) {
  if (value === null || value === undefined) {
    return `${column} IS NULL`;
  }
  return `${column} = ${sqlLiteral(value)}`;
}

function deepJsonEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
    return false;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    return a.length === b.length && a.every((v, idx) => deepJsonEqual(v, b[idx]));
  }
  const keysA = Object.keys(a).sort();
  const keysB = Object.keys(b).sort();
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k, idx) => k === keysB[idx] && deepJsonEqual(a[k], b[k]));
}

export function parseExecutorArgs(argv) {
  const opts = {
    input: "",
    manifest: "",
    expectedSha256: "",
    target: "",
    env: "",
    db: "",
    mode: "",
    confirm: "",
    sqliteFile: "",
    snapshotOut: "",
    ledgerOut: "",
    reportOut: "",
    artifactDir: "",
    writeFreeze: null,
    wranglerConfig: path.join(PROJECT_ROOT, "wrangler.jsonc"),
    allowDetachedManifest: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--help" || token === "-h") {
      opts.help = true;
      continue;
    }
    if (token === "--allow-detached-manifest") {
      opts.allowDetachedManifest = true;
      continue;
    }
    if (!token.startsWith("--")) {
      throw new Error(`Argumen posisi tidak diizinkan: ${token}`);
    }
    const key = token.slice(2);
    const val = argv[i + 1];
    if (val === undefined || val.startsWith("--")) {
      throw new Error(`Opsi --${key} membutuhkan nilai.`);
    }
    i += 1;

    switch (key) {
      case "input":
        opts.input = path.resolve(val);
        break;
      case "manifest":
        opts.manifest = path.resolve(val);
        break;
      case "expected-sha256":
        opts.expectedSha256 = val.trim().toLowerCase();
        break;
      case "target":
        opts.target = val.trim().toLowerCase();
        break;
      case "env":
        opts.env = val.trim().toLowerCase();
        break;
      case "db":
        opts.db = val.trim();
        break;
      case "mode":
        opts.mode = val.trim().toLowerCase();
        break;
      case "confirm":
        opts.confirm = val.trim();
        break;
      case "sqlite-file":
        opts.sqliteFile = path.resolve(val);
        break;
      case "snapshot-out":
        opts.snapshotOut = path.resolve(val);
        break;
      case "ledger-out":
        opts.ledgerOut = path.resolve(val);
        break;
      case "report-out":
        opts.reportOut = path.resolve(val);
        break;
      case "artifact-dir":
        opts.artifactDir = path.resolve(val);
        break;
      case "write-freeze-proof":
        opts.writeFreeze = val.trim().startsWith("{")
          ? JSON.parse(val)
          : JSON.parse(fs.readFileSync(path.resolve(val), "utf8"));
        break;
      case "wrangler-config":
        opts.wranglerConfig = path.resolve(val);
        break;
      default:
        throw new Error(`Opsi tidak dikenal: --${key}`);
    }
  }

  return opts;
}

export function validateTargetIsolation(opts) {
  if (!opts.mode || !["preflight", "dry-run", "execute"].includes(opts.mode)) {
    throw new Error("Opsi --mode wajib bernilai preflight, dry-run, atau execute.");
  }
  if (!opts.target || !["production", "local-sqlite"].includes(opts.target)) {
    throw new Error(
      "TARGET_REQUIRED: Opsi --target wajib eksplisit bernilai 'production' atau 'local-sqlite' ('preview' ditolak)."
    );
  }
  if (!opts.db) {
    throw new Error("DB_REQUIRED: Nama database target (--db) wajib ditentukan secara eksplisit.");
  }

  const dbLower = opts.db.toLowerCase();
  for (const forbidden of FORBIDDEN_PREVIEW_IDENTIFIERS) {
    if (dbLower.includes(forbidden)) {
      throw new Error(
        `PREVIEW_TARGET_BLOCKED: Database '${opts.db}' mengarah ke resource Preview yang dilarang.`
      );
    }
  }

  if (opts.env === "preview") {
    throw new Error("PREVIEW_ENV_BLOCKED: Environment 'preview' dilarang untuk executor Production.");
  }

  if (opts.target === "production") {
    if (opts.env !== "production") {
      throw new Error("PROD_ENV_REQUIRED: Target 'production' wajib menyertakan --env production.");
    }
    if (opts.db !== EXPECTED_PRODUCTION_D1_NAME) {
      throw new Error(
        `PROD_DB_MISMATCH: Nama database Production wajib '${EXPECTED_PRODUCTION_D1_NAME}', diterima '${opts.db}'.`
      );
    }

    if (!fs.existsSync(opts.wranglerConfig)) {
      throw new Error(`Konfigurasi Wrangler tidak ditemukan: ${opts.wranglerConfig}`);
    }
    const wranglerConfig = parseJsonc(fs.readFileSync(opts.wranglerConfig, "utf8"));
    const prodEnv = wranglerConfig?.env?.production;
    if (!prodEnv || typeof prodEnv !== "object") {
      throw new Error("Blok env.production pada wrangler.jsonc tidak tersedia.");
    }

    const d1List = Array.isArray(prodEnv.d1_databases) ? prodEnv.d1_databases : [];
    const dbBinding = d1List.find((d) => d?.binding === "DB");
    const serializedProd = JSON.stringify(prodEnv).toLowerCase();
    if (serializedProd.includes(PREVIEW_D1_DATABASE_ID.toLowerCase())) {
      throw new Error(
        `PREVIEW_ID_DETECTED: env.production pada ${opts.wranglerConfig} masih berisi ID D1 Preview (${PREVIEW_D1_DATABASE_ID}).`
      );
    }

    if (opts.mode === "execute") {
      if (!dbBinding || dbBinding.database_name !== EXPECTED_PRODUCTION_D1_NAME) {
        throw new Error(
          `D1_BINDING_MISSING: env.production.d1_databases binding 'DB' (${EXPECTED_PRODUCTION_D1_NAME}) belum terkonfigurasi di ${opts.wranglerConfig}.`
        );
      }
      if (!dbBinding.database_id || /^<.*>$/.test(String(dbBinding.database_id).trim())) {
        throw new Error("D1_ID_MISSING: database_id Production belum diisi di wrangler.jsonc.");
      }
      if (opts.confirm !== REQUIRED_EXECUTE_CONFIRMATION) {
        throw new Error(
          `CONFIRM_REQUIRED: Eksekusi Production wajib menyertakan --confirm ${REQUIRED_EXECUTE_CONFIRMATION}.`
        );
      }
    }
  } else if (!opts.sqliteFile) {
    throw new Error("SQLITE_FILE_REQUIRED: Target 'local-sqlite' wajib menyertakan --sqlite-file.");
  }
}

export function verifyPackageAndChecksums(opts) {
  if (!opts.input || !fs.existsSync(opts.input)) {
    throw new Error("INPUT_NOT_FOUND: Berkas bundle --input wajib ada.");
  }
  const inputDir = path.dirname(opts.input);
  const inputBase = path.basename(opts.input);
  const inputBytes = fs.readFileSync(opts.input);
  const actualSha256 = sha256Buffer(inputBytes);

  if (!opts.manifest && !opts.expectedSha256) {
    throw new Error(
      "CHECKSUM_PROOF_REQUIRED: Wajib menyertakan --manifest pendamping atau --expected-sha256."
    );
  }

  let manifestExpectedSha = null;
  let manifestExpectedBytes = null;

  if (opts.manifest) {
    if (!fs.existsSync(opts.manifest)) {
      throw new Error(`MANIFEST_NOT_FOUND: Berkas manifest tidak ditemukan: ${opts.manifest}`);
    }
    const manifestDir = path.dirname(opts.manifest);
    if (!opts.allowDetachedManifest && path.resolve(manifestDir) !== path.resolve(inputDir)) {
      throw new Error(
        `DETACHED_MANIFEST_REJECTED: Manifest (${manifestDir}) tidak berada di direktori yang sama dengan paket input (${inputDir}).`
      );
    }

    const manifestData = JSON.parse(fs.readFileSync(opts.manifest, "utf8"));

    if (typeof manifestData?.reconciled_sha256 === "string") {
      if (manifestData.reconciled_file && manifestData.reconciled_file !== inputBase) {
        throw new Error(
          `MANIFEST_FILE_MISMATCH: Manifest merujuk '${manifestData.reconciled_file}', bukan '${inputBase}'.`
        );
      }
      manifestExpectedSha = manifestData.reconciled_sha256.trim().toLowerCase();
      if (typeof manifestData.reconciled_size_bytes === "number") {
        manifestExpectedBytes = manifestData.reconciled_size_bytes;
      }
    } else if (Array.isArray(manifestData?.files)) {
      const entry = manifestData.files.find((f) => path.basename(String(f?.path || "")) === inputBase);
      if (!entry || typeof entry.sha256 !== "string") {
        throw new Error(
          `MANIFEST_ENTRY_MISSING: Manifest tidak memuat entri SHA-256 untuk '${inputBase}'.`
        );
      }
      manifestExpectedSha = entry.sha256.trim().toLowerCase();
      if (typeof entry.size_bytes === "number") {
        manifestExpectedBytes = entry.size_bytes;
      }
    } else {
      throw new Error("MANIFEST_INVALID: Struktur manifest tidak memiliki field checksum SHA-256.");
    }

    if (manifestExpectedSha !== actualSha256) {
      throw new Error(
        `CHECKSUM_MISMATCH: SHA-256 aktual (${actualSha256}) != manifest (${manifestExpectedSha}).`
      );
    }
    if (manifestExpectedBytes !== null && manifestExpectedBytes !== inputBytes.byteLength) {
      throw new Error(
        `SIZE_MISMATCH: Ukuran aktual (${inputBytes.byteLength}) != manifest (${manifestExpectedBytes}).`
      );
    }
  }

  if (opts.expectedSha256) {
    if (!/^[a-f0-9]{64}$/.test(opts.expectedSha256)) {
      throw new Error("INVALID_SHA256: Format --expected-sha256 harus 64 karakter hex.");
    }
    if (opts.expectedSha256 !== actualSha256) {
      throw new Error(
        `CHECKSUM_MISMATCH: SHA-256 aktual (${actualSha256}) != --expected-sha256 (${opts.expectedSha256}).`
      );
    }
    if (manifestExpectedSha && manifestExpectedSha !== opts.expectedSha256) {
      throw new Error("MANIFEST_CLI_CONFLICT: --expected-sha256 berbeda dengan checksum pada manifest.");
    }
  }

  const parsedBundle = JSON.parse(inputBytes.toString("utf8"));
  const validated = validateProductionMigrationBundle(parsedBundle);
  if (validated.validationErrors.length > 0) {
    throw new Error(`BUNDLE_VALIDATION_FAILED: ${validated.validationErrors.join("; ")}`);
  }

  return {
    inputPath: opts.input,
    inputSizeBytes: inputBytes.byteLength,
    actualSha256,
    manifestPath: opts.manifest || null,
    parsedBundle,
    validated,
  };
}

/**
 * Membangun langkah SQL dengan `ON CONFLICT DO NOTHING` dan fingerprint lengkap SELURUH kolom
 * yang ditulis oleh INSERT untuk R-03A.
 */
export function buildOrderedExecutionSteps(validated) {
  const steps = [];

  for (const admin of validated.adminUsers) {
    const fingerprint = {
      id: admin.id,
      email: admin.email,
      username: admin.username,
      password_hash: "!CF_ACCESS_MANAGED!",
      password_salt: "none",
      password_algo: "cloudflare-access-rs256",
      role: admin.role,
      is_active: admin.is_active,
      must_reset_password: 0,
      token_version: 1,
      created_at: admin.created_at,
      updated_at: admin.updated_at,
    };
    steps.push({
      stepId: `admin_users:${admin.id}`,
      table: "admin_users",
      pkColumn: "id",
      pkType: "admin_id",
      pkValue: admin.id,
      fingerprint,
      sql: `INSERT INTO admin_users (
        id, email, username, password_hash, password_salt, password_algo,
        role, is_active, must_reset_password, token_version, created_at, updated_at
      ) VALUES (
        ${sqlLiteral(fingerprint.id)}, ${sqlLiteral(fingerprint.email)}, ${sqlLiteral(fingerprint.username)},
        ${sqlLiteral(fingerprint.password_hash)}, ${sqlLiteral(fingerprint.password_salt)}, ${sqlLiteral(fingerprint.password_algo)},
        ${sqlLiteral(fingerprint.role)}, ${sqlLiteral(fingerprint.is_active)},
        ${sqlLiteral(fingerprint.must_reset_password)}, ${sqlLiteral(fingerprint.token_version)},
        ${sqlLiteral(fingerprint.created_at)}, ${sqlLiteral(fingerprint.updated_at)}
      ) ON CONFLICT DO NOTHING;`,
    });
  }

  const adminIdSet = new Set(validated.adminUsers.map((a) => a.id));

  for (const st of validated.siteSettings) {
    const resolvedBy = st.updated_by && adminIdSet.has(st.updated_by) ? st.updated_by : null;
    const fingerprint = {
      key: st.key,
      value: st.valueJson,
      description: st.description ?? null,
      is_public: st.is_public,
      updated_at: st.updated_at,
      updated_by: resolvedBy,
    };
    steps.push({
      stepId: `site_settings:${st.key}`,
      table: "site_settings",
      pkColumn: "key",
      pkType: "setting_key",
      pkValue: st.key,
      fingerprint,
      sql: `INSERT INTO site_settings (key, value, description, is_public, updated_at, updated_by)
      VALUES (
        ${sqlLiteral(fingerprint.key)}, ${sqlLiteral(fingerprint.value)}, ${sqlLiteral(fingerprint.description)},
        ${sqlLiteral(fingerprint.is_public)}, ${sqlLiteral(fingerprint.updated_at)}, ${sqlLiteral(fingerprint.updated_by)}
      ) ON CONFLICT DO NOTHING;`,
    });
  }

  for (const sc of validated.siteContent) {
    const resolvedBy = sc.updated_by && adminIdSet.has(sc.updated_by) ? sc.updated_by : null;
    const fingerprint = {
      key: sc.key,
      page: sc.page,
      section: sc.section,
      title: sc.title ?? null,
      content: sc.contentJson,
      status: sc.status,
      updated_at: sc.updated_at,
      updated_by: resolvedBy,
    };
    steps.push({
      stepId: `site_content:${sc.key}`,
      table: "site_content",
      pkColumn: "key",
      pkType: "content_key",
      pkValue: sc.key,
      fingerprint,
      sql: `INSERT INTO site_content (key, page, section, title, content, status, updated_at, updated_by)
      VALUES (
        ${sqlLiteral(fingerprint.key)}, ${sqlLiteral(fingerprint.page)}, ${sqlLiteral(fingerprint.section)},
        ${sqlLiteral(fingerprint.title)}, ${sqlLiteral(fingerprint.content)}, ${sqlLiteral(fingerprint.status)},
        ${sqlLiteral(fingerprint.updated_at)}, ${sqlLiteral(fingerprint.updated_by)}
      ) ON CONFLICT DO NOTHING;`,
    });
  }

  for (const ch of validated.contentHistory) {
    const resolvedBy = ch.changed_by && adminIdSet.has(ch.changed_by) ? ch.changed_by : null;
    const fingerprint = {
      id: ch.id,
      content_key: ch.content_key,
      page: ch.page,
      section: ch.section,
      content: ch.contentJson,
      status: ch.status,
      changed_by: resolvedBy,
      created_at: ch.created_at,
    };
    steps.push({
      stepId: `content_history:${ch.id}`,
      table: "content_history",
      pkColumn: "id",
      pkType: "history_id",
      pkValue: ch.id,
      fingerprint,
      sql: `INSERT INTO content_history (id, content_key, page, section, content, status, changed_by, created_at)
      VALUES (
        ${sqlLiteral(fingerprint.id)}, ${sqlLiteral(fingerprint.content_key)}, ${sqlLiteral(fingerprint.page)},
        ${sqlLiteral(fingerprint.section)}, ${sqlLiteral(fingerprint.content)}, ${sqlLiteral(fingerprint.status)},
        ${sqlLiteral(fingerprint.changed_by)}, ${sqlLiteral(fingerprint.created_at)}
      ) ON CONFLICT DO NOTHING;`,
    });
  }

  for (const fb of validated.feedbackRows) {
    const fingerprint = {
      id: fb.id,
      name: fb.name ?? null,
      email: fb.email ?? null,
      category: fb.category,
      message: fb.message,
      status: fb.status,
      ip_hash: fb.ip_hash ?? null,
      user_agent: fb.user_agent ?? null,
      created_at: fb.created_at,
      updated_at: fb.updated_at,
    };
    steps.push({
      stepId: `feedback:${fb.id}`,
      table: "feedback",
      pkColumn: "id",
      pkType: "feedback_id",
      pkValue: fb.id,
      fingerprint,
      sql: `INSERT INTO feedback (id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at)
      VALUES (
        ${sqlLiteral(fingerprint.id)}, ${sqlLiteral(fingerprint.name)}, ${sqlLiteral(fingerprint.email)},
        ${sqlLiteral(fingerprint.category)}, ${sqlLiteral(fingerprint.message)}, ${sqlLiteral(fingerprint.status)},
        ${sqlLiteral(fingerprint.ip_hash)}, ${sqlLiteral(fingerprint.user_agent)},
        ${sqlLiteral(fingerprint.created_at)}, ${sqlLiteral(fingerprint.updated_at)}
      ) ON CONFLICT DO NOTHING;`,
    });
  }

  return steps;
}

export function buildConditionalRecoverySql(insertedStepRecords) {
  if (!Array.isArray(insertedStepRecords) || insertedStepRecords.length === 0) {
    return "-- Tidak ada baris baru yang disisipkan untuk di-rollback.\n";
  }

  const lines = [];
  for (let i = insertedStepRecords.length - 1; i >= 0; i -= 1) {
    const rec = insertedStepRecords[i];
    const predicates = Object.entries(rec.fingerprint).map(([col, val]) => sqlPredicate(col, val));
    lines.push(`DELETE FROM ${rec.table} WHERE ${predicates.join(" AND ")};`);
  }
  return `${lines.join("\n")}\n`;
}

const BASELINE_TABLE_SPECS = [
  {
    table: "admin_users",
    listKey: "adminUsers",
    pkCol: "id",
    columns: {
      id: { kind: "string", nullable: false, nonEmpty: true },
      email: { kind: "string", nullable: false },
      username: { kind: "string", nullable: false },
      password_hash: { kind: "string", nullable: false },
      password_salt: { kind: "string", nullable: false },
      password_algo: { kind: "string", nullable: false },
      role: { kind: "string", nullable: false },
      is_active: { kind: "integer", nullable: false },
      must_reset_password: { kind: "integer", nullable: false },
      token_version: { kind: "integer", nullable: false },
      last_login_at: { kind: "string", nullable: true },
      created_at: { kind: "string", nullable: false },
      updated_at: { kind: "string", nullable: false },
    },
  },
  {
    table: "site_settings",
    listKey: "siteSettings",
    pkCol: "key",
    columns: {
      key: { kind: "string", nullable: false, nonEmpty: true },
      value: { kind: "string", nullable: false },
      description: { kind: "string", nullable: true },
      is_public: { kind: "integer", nullable: false },
      updated_at: { kind: "string", nullable: false },
      updated_by: { kind: "string", nullable: true },
    },
  },
  {
    table: "site_content",
    listKey: "siteContent",
    pkCol: "key",
    columns: {
      key: { kind: "string", nullable: false, nonEmpty: true },
      page: { kind: "string", nullable: false },
      section: { kind: "string", nullable: false },
      title: { kind: "string", nullable: true },
      content: { kind: "string", nullable: false },
      status: { kind: "string", nullable: false },
      updated_at: { kind: "string", nullable: false },
      updated_by: { kind: "string", nullable: true },
    },
  },
  {
    table: "content_history",
    listKey: "contentHistory",
    pkCol: "id",
    columns: {
      id: { kind: "string", nullable: false, nonEmpty: true },
      content_key: { kind: "string", nullable: false },
      page: { kind: "string", nullable: false },
      section: { kind: "string", nullable: false },
      content: { kind: "string", nullable: false },
      status: { kind: "string", nullable: false },
      changed_by: { kind: "string", nullable: true },
      created_at: { kind: "string", nullable: false },
    },
  },
  {
    table: "feedback",
    listKey: "feedback",
    pkCol: "id",
    columns: {
      id: { kind: "string", nullable: false, nonEmpty: true },
      name: { kind: "string", nullable: true },
      email: { kind: "string", nullable: true },
      category: { kind: "string", nullable: false },
      message: { kind: "string", nullable: false },
      status: { kind: "string", nullable: false },
      ip_hash: { kind: "string", nullable: true },
      user_agent: { kind: "string", nullable: true },
      created_at: { kind: "string", nullable: false },
      updated_at: { kind: "string", nullable: false },
    },
  },
];

function isPlainRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeBaselineCell(rawVal, colSpec) {
  if (rawVal === undefined) {
    return { ok: false, value: null };
  }
  if (rawVal === null) {
    return colSpec.nullable ? { ok: true, value: null } : { ok: false, value: null };
  }
  if (colSpec.kind === "integer") {
    if (typeof rawVal !== "number" || !Number.isInteger(rawVal) || !Number.isSafeInteger(rawVal)) {
      return { ok: false, value: null };
    }
    return { ok: true, value: Object.is(rawVal, -0) ? 0 : rawVal };
  }
  if (colSpec.kind === "string") {
    if (typeof rawVal !== "string") {
      return { ok: false, value: null };
    }
    if (colSpec.nonEmpty && rawVal.length === 0) {
      return { ok: false, value: null };
    }
    return { ok: true, value: rawVal };
  }
  return { ok: false, value: null };
}

export function normalizeBaselineRowsObject(rawObj, isSnakeCase = false) {
  if (!isPlainRecord(rawObj)) {
    return null;
  }
  const expectedTopKeys = new Set(
    BASELINE_TABLE_SPECS.map((spec) => (isSnakeCase ? spec.table : spec.listKey))
  );
  for (const key of Object.keys(rawObj)) {
    if (!expectedTopKeys.has(key)) {
      return null;
    }
  }

  const normalized = {};
  for (const spec of BASELINE_TABLE_SPECS) {
    const sourceKey = isSnakeCase ? spec.table : spec.listKey;
    if (!Object.prototype.hasOwnProperty.call(rawObj, sourceKey)) {
      return null;
    }
    const rows = rawObj[sourceKey];
    if (!Array.isArray(rows)) {
      return null;
    }

    const requiredCols = Object.keys(spec.columns);
    const seenPks = new Set();
    const normRows = [];

    for (const row of rows) {
      if (!isPlainRecord(row)) {
        return null;
      }
      // Tolak setiap kolom tambahan yang tidak termasuk definisi resmi tabel
      for (const rowKey of Object.keys(row)) {
        if (!Object.prototype.hasOwnProperty.call(spec.columns, rowKey)) {
          return null;
        }
      }

      const normRow = {};
      for (const col of requiredCols) {
        if (!Object.prototype.hasOwnProperty.call(row, col)) {
          return null;
        }
        const cell = normalizeBaselineCell(row[col], spec.columns[col]);
        if (!cell.ok) {
          return null;
        }
        normRow[col] = cell.value;
      }

      const pkVal = normRow[spec.pkCol];
      if (seenPks.has(pkVal)) {
        return null;
      }
      seenPks.add(pkVal);
      normRows.push(normRow);
    }

    // Urutkan deterministik berdasarkan primary key agar perbandingan tidak bergantung urutan sumber
    normRows.sort((a, b) => (a[spec.pkCol] < b[spec.pkCol] ? -1 : a[spec.pkCol] > b[spec.pkCol] ? 1 : 0));
    normalized[spec.listKey] = normRows;
  }
  return normalized;
}

export function resolveValidatedLegacyBaseline(ledger) {
  let snapshotRows = null;
  if (ledger?.preSnapshot) {
    const snapMeta = ledger.preSnapshot;
    const verifiedSnap = verifySnapshotFileIntegrity(snapMeta.path, snapMeta);
    if (verifiedSnap.path.toLowerCase().endsWith(".json")) {
      const parsedSnap = JSON.parse(fs.readFileSync(verifiedSnap.path, "utf8"));
      snapshotRows = normalizeBaselineRowsObject(parsedSnap, true);
      if (!snapshotRows) {
        throw new Error(
          "RECOVERY_CONFLICT_DETECTED: SNAPSHOT_OR_BASELINE_INVALID - Struktur baris snapshot JSON pra-impor tidak lengkap/tidak valid."
        );
      }
    }
  }

  let ledgerRows = null;
  if (ledger?.beforeRows !== undefined) {
    ledgerRows = normalizeBaselineRowsObject(ledger.beforeRows, false);
    if (!ledgerRows) {
      throw new Error(
        "RECOVERY_CONFLICT_DETECTED: LEGACY_BASELINE_UNAVAILABLE_OR_INVALID - ledger.beforeRows tidak lengkap atau format baris tidak valid untuk kelima tabel."
      );
    }
  }

  const baseline = ledgerRows || snapshotRows;
  if (!baseline) {
    throw new Error(
      "RECOVERY_CONFLICT_DETECTED: LEGACY_BASELINE_UNAVAILABLE_OR_INVALID - Referensi identitas data lama (beforeRows atau snapshot JSON) tidak tersedia; recovery ditolak fail-closed."
    );
  }

  if (ledgerRows && snapshotRows) {
    for (const spec of BASELINE_TABLE_SPECS) {
      const ledgerList = ledgerRows[spec.listKey];
      const snapList = snapshotRows[spec.listKey];
      if (ledgerList.length !== snapList.length) {
        throw new Error(
          `RECOVERY_CONFLICT_DETECTED: BASELINE_SNAPSHOT_DIVERGENCE - Jumlah beforeRows (${ledgerList.length}) != snapshot (${snapList.length}) pada tabel '${spec.table}'.`
        );
      }

      const snapByPk = new Map(snapList.map((r) => [r[spec.pkCol], r]));
      const requiredCols = Object.keys(spec.columns);
      for (const lRow of ledgerList) {
        const pkVal = lRow[spec.pkCol];
        const sRow = snapByPk.get(pkVal);
        if (!sRow) {
          throw new Error(
            `RECOVERY_CONFLICT_DETECTED: BASELINE_SNAPSHOT_DIVERGENCE - Perbedaan primary key pada tabel '${spec.table}': PK '${pkVal}' tidak ditemukan di snapshot.`
          );
        }
        for (const col of requiredCols) {
          if (lRow[col] !== sRow[col]) {
            throw new Error(
              `RECOVERY_CONFLICT_DETECTED: BASELINE_SNAPSHOT_DIVERGENCE - Nilai kolom '${spec.table}[${pkVal}].${col}' berbeda antara beforeRows (${JSON.stringify(
                lRow[col]
              )}) dan snapshot (${JSON.stringify(sRow[col])}).`
            );
          }
        }
      }
    }
  }

  const beforeCounts = ledger?.beforeCounts;
  if (!beforeCounts || typeof beforeCounts !== "object" || Array.isArray(beforeCounts)) {
    throw new Error(
      "RECOVERY_CONFLICT_DETECTED: BEFORE_COUNTS_INVALID - ledger.beforeCounts tidak tersedia; recovery dibatalkan fail-closed."
    );
  }

  for (const spec of BASELINE_TABLE_SPECS) {
    if (!Object.prototype.hasOwnProperty.call(beforeCounts, spec.table)) {
      throw new Error(
        `RECOVERY_CONFLICT_DETECTED: BEFORE_COUNTS_INVALID - ledger.beforeCounts tidak memuat tabel '${spec.table}'.`
      );
    }
    const val = beforeCounts[spec.table];
    if (typeof val !== "number" || !Number.isInteger(val) || val < 0) {
      throw new Error(
        `RECOVERY_CONFLICT_DETECTED: BEFORE_COUNTS_INVALID - ledger.beforeCounts['${spec.table}'] tidak valid (${String(val)}).`
      );
    }
    if (val !== baseline[spec.listKey].length) {
      throw new Error(
        `RECOVERY_CONFLICT_DETECTED: BEFORE_COUNTS_BASELINE_MISMATCH - beforeCounts['${spec.table}'] (${val}) != jumlah baris baseline (${baseline[spec.listKey].length}).`
      );
    }
  }

  return { baseline, beforeCounts };
}

/**
 * R-03 / R-03B: Recovery atomik & fail-closed dengan perlindungan penuh identitas data lama.
 */
export function executeConditionalRecovery(driver, ledger) {
  const insertedRecords = Array.isArray(ledger?.insertedStepRecords)
    ? ledger.insertedStepRecords
    : [];

  if (!driver.supportsAtomicTransaction || typeof driver.runInTransaction !== "function") {
    throw new Error(
      "ATOMIC_RECOVERY_UNSUPPORTED_ON_REMOTE: Transaksi atomik tidak dapat dijamin pada remote D1 CLI; recovery otomatis dibatalkan (fail-closed). Gunakan restore dari snapshot pra-impor setelah audit manual."
    );
  }

  if (insertedRecords.length === 0) {
    return {
      status: "RECOVERY_NOOP",
      atomicTransaction: true,
      checkedCount: 0,
      deletedCount: 0,
      alreadyAbsentCount: 0,
      absentStepIds: [],
      conflicts: [],
    };
  }

  return driver.runInTransaction(() => {
    const reversed = [...insertedRecords].reverse();
    const tablesInRecovery = new Set(reversed.map((r) => r.table));

    // 1) Wajibkan referensi beforeRows/snapshot valid & lengkap untuk seluruh 5 tabel + beforeCounts valid
    const { baseline: baselineRows, beforeCounts: beforeCountsMap } =
      resolveValidatedLegacyBaseline(ledger);

    const deletePlans = [];
    const conflicts = [];
    const missingByPk = [];

    // 2) Periksa identitas & seluruh kolom SETIAP baris lama pada kelima tabel di dalam transaksi atomik
    const liveAllRows = normalizeBaselineRowsObject(captureAllTableRows(driver), false);
    if (!liveAllRows) {
      throw new Error(
        "RECOVERY_CONFLICT_DETECTED: LIVE_TABLE_STATE_INVALID - Hasil pembacaan tabel aktual tidak memenuhi definisi kolom wajib."
      );
    }
    for (const spec of BASELINE_TABLE_SPECS) {
      const requiredCols = Object.keys(spec.columns);
      const nonPkCols = requiredCols.filter((c) => c !== spec.pkCol);
      const expectedLegacyList = baselineRows[spec.listKey];
      const liveList = liveAllRows[spec.listKey];
      for (const prev of expectedLegacyList) {
        const nowRow = liveList.find((r) => r[spec.pkCol] === prev[spec.pkCol]);
        if (!nowRow) {
          // Cek apakah ada baris dengan seluruh kolom wajib non-PK identik tetapi PK berubah
          const pkMutatedMatch = liveList.find((cand) =>
            cand[spec.pkCol] !== prev[spec.pkCol] &&
            nonPkCols.every((c) => cand[c] === prev[c])
          );
          conflicts.push({
            stepId: `legacy:${spec.table}:${prev[spec.pkCol]}`,
            table: spec.table,
            pkValue: prev[spec.pkCol],
            reason: pkMutatedMatch
              ? "LEGACY_PRIMARY_KEY_CHANGED"
              : "LEGACY_ROW_MISSING_OR_REPLACED",
            actualPk: pkMutatedMatch ? pkMutatedMatch[spec.pkCol] : null,
            manualAction: pkMutatedMatch
              ? `Primary key data lama pada ${spec.table} berubah dari '${prev[spec.pkCol]}' menjadi '${pkMutatedMatch[spec.pkCol]}'; recovery dibatalkan fail-closed.`
              : `Data lama ${spec.table}[${prev[spec.pkCol]}] hilang atau diganti baris lain; recovery dibatalkan fail-closed.`,
          });
          continue;
        }

        const changedColumns = [];
        for (const col of requiredCols) {
          if (prev[col] !== nowRow[col]) {
            changedColumns.push({
              column: col,
              expected: prev[col],
              actual: nowRow[col],
            });
          }
        }
        if (changedColumns.length > 0) {
          conflicts.push({
            stepId: `legacy:${spec.table}:${prev[spec.pkCol]}`,
            table: spec.table,
            pkValue: prev[spec.pkCol],
            reason: "LEGACY_ROW_MODIFIED",
            changedColumns,
            manualAction: `Data lama ${spec.table}[${prev[spec.pkCol]}] berubah pada kolom [${changedColumns
              .map((c) => c.column)
              .join(",")}]; recovery dibatalkan fail-closed.`,
          });
        }
      }
    }

    // 3) Periksa identitas PK, PK berubah, kunci sekunder alami, dan fingerprint seluruh kolom baris migrasi
    for (const rec of reversed) {
      const cols = Object.keys(rec.fingerprint);
      const res = driver.queryJson(
        `SELECT ${cols.join(", ")} FROM ${rec.table} WHERE ${sqlPredicate(rec.pkColumn, rec.pkValue)} LIMIT 1;`
      );
      const liveRow = res?.[0]?.results?.[0] ?? null;

      if (!liveRow) {
        // Cek apakah baris masih ada dengan fingerprint non-PK identik tetapi PK berubah
        const nonPkEntries = Object.entries(rec.fingerprint).filter(([col]) => col !== rec.pkColumn);
        const nonPkWhere = nonPkEntries.map(([col, val]) => sqlPredicate(col, val)).join(" AND ");
        const pkChangedRes = nonPkWhere
          ? driver.queryJson(
              `SELECT ${cols.join(", ")} FROM ${rec.table} WHERE ${nonPkWhere} LIMIT 1;`
            )
          : null;
        const pkChangedRow = pkChangedRes?.[0]?.results?.[0] ?? null;

        if (pkChangedRow) {
          conflicts.push({
            stepId: rec.stepId,
            table: rec.table,
            pkValue: rec.pkValue,
            reason: "PRIMARY_KEY_CHANGED",
            mismatchedFields: [
              {
                column: rec.pkColumn,
                expected: rec.pkValue,
                actual: pkChangedRow[rec.pkColumn] ?? null,
              },
            ],
            manualAction: `Identitas primary key pada ${rec.table} berubah dari '${rec.pkValue}' menjadi '${pkChangedRow[rec.pkColumn]}'. Periksa dan pulihkan dari snapshot manual.`,
          });
          continue;
        }

        // Cek kunci identitas sekunder alami tiap tabel (jika PK dan kolom lain berubah bersamaan)
        let secondaryWhere = "";
        if (rec.table === "admin_users") {
          secondaryWhere = `(${sqlPredicate("email", rec.fingerprint.email)} OR ${sqlPredicate("username", rec.fingerprint.username)})`;
        } else if (rec.table === "site_settings") {
          secondaryWhere = `(${sqlPredicate("value", rec.fingerprint.value)} AND ${sqlPredicate("updated_at", rec.fingerprint.updated_at)})`;
        } else if (rec.table === "site_content") {
          secondaryWhere = `(${sqlPredicate("page", rec.fingerprint.page)} AND ${sqlPredicate("section", rec.fingerprint.section)} AND ${sqlPredicate("updated_at", rec.fingerprint.updated_at)})`;
        } else if (rec.table === "content_history") {
          secondaryWhere = `(${sqlPredicate("content_key", rec.fingerprint.content_key)} AND ${sqlPredicate("created_at", rec.fingerprint.created_at)})`;
        } else if (rec.table === "feedback") {
          secondaryWhere = `(${sqlPredicate("created_at", rec.fingerprint.created_at)} AND ${sqlPredicate("message", rec.fingerprint.message)})`;
        }

        const secRes = secondaryWhere
          ? driver.queryJson(
              `SELECT ${rec.pkColumn} AS current_pk FROM ${rec.table} WHERE ${secondaryWhere} LIMIT 1;`
            )
          : null;
        const secRow = secRes?.[0]?.results?.[0] ?? null;
        if (secRow) {
          conflicts.push({
            stepId: rec.stepId,
            table: rec.table,
            pkValue: rec.pkValue,
            reason: "PRIMARY_KEY_CHANGED",
            mismatchedFields: [
              {
                column: rec.pkColumn,
                expected: rec.pkValue,
                actual: secRow.current_pk ?? null,
              },
            ],
            manualAction: `Identitas baris pada ${rec.table} berubah (PK baru '${secRow.current_pk}'); recovery dibatalkan fail-closed.`,
          });
          continue;
        }

        missingByPk.push(rec);
        continue;
      }

      const mismatchedFields = [];
      for (const col of cols) {
        if ((liveRow[col] ?? null) !== (rec.fingerprint[col] ?? null)) {
          mismatchedFields.push({
            column: col,
            expected: rec.fingerprint[col] ?? null,
            actual: liveRow[col] ?? null,
          });
        }
      }

      if (mismatchedFields.length > 0) {
        conflicts.push({
          stepId: rec.stepId,
          table: rec.table,
          pkValue: rec.pkValue,
          reason: "COLUMN_MUTATED",
          mismatchedFields,
        });
        continue;
      }

      const whereClause = Object.entries(rec.fingerprint)
        .map(([col, val]) => sqlPredicate(col, val))
        .join(" AND ");
      deletePlans.push({
        stepId: rec.stepId,
        table: rec.table,
        pkValue: rec.pkValue,
        sql: `DELETE FROM ${rec.table} WHERE ${whereClause};`,
      });
    }

    // 3) Wajibkan currentCount === expectedCount untuk SETIAP tabel dalam recovery
    const currentCounts = readTargetCountsViaDriver(driver);
    for (const tbl of tablesInRecovery) {
      const beforeCount = beforeCountsMap[tbl];
      const insertedForTable = insertedRecords.filter((r) => r.table === tbl).length;
      const missingForTable = missingByPk.filter((m) => m.table === tbl).length;
      const expectedCount = beforeCount + insertedForTable - missingForTable;
      const actualCount = Number(currentCounts[tbl] ?? 0);

      if (actualCount !== expectedCount) {
        conflicts.push({
          stepId: `table:${tbl}`,
          table: tbl,
          pkValue: null,
          reason: "TABLE_ROW_COUNT_MISMATCH",
          expectedCount,
          actualCount,
          beforeCount,
          insertedForTable,
          missingForTable,
          manualAction: `Jumlah baris tabel ${tbl} tidak cocok (expected=${expectedCount}, actual=${actualCount}); kemungkinan baris lama hilang atau ada baris pengganti tak teridentifikasi. Hentikan recovery dan periksa manual.`,
        });
      }
    }

    if (conflicts.length > 0) {
      const countSummaries = conflicts
        .filter((c) => c.reason === "TABLE_ROW_COUNT_MISMATCH")
        .map((c) => `${c.table}: expected=${c.expectedCount}, actual=${c.actualCount}`)
        .join("; ");
      const err = new Error(
        `RECOVERY_CONFLICT_DETECTED: ${conflicts.length} konflik terdeteksi (${
          countSummaries || "perubahan kolom/identitas PK"
        }); transaksi recovery di-rollback tanpa menghapus apa pun.`
      );
      err.conflicts = conflicts;
      throw err;
    }

    // 4) Hitung alreadyAbsentCount HANYA setelah seluruh validasi identitas & jumlah tabel berhasil
    const alreadyAbsentCount = missingByPk.length;
    const absentStepIds = missingByPk.map((m) => m.stepId);

    let deletedCount = 0;
    for (const plan of deletePlans) {
      const { changes } = driver.execSqlStatement(plan.sql);
      if (changes !== 1) {
        throw new Error(
          `RECOVERY_DELETE_FAILED: Penghapusan ${plan.stepId} gagal (changes=${changes}); seluruh transaksi recovery di-rollback.`
        );
      }
      deletedCount += changes;
    }

    return {
      status: "RECOVERY_APPLIED",
      atomicTransaction: true,
      checkedCount: reversed.length,
      deletedCount,
      alreadyAbsentCount,
      absentStepIds,
      conflicts: [],
    };
  });
}

export function ensureSnapshotPathUnused(snapshotPath) {
  ensureArtifactPathUnused(snapshotPath, "SNAPSHOT_ALREADY_EXISTS", "snapshot");
}

export function ensureArtifactPathUnused(artifactPath, errorCode = "ARTIFACT_ALREADY_EXISTS", label = "artefak") {
  if (artifactPath && fs.existsSync(artifactPath)) {
    throw new Error(
      `${errorCode}: Berkas ${label} '${artifactPath}' sudah ada dan tidak boleh ditimpa.`
    );
  }
}

export function writeRestrictedJsonFile(filePath, payload, errorCode = "ARTIFACT_ALREADY_EXISTS", label = "artefak") {
  validateArtifactLocationSafe(filePath, label);
  ensureArtifactPathUnused(filePath, errorCode, label);
  const parentDir = path.dirname(filePath);
  fs.mkdirSync(parentDir, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(parentDir, 0o700);
  } catch {
    // Windows NTFS ignores POSIX octal bits cleanly
  }
  const serialized = `${JSON.stringify(payload, null, 2)}\n`;
  const fd = fs.openSync(filePath, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL, 0o600);
  try {
    fs.writeFileSync(fd, serialized, "utf8");
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Ignore on filesystems without POSIX chmod
  }
  return {
    path: filePath,
    sizeBytes: Buffer.byteLength(serialized, "utf8"),
    sha256: sha256Buffer(Buffer.from(serialized, "utf8")),
  };
}

const UNSAFE_ARTIFACT_SUBDIRS = ["public", ".open-next", ".next", "src"];

export function validateArtifactLocationSafe(targetPath, label = "artefak") {
  const resolvedTarget = path.resolve(targetPath);
  for (const unsafeSub of UNSAFE_ARTIFACT_SUBDIRS) {
    const forbiddenRoot = path.resolve(PROJECT_ROOT, unsafeSub);
    if (
      resolvedTarget === forbiddenRoot ||
      resolvedTarget.startsWith(`${forbiddenRoot}${path.sep}`)
    ) {
      throw new Error(
        `UNSAFE_ARTIFACT_LOCATION: Lokasi ${label} ('${resolvedTarget}') dilarang berada di dalam direktori deploy/kode '${unsafeSub}/'.`
      );
    }
  }
}

function appendWalRecordSync(walFd, record) {
  const line = `${JSON.stringify({ ...record, recordedAt: new Date().toISOString() })}\n`;
  fs.writeFileSync(walFd, line, "utf8");
  fs.fsyncSync(walFd);
}

export function reconstructRecoveryLedgerFromWal(walPath, driver = null) {
  if (!walPath || !fs.existsSync(walPath)) {
    throw new Error(`WAL_NOT_FOUND: Berkas jurnal pemulihan tidak ditemukan di '${walPath}'.`);
  }
  const rawLines = fs.readFileSync(walPath, "utf8").split(/\r?\n/).filter(Boolean);
  const events = [];
  let truncatedTrailingLine = false;
  for (let idx = 0; idx < rawLines.length; idx += 1) {
    try {
      events.push(JSON.parse(rawLines[idx]));
    } catch {
      if (idx === rawLines.length - 1) {
        truncatedTrailingLine = true;
      } else {
        throw new Error(`WAL_CORRUPT: Jurnal WAL rusak pada baris ${idx + 1}.`);
      }
    }
  }

  const preEvent = events.find((e) => e.phase === "PRE_INSERT");
  if (!preEvent) {
    throw new Error("WAL_INCOMPLETE: Jurnal WAL tidak memuat rekaman PRE_INSERT.");
  }

  const committedEvents = events.filter((e) => e.phase === "STEP_COMMITTED");
  const intentEvents = events.filter((e) => e.phase === "STEP_INTENT");
  const allInsertsCompleted = events.some((e) => e.phase === "ALL_INSERTS_COMPLETED_UNVERIFIED");

  const committedIndexes = new Set(committedEvents.map((e) => e.stepIndex));
  const trailingIntent = [...intentEvents]
    .reverse()
    .find((i) => !committedIndexes.has(i.stepIndex)) || null;

  const insertedStepRecords = committedEvents.map((e) => ({
    stepId: e.stepId,
    table: e.table,
    pkColumn: e.pkColumn,
    pkType: e.pkType,
    pkValue: e.pkValue,
    fingerprint: e.fingerprint,
  }));
  const completedSteps = committedEvents.map((e) => ({
    stepIndex: e.stepIndex,
    stepId: e.stepId,
    table: e.table,
    pkValue: e.pkValue,
    changes: e.changes,
  }));

  let uncertainInFlightResolution = trailingIntent ? "UNRESOLVED" : null;
  if (driver && trailingIntent?.fingerprint && trailingIntent?.pkColumn) {
    const predicates = Object.entries(trailingIntent.fingerprint).map(([c, v]) => sqlPredicate(c, v));
    const probe = driver.queryJson(
      `SELECT ${sqlLiteral(trailingIntent.pkValue)} AS pk_probe FROM ${trailingIntent.table} WHERE ${predicates.join(
        " AND "
      )} LIMIT 1;`
    );
    const landed = Array.isArray(probe?.[0]?.results) && probe[0].results.length > 0;
    if (landed) {
      uncertainInFlightResolution = "APPLIED_BEFORE_CRASH";
      insertedStepRecords.push({
        stepId: trailingIntent.stepId,
        table: trailingIntent.table,
        pkColumn: trailingIntent.pkColumn,
        pkType: trailingIntent.pkType,
        pkValue: trailingIntent.pkValue,
        fingerprint: trailingIntent.fingerprint,
      });
    } else {
      uncertainInFlightResolution = "NOT_APPLIED_BEFORE_CRASH";
    }
  }

  const crashState = allInsertsCompleted
    ? "CRASH_BEFORE_VERIFICATION"
    : committedEvents.length === 0 && !trailingIntent
      ? "CRASH_BEFORE_FIRST_INSERT"
      : "CRASH_MID_EXECUTION";

  return {
    status: crashState,
    reconstructedFromWal: walPath,
    truncatedTrailingLine,
    atomicTransactionGuaranteed: Boolean(preEvent.atomicTransactionGuaranteed),
    target: preEvent.target,
    db: preEvent.db,
    writeFreeze: preEvent.writeFreeze,
    preSnapshot: preEvent.preSnapshot,
    beforeCounts: preEvent.beforeCounts,
    beforeRows: preEvent.beforeRows,
    totalPlannedSteps: preEvent.totalPlannedSteps,
    completedStepCount: completedSteps.length,
    completedSteps,
    uncertainInFlightResolution,
    uncertainInFlightStep: trailingIntent
      ? {
          stepIndex: trailingIntent.stepIndex,
          stepId: trailingIntent.stepId,
          table: trailingIntent.table,
          pkColumn: trailingIntent.pkColumn,
          pkValue: trailingIntent.pkValue,
        }
      : null,
    insertedStepRecords,
    recoverySql: buildConditionalRecoverySql(insertedStepRecords),
  };
}

/**
 * R-02: Memvalidasi integritas & kelengkapan snapshot terhadap kelima tabel wajib
 * (JSON maupun SQL dump dari `wrangler d1 export`) sebelum mengizinkan query tulis apa pun.
 */
export function verifySnapshotFileIntegrity(snapshotPath, reportedMeta = null) {
  if (!snapshotPath || !fs.existsSync(snapshotPath)) {
    throw new Error(`SNAPSHOT_NOT_FOUND: Berkas snapshot tidak ditemukan di '${snapshotPath}'.`);
  }
  const stat = fs.statSync(snapshotPath);
  if (!stat.isFile() || stat.size <= 0) {
    throw new Error(`SNAPSHOT_EMPTY_OR_INVALID: Berkas snapshot '${snapshotPath}' kosong atau bukan file.`);
  }

  const rawBuf = fs.readFileSync(snapshotPath);
  const actualSha256 = sha256Buffer(rawBuf);

  if (reportedMeta?.sizeBytes !== undefined && reportedMeta.sizeBytes !== rawBuf.byteLength) {
    throw new Error(
      `SNAPSHOT_SIZE_MISMATCH: Ukuran disk (${rawBuf.byteLength}) != metadata (${reportedMeta.sizeBytes}).`
    );
  }
  if (reportedMeta?.sha256 && reportedMeta.sha256.toLowerCase() !== actualSha256) {
    throw new Error(
      `SNAPSHOT_CHECKSUM_MISMATCH: SHA-256 disk (${actualSha256}) != metadata (${reportedMeta.sha256}).`
    );
  }

  const text = rawBuf.toString("utf8");
  const isJsonFile = snapshotPath.toLowerCase().endsWith(".json");

  if (isJsonFile) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(`SNAPSHOT_UNREADABLE_JSON: Snapshot JSON '${snapshotPath}' rusak.`);
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(`SNAPSHOT_SCHEMA_INVALID: Snapshot JSON '${snapshotPath}' bukan objek.`);
    }
    for (const tbl of REQUIRED_SNAPSHOT_TABLES) {
      if (!Array.isArray(parsed[tbl])) {
        throw new Error(
          `SNAPSHOT_INCOMPLETE_TABLES: Snapshot JSON '${snapshotPath}' tidak memuat array tabel wajib '${tbl}'.`
        );
      }
      for (const row of parsed[tbl]) {
        if (!row || typeof row !== "object" || Array.isArray(row)) {
          throw new Error(
            `SNAPSHOT_ROW_CORRUPT: Baris tidak valid dalam tabel '${tbl}' pada snapshot '${snapshotPath}'.`
          );
        }
      }
    }
  } else {
    if (/<(?:!doctype|html|head|body)\b/i.test(text)) {
      throw new Error(`SNAPSHOT_UNREADABLE_SQL: Snapshot '${snapshotPath}' berisi HTML error, bukan dump SQL.`);
    }

    const missingTables = [];
    for (const tbl of REQUIRED_SNAPSHOT_TABLES) {
      const ddlPattern = new RegExp(
        `CREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?["\`\\[]?(?:main\\.)?${tbl}["\`\\]]?\\s*\\([\\s\\S]*?\\)\\s*;`,
        "i"
      );
      if (!ddlPattern.test(text)) {
        missingTables.push(tbl);
      }
    }

    if (missingTables.length > 0) {
      throw new Error(
        `SNAPSHOT_INCOMPLETE_TABLES: Snapshot SQL '${snapshotPath}' tidak memuat definisi CREATE TABLE lengkap untuk tabel wajib: ${missingTables.join(", ")}.`
      );
    }

    // Verifikasi ekstra: coba kompilasi DDL & data snapshot SQL ke SQLite :memory: untuk memastikan sintaks utuh
    try {
      const checkDb = new DatabaseSync(":memory:");
      checkDb.exec(text);
      for (const tbl of REQUIRED_SNAPSHOT_TABLES) {
        checkDb.prepare(`SELECT COUNT(*) AS c FROM ${tbl}`).get();
      }
      checkDb.close();
    } catch (sqlErr) {
      throw new Error(
        `SNAPSHOT_SQL_PARSE_FAILED: Snapshot SQL '${snapshotPath}' gagal divalidasi di SQLite: ${
          sqlErr instanceof Error ? sqlErr.message : String(sqlErr)
        }`
      );
    }
  }

  return {
    path: snapshotPath,
    sizeBytes: rawBuf.byteLength,
    sha256: actualSha256,
    verifiedTables: [...REQUIRED_SNAPSHOT_TABLES],
    readable: true,
  };
}

export function restoreLocalSqliteFromSnapshot(
  driver,
  snapshotPath,
  expectedMeta = null,
  restoreOpts = {}
) {
  if (!driver || driver.kind !== "local-sqlite" || !driver.sqlite) {
    throw new Error(
      "RESTORE_REMOTE_TARGET_BLOCKED: restoreLocalSqliteFromSnapshot() hanya diizinkan pada driver SQLite lokal terisolasi."
    );
  }
  if (restoreOpts?.confirm !== REQUIRED_RESTORE_CONFIRMATION) {
    throw new Error(
      `RESTORE_CONFIRMATION_REQUIRED: Pemulihan snapshot yang menimpa database tujuan wajib menyertakan confirm='${REQUIRED_RESTORE_CONFIRMATION}'.`
    );
  }
  const verified = verifySnapshotFileIntegrity(snapshotPath, expectedMeta);
  if (!snapshotPath.toLowerCase().endsWith(".json")) {
    throw new Error(
      "RESTORE_UNSUPPORTED_FORMAT: Pemulihan lokal terotomasi hanya mendukung snapshot JSON terstruktur."
    );
  }
  let rawSnap;
  try {
    rawSnap = JSON.parse(fs.readFileSync(snapshotPath, "utf8"));
  } catch {
    throw new Error(`SNAPSHOT_UNREADABLE_JSON: Snapshot JSON '${snapshotPath}' tidak dapat dibaca.`);
  }

  // D.1-D.3: Validasi ketat seluruh 13/6/8/8/10 kolom wajib & tipe data sebelum menyentuh DB; DILARANG mengisi default
  const normSnap = normalizeBaselineRowsObject(rawSnap, true);
  if (!normSnap) {
    throw new Error(
      "RESTORE_SNAPSHOT_INVALID: Snapshot pemulihan kehilangan kolom wajib, berisi kolom tambahan, duplikasi PK, atau tipe data tidak valid."
    );
  }

  let restoredCounts;
  driver.sqlite.exec("BEGIN IMMEDIATE;");
  try {
    driver.sqlite.exec("DELETE FROM feedback;");
    driver.sqlite.exec("DELETE FROM content_history;");
    driver.sqlite.exec("DELETE FROM site_content;");
    driver.sqlite.exec("DELETE FROM site_settings;");
    driver.sqlite.exec("DELETE FROM admin_sessions;");
    driver.sqlite.exec("DELETE FROM admin_users;");

    for (const u of normSnap.adminUsers) {
      driver.sqlite
        .prepare(
          `INSERT INTO admin_users (
             id, email, username, password_hash, password_salt, password_algo,
             role, is_active, must_reset_password, token_version, last_login_at, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          u.id,
          u.email,
          u.username,
          u.password_hash,
          u.password_salt,
          u.password_algo,
          u.role,
          u.is_active,
          u.must_reset_password,
          u.token_version,
          u.last_login_at,
          u.created_at,
          u.updated_at
        );
    }

    for (const st of normSnap.siteSettings) {
      driver.sqlite
        .prepare(
          `INSERT INTO site_settings (key, value, description, is_public, updated_at, updated_by)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(st.key, st.value, st.description, st.is_public, st.updated_at, st.updated_by);
    }

    for (const sc of normSnap.siteContent) {
      driver.sqlite
        .prepare(
          `INSERT INTO site_content (key, page, section, title, content, status, updated_at, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          sc.key,
          sc.page,
          sc.section,
          sc.title,
          sc.content,
          sc.status,
          sc.updated_at,
          sc.updated_by
        );
    }

    for (const ch of normSnap.contentHistory) {
      driver.sqlite
        .prepare(
          `INSERT INTO content_history (id, content_key, page, section, content, status, changed_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          ch.id,
          ch.content_key,
          ch.page,
          ch.section,
          ch.content,
          ch.status,
          ch.changed_by,
          ch.created_at
        );
    }

    for (const fb of normSnap.feedback) {
      driver.sqlite
        .prepare(
          `INSERT INTO feedback (id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          fb.id,
          fb.name,
          fb.email,
          fb.category,
          fb.message,
          fb.status,
          fb.ip_hash,
          fb.user_agent,
          fb.created_at,
          fb.updated_at
        );
    }

    // D.5: Sebelum COMMIT, verifikasi FK, integrity_check, DAN kesesuaian seluruh baris & kolom hasil restore terhadap snapshot
    const fkErrors = driver.sqlite.prepare("PRAGMA foreign_key_check;").all().length;
    if (fkErrors > 0) {
      throw new Error(`RESTORE_VERIFICATION_FAILED: Ditemukan ${fkErrors} pelanggaran foreign key pasca-restore.`);
    }
    const integrityCheck = driver.sqlite.prepare("PRAGMA integrity_check;").get()?.integrity_check;
    if (integrityCheck !== "ok") {
      throw new Error(`RESTORE_VERIFICATION_FAILED: PRAGMA integrity_check='${String(integrityCheck)}'.`);
    }

    const liveAfterRestore = normalizeBaselineRowsObject(captureAllTableRows(driver), false);
    if (!liveAfterRestore) {
      throw new Error("RESTORE_VERIFICATION_FAILED: Hasil pembacaan tabel pasca-restore tidak valid.");
    }
    for (const spec of BASELINE_TABLE_SPECS) {
      const expectedList = normSnap[spec.listKey];
      const liveList = liveAfterRestore[spec.listKey];
      if (expectedList.length !== liveList.length) {
        throw new Error(
          `RESTORE_VERIFICATION_MISMATCH: Jumlah baris '${spec.table}' (${liveList.length}) != snapshot (${expectedList.length}).`
        );
      }
      const requiredCols = Object.keys(spec.columns);
      for (let idx = 0; idx < expectedList.length; idx += 1) {
        const expRow = expectedList[idx];
        const actRow = liveList[idx];
        for (const col of requiredCols) {
          if (expRow[col] !== actRow[col]) {
            throw new Error(
              `RESTORE_VERIFICATION_MISMATCH: Kolom '${spec.table}[${expRow[spec.pkCol]}].${col}' hasil restore tidak identik dengan snapshot.`
            );
          }
        }
      }
    }

    restoredCounts = {
      admin_users: normSnap.adminUsers.length,
      site_settings: normSnap.siteSettings.length,
      site_content: normSnap.siteContent.length,
      content_history: normSnap.contentHistory.length,
      feedback: normSnap.feedback.length,
    };

    driver.sqlite.exec("COMMIT;");
  } catch (err) {
    try {
      driver.sqlite.exec("ROLLBACK;");
    } catch {
      // Ignore secondary rollback error
    }
    throw err;
  }

  return {
    status: "SNAPSHOT_RESTORED",
    atomicTransaction: true,
    snapshot: verified,
    restoredCounts,
  };
}

const ALL_SCHEMA_TABLES = [
  "admin_users",
  "admin_sessions",
  "site_settings",
  "site_content",
  "content_history",
  "feedback",
];

/**
 * F-02: Mengklasifikasikan kondisi database target sebelum pemulihan SQL agar
 * database kosong, skema parsial, tabel kosong, dan tabel berisi data dibedakan tegas.
 */
export function classifySqlRestoreTargetState(driver) {
  const tablesRes = driver.queryJson(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC;"
  );
  const existingNames = new Set(
    (tablesRes?.[0]?.results || []).map((r) => String(r.name || "").trim()).filter(Boolean)
  );
  const presentTables = ALL_SCHEMA_TABLES.filter((t) => existingNames.has(t));
  const missingTables = ALL_SCHEMA_TABLES.filter((t) => !existingNames.has(t));
  const tableCounts = {};
  let totalRows = 0;

  for (const tbl of presentTables) {
    const cntRes = driver.queryJson(`SELECT COUNT(*) AS total FROM ${tbl};`);
    const cnt = Number(cntRes?.[0]?.results?.[0]?.total ?? 0);
    tableCounts[tbl] = cnt;
    totalRows += cnt;
  }

  let state = "EMPTY_SCHEMA";
  if (presentTables.length === 0) {
    state = "EMPTY_SCHEMA";
  } else if (missingTables.length > 0) {
    state = totalRows > 0 ? "PARTIAL_SCHEMA_WITH_DATA" : "PARTIAL_SCHEMA";
  } else if (totalRows === 0) {
    state = "EMPTY_TABLES_ONLY";
  } else {
    state = "PARTIAL_OR_MIGRATED_DATA";
  }

  return {
    state,
    presentTables,
    missingTables,
    tableCounts,
    totalRows,
  };
}

/**
 * F-02: Menilai keamanan pemulihan snapshot `.sql` (`wrangler d1 export`) secara langsung.
 * Mengembalikan `status: "BLOCKED"` jika target non-kosong atau driver tidak mendukung transaksi atomik.
 */
export function inspectSqlRestoreSafety(driver, sqlSnapshotText) {
  if (typeof sqlSnapshotText !== "string" || !sqlSnapshotText.trim()) {
    throw new Error("SNAPSHOT_UNREADABLE_SQL: Konten snapshot SQL kosong atau tidak valid.");
  }

  const targetState = classifySqlRestoreTargetState(driver);
  const hasBareCreateTable = /\bCREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS\b)/i.test(sqlSnapshotText);
  const hasBareInsert = /\bINSERT\s+(?:OR\s+IGNORE\s+)?INTO\b/i.test(sqlSnapshotText);
  const hasDeleteReset = /\bDELETE\s+FROM\b/i.test(sqlSnapshotText);

  const createTableConflictRisk = hasBareCreateTable && targetState.state !== "EMPTY_SCHEMA";
  const duplicateInsertOrPkConflictRisk = hasBareInsert && targetState.totalRows > 0;
  const leftoverDataRisk = targetState.totalRows > 0 && !hasDeleteReset;
  const nonAtomicRemoteCliRisk = !driver?.supportsAtomicTransaction;

  const blockers = [];
  if (createTableConflictRisk) {
    blockers.push("CREATE_TABLE_CONFLICT: Dump SQL memuat bare CREATE TABLE pada DB yang sudah memiliki tabel.");
  }
  if (duplicateInsertOrPkConflictRisk) {
    blockers.push("DUPLICATE_INSERT_OR_PK_CONFLICT: DB target masih berisi baris sehingga INSERT snapshot berisiko konflik PK/UNIQUE.");
  }
  if (leftoverDataRisk) {
    blockers.push("LEFTOVER_DATA_RISK: Dump SQL tidak membersihkan baris parsial/baru sebelum INSERT.");
  }
  if (nonAtomicRemoteCliRisk) {
    blockers.push("NON_ATOMIC_REMOTE_CLI: Wrangler remote D1 execute tidak menjamin rollback atomik lintas statement apabila gagal di tengah restore.");
  }

  const safeForDirectRemoteExecution = blockers.length === 0;
  return {
    status: safeForDirectRemoteExecution ? "SAFE_EMPTY_ATOMIC" : "BLOCKED",
    safeForDirectRemoteExecution,
    targetState,
    risks: {
      createTableConflictRisk,
      duplicateInsertOrPkConflictRisk,
      leftoverDataRisk,
      nonAtomicRemoteCliRisk,
    },
    blockers,
  };
}

function emptyManifestAccumulator() {
  return {
    insertedAdminUserIds: [],
    insertedSettingKeys: [],
    insertedContentKeys: [],
    insertedHistoryIds: [],
    insertedFeedbackIds: [],
    skippedConflictSteps: [],
    foreignKeyFixupsToNull: 0,
  };
}

function recordStepResult(manifest, insertedStepRecords, step, changesCount) {
  if (changesCount <= 0) {
    manifest.skippedConflictSteps.push(step.stepId);
    return;
  }
  insertedStepRecords.push(step);
  if (step.pkType === "admin_id") manifest.insertedAdminUserIds.push(step.pkValue);
  else if (step.pkType === "setting_key") manifest.insertedSettingKeys.push(step.pkValue);
  else if (step.pkType === "content_key") manifest.insertedContentKeys.push(step.pkValue);
  else if (step.pkType === "history_id") manifest.insertedHistoryIds.push(step.pkValue);
  else if (step.pkType === "feedback_id") manifest.insertedFeedbackIds.push(step.pkValue);
}

export function createWranglerRemoteDriver(dbName) {
  const wranglerBin = path.join(PROJECT_ROOT, "node_modules/wrangler/bin/wrangler.js");

  const execWrangler = (extraArgs) =>
    execFileSync(process.execPath, [wranglerBin, ...extraArgs], {
      cwd: PROJECT_ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });

  return {
    kind: "wrangler-remote-d1",
    atomicTransactionGuaranteed: false,
    supportsAtomicTransaction: false,
    snapshotExtension: ".sql",
    verifyWriteFreeze(proof, opts = {}) {
      if (!proof || proof.mechanism === "sqlite-exclusive-lock") {
        return { verified: false, reason: "Mekanisme write-freeze remote tidak valid." };
      }
      const twa = proof?.domainProofs?.targetWorkerAvailability;
      const pf = proof?.domainProofs?.publicFeedback;
      if (!twa || typeof twa !== "object" || !["UNROUTED_NO_PUBLIC_ACCESS", "ROUTED_MAINTENANCE_503"].includes(twa.state)) {
        return {
          verified: false,
          reason:
            "targetWorkerAvailability pada proof write-freeze wajib menyatakan UNROUTED_NO_PUBLIC_ACCESS atau ROUTED_MAINTENANCE_503.",
        };
      }
      if (twa.state === "UNROUTED_NO_PUBLIC_ACCESS") {
        if (
          twa.workersDevDisabledInConfig !== true ||
          twa.zeroPublicRoutesVerified !== true ||
          twa.liveHttpProbePossible !== false
        ) {
          return {
            verified: false,
            reason:
              "Bukti UNROUTED_NO_PUBLIC_ACCESS tidak konsisten (workersDevDisabledInConfig, zeroPublicRoutesVerified, liveHttpProbePossible=false wajib dipenuhi).",
          };
        }
        if (
          pf?.targetWorkerHttp503Claimed === true ||
          pf?.probeTarget === "target-worker" ||
          pf?.targetScope === "target-worker" ||
          pf?.targetScope === "routed-production"
        ) {
          return {
            verified: false,
            reason:
              "Klaim probe HTTP 503 pada Worker tujuan ditolak karena Worker berstatus UNROUTED_NO_PUBLIC_ACCESS.",
          };
        }
        if (pf?.targetScope !== "legacy-source" || pf?.returningMaintenance503 !== true || proof.publicWritesDisabledVerified !== true) {
          return {
            verified: false,
            reason:
              "Saat Worker tujuan belum di-route, bukti freeze sumber lama (legacy-source 503/paused) dan publicWritesDisabledVerified=true wajib terpenuhi.",
          };
        }
      } else if (twa.state === "ROUTED_MAINTENANCE_503") {
        if (
          twa.liveHttpProbePossible !== true ||
          proof.publicWritesDisabledVerified !== true ||
          (pf?.targetScope !== "target-worker" && pf?.targetScope !== "routed-production")
        ) {
          return {
            verified: false,
            reason:
              "Mode ROUTED_MAINTENANCE_503 wajib menyertakan verifikasi live probe pada target-worker yang mengembalikan HTTP 503.",
          };
        }
      }
      if (opts?.wranglerConfig && fs.existsSync(opts.wranglerConfig)) {
        const cfg = parseJsonc(fs.readFileSync(opts.wranglerConfig, "utf8"));
        const prodEnv = cfg?.env?.production;
        const hasRoutes = (Array.isArray(prodEnv?.routes) && prodEnv.routes.length > 0) || Boolean(prodEnv?.route);
        const workersDevEnabled = prodEnv?.workers_dev !== false;
        if (twa.state === "UNROUTED_NO_PUBLIC_ACCESS" && (hasRoutes || workersDevEnabled)) {
          return {
            verified: false,
            reason:
              "Konflik konfigurasi env.production: workers_dev atau routes aktif padahal bukti menyatakan UNROUTED_NO_PUBLIC_ACCESS.",
          };
        }
        if (twa.state === "ROUTED_MAINTENANCE_503" && !hasRoutes) {
          return {
            verified: false,
            reason:
              "Konflik konfigurasi env.production: routes kosong sehingga Worker tujuan tidak dapat menerima probe HTTP 503.",
          };
        }
      }
      const res = this.queryJson(
        "SELECT COUNT(*) AS active_sessions FROM admin_sessions WHERE expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now');"
      );
      const activeSessions = Number(res?.[0]?.results?.[0]?.active_sessions ?? 0);
      if (activeSessions > 0) {
        return {
          verified: false,
          reason: `Masih terdapat ${activeSessions} sesi admin aktif; bekukan sesi sebelum migrasi.`,
        };
      }
      return {
        verified: true,
        mechanism: proof.mechanism,
        activeSessions: 0,
        publicWritesDisabledVerified: true,
        targetWorkerAvailabilityState: twa.state,
      };
    },
    exportSnapshot(outputPath) {
      ensureSnapshotPathUnused(outputPath);
      fs.mkdirSync(path.dirname(outputPath), { recursive: true, mode: 0o700 });
      try {
        fs.chmodSync(path.dirname(outputPath), 0o700);
      } catch {
        // Ignore on Windows
      }
      execWrangler(["d1", "export", dbName, "--env", "production", "--remote", "--output", outputPath]);
      try {
        fs.chmodSync(outputPath, 0o600);
      } catch {
        // Ignore on Windows
      }
      const buf = fs.readFileSync(outputPath);
      return { path: outputPath, sizeBytes: buf.byteLength, sha256: sha256Buffer(buf) };
    },
    queryJson(sqlCommand) {
      const raw = execWrangler([
        "d1",
        "execute",
        dbName,
        "--env",
        "production",
        "--remote",
        "--json",
        "--command",
        sqlCommand,
      ]);
      return JSON.parse(raw);
    },
    execSqlStatement(sqlCommand) {
      const raw = execWrangler([
        "d1",
        "execute",
        dbName,
        "--env",
        "production",
        "--remote",
        "--json",
        "--command",
        sqlCommand,
      ]);
      const parsed = JSON.parse(raw);
      const changes = Number(parsed?.[0]?.meta?.changes ?? 0);
      return { changes };
    },
  };
}

export function createLocalSqliteDriver(sqliteFilePath) {
  fs.mkdirSync(path.dirname(sqliteFilePath), { recursive: true });
  const sqlite = new DatabaseSync(sqliteFilePath);
  sqlite.exec("PRAGMA foreign_keys = ON;");

  return {
    kind: "local-sqlite",
    atomicTransactionGuaranteed: false,
    supportsAtomicTransaction: true,
    snapshotExtension: ".json",
    sqlite,
    verifyWriteFreeze(proof) {
      try {
        sqlite.exec("BEGIN IMMEDIATE;");
        sqlite.exec("ROLLBACK;");
        return {
          verified: true,
          mechanism: proof?.mechanism || "sqlite-exclusive-lock",
          atomicBaselineSupported: true,
        };
      } catch (err) {
        return {
          verified: false,
          reason: err instanceof Error ? err.message : String(err),
        };
      }
    },
    runInTransaction(fn) {
      sqlite.exec("BEGIN IMMEDIATE;");
      try {
        const result = fn();
        sqlite.exec("COMMIT;");
        return result;
      } catch (err) {
        try {
          sqlite.exec("ROLLBACK;");
        } catch {
          // Ignore secondary rollback error
        }
        throw err;
      }
    },
    exportSnapshot(outputPath) {
      ensureSnapshotPathUnused(outputPath);
      const dir = path.dirname(outputPath);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      try {
        fs.chmodSync(dir, 0o700);
      } catch {
        // Ignore on Windows
      }
      const snapshotData = {};
      for (const tbl of REQUIRED_SNAPSHOT_TABLES) {
        snapshotData[tbl] = sqlite.prepare(`SELECT * FROM ${tbl}`).all();
      }
      const text = `${JSON.stringify(snapshotData, null, 2)}\n`;
      const fd = fs.openSync(outputPath, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL, 0o600);
      try {
        fs.writeFileSync(fd, text, "utf8");
      } finally {
        fs.closeSync(fd);
      }
      try {
        fs.chmodSync(outputPath, 0o600);
      } catch {
        // Ignore on Windows
      }
      const buf = Buffer.from(text, "utf8");
      return { path: outputPath, sizeBytes: buf.byteLength, sha256: sha256Buffer(buf) };
    },
    queryJson(sqlCommand) {
      const statements = sqlCommand
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean);
      return statements.map((stmtText) => ({
        results: sqlite.prepare(stmtText).all(),
      }));
    },
    execSqlStatement(sqlCommand) {
      const info = sqlite.prepare(sqlCommand.replace(/;\s*$/, "")).run();
      return { changes: Number(info.changes ?? 0) };
    },
    close() {
      sqlite.close();
    },
  };
}

export async function runInMemorySimulation(validated) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  const initSql = fs.readFileSync(path.join(PROJECT_ROOT, "d1/migrations/0001_kronabel_d1_init.sql"), "utf8");
  const seedSql = fs.readFileSync(path.join(PROJECT_ROOT, "d1/migrations/0002_kronabel_d1_seed_v125.sql"), "utf8");
  sqlite.exec(initSql);

  const wrap = (query, boundArgs = []) => ({
    bind(...values) {
      return wrap(query, values);
    },
    async first(col) {
      const row = sqlite.prepare(query).get(...boundArgs) ?? null;
      return row ? (col ? (row[col] ?? null) : row) : null;
    },
    async all() {
      return { results: sqlite.prepare(query).all(...boundArgs), success: true, meta: {} };
    },
    async run() {
      const info = sqlite.prepare(query).run(...boundArgs);
      return { results: [], success: true, meta: { changes: Number(info.changes ?? 0) } };
    },
  });

  const db = {
    prepare: (q) => wrap(q),
    async batch(statements) {
      sqlite.exec("BEGIN IMMEDIATE;");
      try {
        const results = [];
        for (const st of statements) {
          results.push(await st.run());
        }
        sqlite.exec("COMMIT;");
        return results;
      } catch (err) {
        sqlite.exec("ROLLBACK;");
        throw err;
      }
    },
  };
  const beforeCounts = await readProductionTableCounts(db);
  const execManifest = await executeProductionBundleOnD1(db, validated);
  sqlite.exec(seedSql);
  const afterCounts = await readProductionTableCounts(db);
  const repeatManifest = await executeProductionBundleOnD1(db, validated);
  const fkErrors = sqlite.prepare("PRAGMA foreign_key_check;").all().length;
  const integrityCheck = sqlite.prepare("PRAGMA integrity_check;").get().integrity_check;
  sqlite.close();

  return {
    beforeCounts,
    execManifest,
    afterCounts,
    repeatInsertedCount:
      repeatManifest.insertedAdminUserIds.length +
      repeatManifest.insertedSettingKeys.length +
      repeatManifest.insertedContentKeys.length +
      repeatManifest.insertedHistoryIds.length +
      repeatManifest.insertedFeedbackIds.length,
    fkErrors,
    integrityCheck,
  };
}

/**
 * R-04A: Mengambil SELURUH kolom pada 5 tabel untuk perbandingan lengkap sebelum & sesudah migrasi.
 */
export function captureAllTableRows(driver) {
  const res = driver.queryJson(
    [
      "SELECT id, email, username, password_hash, password_salt, password_algo, role, is_active, must_reset_password, token_version, last_login_at, created_at, updated_at FROM admin_users ORDER BY id ASC;",
      "SELECT key, value, description, is_public, updated_at, updated_by FROM site_settings ORDER BY key ASC;",
      "SELECT key, page, section, title, content, status, updated_at, updated_by FROM site_content ORDER BY key ASC;",
      "SELECT id, content_key, page, section, content, status, changed_by, created_at FROM content_history ORDER BY id ASC;",
      "SELECT id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at FROM feedback ORDER BY id ASC;",
    ].join(" ")
  );
  return {
    adminUsers: res?.[0]?.results || [],
    siteSettings: res?.[1]?.results || [],
    siteContent: res?.[2]?.results || [],
    contentHistory: res?.[3]?.results || [],
    feedback: res?.[4]?.results || [],
  };
}

function readTargetCountsViaDriver(driver) {
  const res = driver.queryJson(
    [
      "SELECT COUNT(*) AS total FROM admin_users;",
      "SELECT COUNT(*) AS total FROM admin_sessions;",
      "SELECT COUNT(*) AS total FROM site_settings;",
      "SELECT COUNT(*) AS total FROM site_content;",
      "SELECT COUNT(*) AS total FROM content_history;",
      "SELECT COUNT(*) AS total FROM feedback;",
    ].join(" ")
  );
  return {
    admin_users: Number(res?.[0]?.results?.[0]?.total ?? 0),
    admin_sessions: Number(res?.[1]?.results?.[0]?.total ?? 0),
    site_settings: Number(res?.[2]?.results?.[0]?.total ?? 0),
    site_content: Number(res?.[3]?.results?.[0]?.total ?? 0),
    content_history: Number(res?.[4]?.results?.[0]?.total ?? 0),
    feedback: Number(res?.[5]?.results?.[0]?.total ?? 0),
  };
}

/**
 * R-04B + R-04A: Verifikasi pasca-impor ketat terhadap target kanonis & keutuhan data lama.
 * Jika konflik data lama membuat target kanonis (superadmin / v1.2.5 / kronabel.my.id / site_content)
 * tidak terpenuhi, status WAJIB `BLOCKED` (tidak boleh `EXECUTE_PASS`) tanpa menimpa data lama.
 */
export function verifyPostImportIntegrityViaDriver(driver, validated, beforeRows) {
  const counts = readTargetCountsViaDriver(driver);
  const fkCheck = driver.queryJson("PRAGMA foreign_key_check;");
  const fkCheckOk = Array.isArray(fkCheck) && fkCheck[0]?.success !== false && Array.isArray(fkCheck?.[0]?.results);
  const fkErrors = fkCheckOk ? fkCheck[0].results.length : 0;

  const isRemoteD1Driver = driver?.kind === "wrangler-remote-d1";
  let integrityCheckMode = "sqlite-pragma-integrity-check";
  let integrityCheckExecuted = false;
  let integrityOk = false;
  let remoteIntegrityNote = null;

  if (isRemoteD1Driver) {
    // Cloudflare D1 HTTP API menolak PRAGMA integrity_check (SQLITE_AUTH [code: 7500]);
    // jangan pernah mengirimnya ke API remote dan jangan mengklaim integrity_check remote lulus.
    integrityCheckMode = "d1-remote-pragma-unsupported";
    integrityCheckExecuted = false;
    integrityOk = null;
    remoteIntegrityNote =
      "PRAGMA integrity_check tidak didukung oleh Cloudflare D1 remote API (SQLITE_AUTH [code: 7500]); verifikasi remote mengandalkan PRAGMA foreign_key_check serta pemeriksaan penuh baris, kolom, dan nilai hasil impor.";
  } else {
    const intRes = driver.queryJson("PRAGMA integrity_check;");
    integrityCheckExecuted = true;
    integrityOk = intRes?.[0]?.results?.[0]?.integrity_check === "ok";
  }

  const afterRows = captureAllTableRows(driver);
  const canonicalBlockers = [];

  // 1. Verifikasi superadmin (ID, email, username, role, status aktif, marker non-login)
  const superadminChecks = validated.adminUsers
    .filter((a) => a.role === "superadmin")
    .map((expectedAdmin) => {
      const liveById = afterRows.adminUsers.find((r) => r.id === expectedAdmin.id);
      const liveByEmail = afterRows.adminUsers.find(
        (r) => String(r.email || "").toLowerCase() === expectedAdmin.email.toLowerCase()
      );
      const liveByUsername = afterRows.adminUsers.find((r) => r.username === expectedAdmin.username);
      const live = liveById || liveByEmail || liveByUsername;

      if (!live) {
        canonicalBlockers.push({
          target: `admin_users:${expectedAdmin.id}`,
          reason: "SUPERADMIN_MISSING",
          manualAction: `Pastikan akun superadmin id=${expectedAdmin.id} tersedia di tabel admin_users.`,
        });
        return { id: expectedAdmin.id, ok: false, reason: "SUPERADMIN_MISSING" };
      }

      const match =
        live.id === expectedAdmin.id &&
        String(live.email || "").toLowerCase() === expectedAdmin.email.toLowerCase() &&
        live.username === expectedAdmin.username &&
        live.role === "superadmin" &&
        Number(live.is_active) === 1 &&
        live.password_hash === "!CF_ACCESS_MANAGED!" &&
        live.password_algo === "cloudflare-access-rs256";

      if (!match) {
        canonicalBlockers.push({
          target: `admin_users:${expectedAdmin.id}`,
          reason: "ADMIN_CONFLICT_MISMATCH",
          expected: {
            id: expectedAdmin.id,
            username: expectedAdmin.username,
            role: "superadmin",
            is_active: 1,
          },
          actual: {
            id: live.id,
            username: live.username,
            role: live.role,
            is_active: live.is_active,
          },
          manualAction:
            "Tinjau konflik akun administrator pada D1; putuskan penyelarasan ID/email/username secara manual tanpa menimpa akun aktif.",
        });
      }

      return { id: live.id, ok: match, role: live.role, is_active: live.is_active };
    });

  // 2. Verifikasi release v1.2.5 lengkap & bebas Portable ZIP (BERLAKU WALAU ADA KONFLIK)
  const releaseRow = afterRows.siteSettings.find((s) => s.key === "release");
  let releaseJson = {};
  try {
    releaseJson = JSON.parse(releaseRow?.value || "{}");
  } catch {
    releaseJson = {};
  }
  const hasAnyPortableZip = afterRows.siteSettings.some((s) => /portable/i.test(String(s.value || "")));

  const releaseValid =
    Boolean(releaseRow) &&
    releaseJson.latestVersion === EXPECTED_CANONICAL_RELEASE.latestVersion &&
    releaseJson.releaseDate === EXPECTED_CANONICAL_RELEASE.releaseDate &&
    releaseJson.framework === EXPECTED_CANONICAL_RELEASE.framework &&
    releaseJson.architecture === EXPECTED_CANONICAL_RELEASE.architecture &&
    releaseJson.githubReleaseUrl === EXPECTED_CANONICAL_RELEASE.githubReleaseUrl &&
    releaseJson.repositoryUrl === EXPECTED_CANONICAL_RELEASE.repositoryUrl &&
    releaseJson.installer?.filename === EXPECTED_CANONICAL_RELEASE.installer.filename &&
    releaseJson.installer?.size === EXPECTED_CANONICAL_RELEASE.installer.size &&
    releaseJson.installer?.sha256 === EXPECTED_CANONICAL_RELEASE.installer.sha256 &&
    releaseJson.installer?.downloadUrl === EXPECTED_CANONICAL_RELEASE.installer.downloadUrl &&
    !("portable" in releaseJson) &&
    !hasAnyPortableZip;

  if (!releaseValid) {
    canonicalBlockers.push({
      target: "site_settings:release",
      reason: "NON_CANONICAL_RELEASE_CONFLICT",
      expected: EXPECTED_CANONICAL_RELEASE,
      actual: releaseJson,
      manualAction:
        "Baris site_settings.release pada D1 tidak sesuai v1.2.5 atau masih memuat Portable ZIP; perbarui manual via panel CMS atau SQL UPDATE terotorisasi setelah backup.",
    });
  }

  // 3. Verifikasi domain canonical kronabel.my.id (BERLAKU WALAU ADA KONFLIK)
  const generalRow = afterRows.siteSettings.find((s) => s.key === "general");
  let generalJson = {};
  try {
    generalJson = JSON.parse(generalRow?.value || "{}");
  } catch {
    generalJson = {};
  }
  const domainValid =
    Boolean(generalRow) &&
    generalJson.siteUrl === "https://kronabel.my.id" &&
    generalJson.brandName === "KRONABEL";

  if (!domainValid) {
    canonicalBlockers.push({
      target: "site_settings:general",
      reason: "NON_CANONICAL_DOMAIN_CONFLICT",
      expectedSiteUrl: "https://kronabel.my.id",
      actualSiteUrl: generalJson.siteUrl ?? null,
      manualAction:
        "Baris site_settings.general.siteUrl tidak menunjuk https://kronabel.my.id; perbarui manual sebelum cutover domain.",
    });
  }

  // 4. Verifikasi seluruh kolom site_content sesuai paket rekonsiliasi (BERLAKU WALAU ADA KONFLIK)
  const contentMismatches = [];
  const bundleAdminIdSet = new Set(validated.adminUsers.map((a) => a.id));
  for (const expectedSc of validated.siteContent) {
    const live = afterRows.siteContent.find((c) => c.key === expectedSc.key);
    if (!live) {
      contentMismatches.push({ key: expectedSc.key, reason: "MISSING", differingColumns: [] });
      continue;
    }

    const differingColumns = [];
    const expectedUpdatedBy =
      expectedSc.updated_by && bundleAdminIdSet.has(expectedSc.updated_by)
        ? expectedSc.updated_by
        : null;

    const scalarChecks = [
      ["key", expectedSc.key, live.key],
      ["page", expectedSc.page, live.page],
      ["section", expectedSc.section, live.section],
      ["title", expectedSc.title ?? null, live.title ?? null],
      ["status", expectedSc.status, live.status],
      ["updated_at", expectedSc.updated_at, live.updated_at],
      ["updated_by", expectedUpdatedBy, live.updated_by ?? null],
    ];
    for (const [colName, expectedVal, actualVal] of scalarChecks) {
      if ((expectedVal ?? null) !== (actualVal ?? null)) {
        differingColumns.push({
          column: colName,
          expected: expectedVal ?? null,
          actual: actualVal ?? null,
        });
      }
    }

    const expectedObj = JSON.parse(expectedSc.contentJson);
    let liveObj = null;
    try {
      liveObj = JSON.parse(live.content || "");
    } catch {
      liveObj = null;
    }
    if (!liveObj || typeof liveObj !== "object" || Array.isArray(liveObj) || !deepJsonEqual(expectedObj, liveObj)) {
      differingColumns.push({
        column: "content",
        expected: expectedObj,
        actual: liveObj ?? (live.content ?? null),
      });
    }

    if (differingColumns.length > 0) {
      contentMismatches.push({
        key: expectedSc.key,
        reason: "COLUMN_CONFLICT",
        differingColumns,
      });
    }
  }
  if (contentMismatches.length > 0) {
    const affectedSummary = contentMismatches
      .map((m) => `${m.key}[${(m.differingColumns || []).map((d) => d.column).join(",") || m.reason}]`)
      .join("; ");
    canonicalBlockers.push({
      target: "site_content",
      reason: "NON_CANONICAL_CONTENT_CONFLICT",
      mismatches: contentMismatches,
      manualAction: `Kolom site_content lama tidak sesuai paket rekonsiliasi (${affectedSummary}); tinjau isi dan selaraskan manual sebelum menyatakan Production siap.`,
    });
  }

  // 4b. Verifikasi seluruh baris & kolom site_settings, content_history, & feedback hasil impor
  const settingMismatches = [];
  for (const expectedSt of validated.siteSettings) {
    const liveSt = afterRows.siteSettings.find((s) => s.key === expectedSt.key);
    if (!liveSt) {
      settingMismatches.push({ key: expectedSt.key, reason: "MISSING", differingColumns: [] });
      continue;
    }
    const diffCols = [];
    const expectedUpdatedBy =
      expectedSt.updated_by && bundleAdminIdSet.has(expectedSt.updated_by)
        ? expectedSt.updated_by
        : null;
    if ((expectedSt.description ?? null) !== (liveSt.description ?? null)) diffCols.push({ column: "description" });
    if (Number(expectedSt.is_public) !== Number(liveSt.is_public)) diffCols.push({ column: "is_public" });
    if (expectedSt.updated_at !== liveSt.updated_at) diffCols.push({ column: "updated_at" });
    if ((expectedUpdatedBy ?? null) !== (liveSt.updated_by ?? null)) diffCols.push({ column: "updated_by" });
    try {
      const expJson = JSON.parse(expectedSt.valueJson);
      const actJson = JSON.parse(liveSt.value || "");
      if (!deepJsonEqual(expJson, actJson)) diffCols.push({ column: "value" });
    } catch {
      diffCols.push({ column: "value" });
    }
    if (diffCols.length > 0) {
      settingMismatches.push({ key: expectedSt.key, reason: "COLUMN_CONFLICT", differingColumns: diffCols });
    }
  }
  if (settingMismatches.length > 0) {
    canonicalBlockers.push({
      target: "site_settings",
      reason: "NON_CANONICAL_SETTING_CONFLICT",
      mismatches: settingMismatches,
      manualAction: `Konfigurasi site_settings tidak cocok pada [${settingMismatches
        .map((m) => `${m.key}[${(m.differingColumns || []).map((d) => d.column).join(",") || m.reason}]`)
        .join("; ")}].`,
    });
  }

  const historyMismatches = [];
  for (const expectedCh of validated.contentHistory) {
    const liveCh = afterRows.contentHistory.find((h) => h.id === expectedCh.id);
    if (!liveCh) {
      historyMismatches.push({ id: expectedCh.id, reason: "MISSING", differingColumns: [] });
      continue;
    }
    const diffCols = [];
    const expectedChangedBy =
      expectedCh.changed_by && bundleAdminIdSet.has(expectedCh.changed_by)
        ? expectedCh.changed_by
        : null;
    if (expectedCh.content_key !== liveCh.content_key) diffCols.push({ column: "content_key" });
    if (expectedCh.page !== liveCh.page) diffCols.push({ column: "page" });
    if (expectedCh.section !== liveCh.section) diffCols.push({ column: "section" });
    if (expectedCh.status !== liveCh.status) diffCols.push({ column: "status" });
    if (expectedCh.created_at !== liveCh.created_at) diffCols.push({ column: "created_at" });
    if ((expectedChangedBy ?? null) !== (liveCh.changed_by ?? null)) diffCols.push({ column: "changed_by" });
    try {
      const expJson = JSON.parse(expectedCh.contentJson);
      const actJson = JSON.parse(liveCh.content || "");
      if (!deepJsonEqual(expJson, actJson)) diffCols.push({ column: "content" });
    } catch {
      diffCols.push({ column: "content" });
    }
    if (diffCols.length > 0) {
      historyMismatches.push({ id: expectedCh.id, reason: "COLUMN_CONFLICT", differingColumns: diffCols });
    }
  }
  if (historyMismatches.length > 0) {
    canonicalBlockers.push({
      target: "content_history",
      reason: "HISTORY_ROW_MISMATCH",
      mismatches: historyMismatches,
      manualAction: `Baris content_history tidak cocok untuk ID [${historyMismatches.map((h) => h.id).join(", ")}].`,
    });
  }

  const feedbackMismatches = [];
  for (const expectedFb of validated.feedbackRows) {
    const liveFb = afterRows.feedback.find((f) => f.id === expectedFb.id);
    if (!liveFb) {
      feedbackMismatches.push({ id: expectedFb.id, reason: "MISSING", differingColumns: [] });
      continue;
    }
    const diffCols = [];
    for (const [col, expVal, actVal] of [
      ["name", expectedFb.name ?? null, liveFb.name ?? null],
      ["email", expectedFb.email ?? null, liveFb.email ?? null],
      ["category", expectedFb.category, liveFb.category],
      ["message", expectedFb.message, liveFb.message],
      ["status", expectedFb.status, liveFb.status],
      ["ip_hash", expectedFb.ip_hash ?? null, liveFb.ip_hash ?? null],
      ["user_agent", expectedFb.user_agent ?? null, liveFb.user_agent ?? null],
      ["created_at", expectedFb.created_at, liveFb.created_at],
      ["updated_at", expectedFb.updated_at, liveFb.updated_at],
    ]) {
      if (expVal !== actVal) diffCols.push({ column: col });
    }
    if (diffCols.length > 0) {
      feedbackMismatches.push({ id: expectedFb.id, reason: "COLUMN_CONFLICT", differingColumns: diffCols });
    }
  }
  if (feedbackMismatches.length > 0) {
    canonicalBlockers.push({
      target: "feedback",
      reason: "FEEDBACK_ROW_MISMATCH",
      mismatches: feedbackMismatches,
      manualAction: `Baris feedback tidak cocok untuk ID [${feedbackMismatches.map((f) => f.id).join(", ")}].`,
    });
  }

  // 5. R-04A: Pastikan SELURUH kolom data lama yang ada sebelum impor TIDAK berubah sama sekali
  const conflictMutations = [];
  const checkPreservedAllColumns = (tableName, pkCol, beforeList, afterList) => {
    for (const prev of beforeList) {
      const nowRow = afterList.find((r) => r[pkCol] === prev[pkCol]);
      if (!nowRow) {
        conflictMutations.push({ table: tableName, pk: prev[pkCol], reason: "ROW_DELETED" });
        continue;
      }
      const changedColumns = [];
      for (const col of Object.keys(prev)) {
        if ((prev[col] ?? null) !== (nowRow[col] ?? null)) {
          changedColumns.push({
            column: col,
            before: prev[col] ?? null,
            after: nowRow[col] ?? null,
          });
        }
      }
      if (changedColumns.length > 0) {
        conflictMutations.push({ table: tableName, pk: prev[pkCol], changedColumns });
      }
    }
  };
  checkPreservedAllColumns("admin_users", "id", beforeRows.adminUsers, afterRows.adminUsers);
  checkPreservedAllColumns("site_settings", "key", beforeRows.siteSettings, afterRows.siteSettings);
  checkPreservedAllColumns("site_content", "key", beforeRows.siteContent, afterRows.siteContent);
  checkPreservedAllColumns("content_history", "id", beforeRows.contentHistory, afterRows.contentHistory);
  checkPreservedAllColumns("feedback", "id", beforeRows.feedback, afterRows.feedback);

  const passed =
    fkCheckOk &&
    fkErrors === 0 &&
    (isRemoteD1Driver ? true : integrityCheckExecuted && integrityOk === true) &&
    canonicalBlockers.length === 0 &&
    conflictMutations.length === 0;

  return {
    counts,
    fkCheckOk,
    fkErrors,
    isRemoteD1Driver,
    integrityCheckMode,
    integrityCheckExecuted,
    integrityOk,
    remoteIntegrityNote,
    superadminChecks,
    releaseValid,
    latestVersion: releaseJson.latestVersion ?? null,
    installerFilename: releaseJson.installer?.filename ?? null,
    hasPortableZip: hasAnyPortableZip,
    domainValid,
    siteUrl: generalJson.siteUrl ?? null,
    contentMismatches,
    settingMismatches,
    historyMismatches,
    feedbackMismatches,
    conflictMutations,
    canonicalBlockers,
    passed,
  };
}

const VALID_WRITE_FREEZE_MECHANISMS = new Set([
  "cloudflare-access-maintenance",
  "worker-maintenance-mode",
  "sqlite-exclusive-lock",
]);

function redactSensitiveText(text) {
  return String(text || "")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]")
    .replace(/(\$pbkdf2\$[^\s"',;]+|\$2[aby]\$[^\s"',;]+|!CF_ACCESS_MANAGED!)/g, "[REDACTED_HASH]")
    .replace(/\bVALUES\s*\([^)]*\)/gi, "VALUES ([REDACTED_SQL_VALUES])")
    .replace(/\b[0-9a-f]{40,}\b/gi, "[REDACTED_HEX]");
}

function getWriteFreezeConsumptionKey(wf) {
  return `${wf.targetDb}::${wf.ticketId.trim()}::${wf.proofId.trim()}`;
}

export async function validateWriteFreezeCondition(opts, driver, restrictedArtifactDir = "") {
  const wf = opts?.writeFreeze;
  if (!isPlainRecord(wf)) {
    throw new Error(
      "WRITE_FREEZE_REQUIRED: Eksekusi migrasi ditolak karena bukti kondisi maintenance/write-freeze yang dapat diverifikasi tidak tersedia."
    );
  }
  if (wf.enabled !== true) {
    throw new Error("WRITE_FREEZE_NOT_ENABLED: Status write-freeze harus aktif (enabled: true).");
  }
  if (typeof wf.ticketId !== "string" || wf.ticketId.trim().length < 3) {
    throw new Error("WRITE_FREEZE_INVALID_PROOF: ticketId maintenance/write-freeze wajib diisi.");
  }
  if (typeof wf.proofId !== "string" || wf.proofId.trim().length < 6) {
    throw new Error(
      "WRITE_FREEZE_PROOF_ID_REQUIRED: proofId tunggal (>= 6 karakter) wajib disertakan untuk mencegah penggunaan ulang bukti."
    );
  }
  if (typeof wf.targetDb !== "string" || wf.targetDb !== opts.db) {
    throw new Error(
      `WRITE_FREEZE_TARGET_MISMATCH: targetDb pada write-freeze ('${String(wf.targetDb)}') != '--db ${opts.db}'.`
    );
  }
  if (typeof wf.mechanism !== "string" || !VALID_WRITE_FREEZE_MECHANISMS.has(wf.mechanism)) {
    throw new Error(
      `WRITE_FREEZE_INVALID_MECHANISM: Mekanisme write-freeze '${String(wf.mechanism)}' tidak dikenali.`
    );
  }
  if (opts.target === "production" && wf.mechanism === "sqlite-exclusive-lock") {
    throw new Error(
      "WRITE_FREEZE_UNSAFE_MECHANISM: Remote D1 Production tidak dapat mengandalkan 'sqlite-exclusive-lock'; wajib maintenance mode remote yang terverifikasi."
    );
  }

  const verifiedAtMs = typeof wf.verifiedAt === "string" ? Date.parse(wf.verifiedAt) : Number.NaN;
  const expiresAtMs = typeof wf.expiresAt === "string" ? Date.parse(wf.expiresAt) : Number.NaN;
  const nowMs = Date.now();
  if (!Number.isFinite(verifiedAtMs) || !Number.isFinite(expiresAtMs)) {
    throw new Error("WRITE_FREEZE_INVALID_TIMESTAMPS: verifiedAt dan expiresAt wajib ISO-8601 valid.");
  }
  if (verifiedAtMs > nowMs + 60_000) {
    throw new Error("WRITE_FREEZE_INVALID_TIMESTAMPS: verifiedAt berada di masa depan.");
  }
  if (expiresAtMs <= nowMs) {
    throw new Error("WRITE_FREEZE_EXPIRED: Jendela waktu maintenance/write-freeze sudah kedaluwarsa.");
  }
  if (expiresAtMs - verifiedAtMs <= 0 || expiresAtMs - verifiedAtMs > 24 * 60 * 60 * 1000) {
    throw new Error("WRITE_FREEZE_INVALID_WINDOW: Jendela write-freeze harus > 0 dan <= 24 jam.");
  }

  // F-01: Wajibkan bukti write-freeze terpisah per domain (legacy, public feedback, CMS, admin/users, target D1)
  const dp = wf.domainProofs;
  if (!isPlainRecord(dp)) {
    throw new Error(
      "WRITE_FREEZE_DOMAIN_PROOF_MISSING: domainProofs terpisah per domain (legacySource, publicFeedback, cmsContentSettings, adminUserManagement, targetD1) wajib tersedia."
    );
  }

  const ls = dp.legacySource;
  if (
    !isPlainRecord(ls) ||
    ls.pausedOrReadOnly !== true ||
    typeof ls.proofMethod !== "string" ||
    ls.proofMethod.trim().length < 3
  ) {
    throw new Error(
      "WRITE_FREEZE_DOMAIN_PROOF_MISSING: Bukti domain 'legacySource' (pausedOrReadOnly + proofMethod) tidak lengkap."
    );
  }
  const lsVerifiedMs = typeof ls.verifiedAt === "string" ? Date.parse(ls.verifiedAt) : Number.NaN;
  const lsLastWriteMs =
    typeof ls.lastWriteTimestampUtc === "string" ? Date.parse(ls.lastWriteTimestampUtc) : Number.NaN;
  if (!Number.isFinite(lsVerifiedMs) || !Number.isFinite(lsLastWriteMs)) {
    throw new Error(
      "WRITE_FREEZE_DOMAIN_PROOF_MISSING: domainProofs.legacySource wajib menyertakan verifiedAt dan lastWriteTimestampUtc ISO valid."
    );
  }
  if (lsLastWriteMs > lsVerifiedMs || lsVerifiedMs > nowMs + 60_000) {
    throw new Error(
      "WRITE_FREEZE_DOMAIN_PROOF_INCONSISTENT: Terdeteksi penulisan sumber lama sesudah waktu verifikasi freeze legacySource."
    );
  }

  const twa = dp.targetWorkerAvailability;
  if (
    !isPlainRecord(twa) ||
    !["UNROUTED_NO_PUBLIC_ACCESS", "ROUTED_MAINTENANCE_503"].includes(twa.state)
  ) {
    throw new Error(
      "WRITE_FREEZE_DOMAIN_PROOF_MISSING: domainProofs.targetWorkerAvailability wajib menyatakan state 'UNROUTED_NO_PUBLIC_ACCESS' atau 'ROUTED_MAINTENANCE_503'."
    );
  }

  const pf = dp.publicFeedback;
  if (!isPlainRecord(pf)) {
    throw new Error(
      "WRITE_FREEZE_DOMAIN_PROOF_MISSING: Bukti domain 'publicFeedback' wajib disediakan."
    );
  }
  const hasWorkersDevUrl =
    (typeof twa.publicUrl === "string" && /\.workers\.dev/i.test(twa.publicUrl)) ||
    (typeof pf.probeUrl === "string" && /\.workers\.dev/i.test(pf.probeUrl));
  if (hasWorkersDevUrl) {
    throw new Error(
      "WRITE_FREEZE_FORBIDDEN_WORKERS_DEV_URL: Bukti write-freeze Production dilarang menggunakan URL *.workers.dev."
    );
  }

  if (twa.state === "UNROUTED_NO_PUBLIC_ACCESS") {
    if (
      twa.workersDevDisabledInConfig !== true ||
      twa.zeroPublicRoutesVerified !== true ||
      twa.liveHttpProbePossible !== false
    ) {
      throw new Error(
        "WRITE_FREEZE_DOMAIN_PROOF_INCONSISTENT: State UNROUTED_NO_PUBLIC_ACCESS wajib membuktikan workersDevDisabledInConfig=true, zeroPublicRoutesVerified=true, dan liveHttpProbePossible=false."
      );
    }
    if (
      pf.targetWorkerHttp503Claimed === true ||
      pf.probeTarget === "target-worker" ||
      pf.targetScope === "target-worker" ||
      pf.targetScope === "routed-production"
    ) {
      throw new Error(
        "WRITE_FREEZE_IMPOSSIBLE_LIVE_PROBE_CLAIM: Worker tujuan belum di-route (workers_dev=false, 0 route); klaim probe HTTP 503 pada Worker tujuan tidak mungkin diperoleh dan ditolak."
      );
    }
    if (pf.targetScope !== "legacy-source") {
      throw new Error(
        "WRITE_FREEZE_DOMAIN_PROOF_INCONSISTENT: Saat targetWorkerAvailability=UNROUTED_NO_PUBLIC_ACCESS, publicFeedback.targetScope wajib 'legacy-source'."
      );
    }
  } else {
    // ROUTED_MAINTENANCE_503
    if (
      twa.liveHttpProbePossible !== true ||
      typeof twa.publicUrl !== "string" ||
      !twa.publicUrl.startsWith("https://kronabel.my.id")
    ) {
      throw new Error(
        "WRITE_FREEZE_DOMAIN_PROOF_INCONSISTENT: State ROUTED_MAINTENANCE_503 wajib menyertakan liveHttpProbePossible=true dan publicUrl HTTPS kanonis kronabel.my.id."
      );
    }
    if (pf.targetScope !== "target-worker" && pf.targetScope !== "routed-production") {
      throw new Error(
        "WRITE_FREEZE_DOMAIN_PROOF_INCONSISTENT: Saat ROUTED_MAINTENANCE_503 aktif, publicFeedback.targetScope wajib 'target-worker' atau 'routed-production'."
      );
    }
  }

  if (opts?.target === "production" && (!opts.wranglerConfig || !fs.existsSync(opts.wranglerConfig))) {
    throw new Error(
      "WRITE_FREEZE_CONFIG_UNAVAILABLE: File wrangler.jsonc wajib tersedia untuk memverifikasi status routing Worker Production."
    );
  }
  if (opts?.wranglerConfig && fs.existsSync(opts.wranglerConfig)) {
    const wranglerCfg = parseJsonc(fs.readFileSync(opts.wranglerConfig, "utf8"));
    const prodEnv = wranglerCfg?.env?.production;
    if (!isPlainRecord(prodEnv)) {
      throw new Error(
        "WRITE_FREEZE_TARGET_ROUTING_CONFLICT: Blok env.production tidak ditemukan pada wrangler.jsonc."
      );
    }
    const hasActiveRoutes =
      (Array.isArray(prodEnv.routes) && prodEnv.routes.length > 0) || Boolean(prodEnv.route);
    const workersDevEnabled = prodEnv.workers_dev !== false;
    if (twa.state === "UNROUTED_NO_PUBLIC_ACCESS" && (hasActiveRoutes || workersDevEnabled)) {
      throw new Error(
        "WRITE_FREEZE_TARGET_ROUTING_CONFLICT: Klaim UNROUTED_NO_PUBLIC_ACCESS bertentangan dengan env.production pada wrangler.jsonc (workers_dev=false dan 0 routes wajib terpenuhi)."
      );
    }
    if (twa.state === "ROUTED_MAINTENANCE_503" && !hasActiveRoutes) {
      throw new Error(
        "WRITE_FREEZE_TARGET_ROUTING_CONFLICT: Klaim ROUTED_MAINTENANCE_503 bertentangan dengan env.production pada wrangler.jsonc karena routes masih kosong."
      );
    }
  }

  if (
    pf.returningMaintenance503 !== true ||
    pf.httpStatusObserved !== 503 ||
    typeof pf.probeCheckedAt !== "string" ||
    !Number.isFinite(Date.parse(pf.probeCheckedAt))
  ) {
    throw new Error(
      "WRITE_FREEZE_DOMAIN_PROOF_INCONSISTENT: Bukti domain 'publicFeedback' wajib menunjukkan httpStatusObserved=503 & returningMaintenance503=true."
    );
  }
  if (Date.parse(pf.probeCheckedAt) > nowMs + 60_000) {
    throw new Error(
      "WRITE_FREEZE_DOMAIN_PROOF_INCONSISTENT: Timestamp probeCheckedAt pada publicFeedback berada di masa depan."
    );
  }

  const cmsDp = dp.cmsContentSettings;
  if (!isPlainRecord(cmsDp) || cmsDp.frozen !== true || cmsDp.activeEditorsBlocked !== true) {
    throw new Error(
      "WRITE_FREEZE_DOMAIN_PROOF_MISSING: Bukti domain 'cmsContentSettings' (frozen & activeEditorsBlocked) wajib true."
    );
  }

  const adminDp = dp.adminUserManagement;
  if (!isPlainRecord(adminDp) || adminDp.frozen !== true || adminDp.setupEndpointRestricted !== true) {
    throw new Error(
      "WRITE_FREEZE_DOMAIN_PROOF_MISSING: Bukti domain 'adminUserManagement' (frozen & setupEndpointRestricted) wajib true."
    );
  }

  const targetD1Dp = dp.targetD1;
  if (!isPlainRecord(targetD1Dp) || targetD1Dp.activeSessionsZeroRequired !== true) {
    throw new Error(
      "WRITE_FREEZE_DOMAIN_PROOF_MISSING: Bukti domain 'targetD1' (activeSessionsZeroRequired) wajib disetel; admin_sessions=0 hanya memeriksa tabel target."
    );
  }

  if (restrictedArtifactDir) {
    validateArtifactLocationSafe(restrictedArtifactDir, "direktori artefak pemulihan");
    const registryPath = path.join(restrictedArtifactDir, ".write_freeze_consumed.json");
    if (fs.existsSync(registryPath)) {
      const usedSet = JSON.parse(fs.readFileSync(registryPath, "utf8"));
      const consumptionKey = getWriteFreezeConsumptionKey(wf);
      if (Array.isArray(usedSet) && usedSet.includes(consumptionKey)) {
        throw new Error(
          `WRITE_FREEZE_PROOF_REUSED: Bukti write-freeze '${wf.ticketId}/${wf.proofId}' sudah pernah digunakan dan dilarang dipakai ulang.`
        );
      }
    }
  }

  if (driver && typeof driver.verifyWriteFreeze === "function") {
    const driverCheck = await driver.verifyWriteFreeze(wf, opts);
    if (!driverCheck || driverCheck.verified !== true) {
      throw new Error(
        `WRITE_FREEZE_UNVERIFIED_ON_TARGET: Verifikasi target menolak write-freeze (${redactSensitiveText(
          driverCheck?.reason || "tidak terverifikasi"
        )}).`
      );
    }
  } else if (opts.target === "production") {
    throw new Error(
      "WRITE_FREEZE_MECHANISM_UNAVAILABLE: Driver remote Production wajib menyediakan verifikasi write-freeze aktif."
    );
  }

  return {
    verified: true,
    ticketId: wf.ticketId.trim(),
    proofId: wf.proofId.trim(),
    mechanism: wf.mechanism,
    targetDb: wf.targetDb,
    verifiedAt: wf.verifiedAt,
    expiresAt: wf.expiresAt,
    expiresAtMs,
    targetWorkerAvailabilityState: twa.state,
    liveTargetWorkerHttpProbeRequired: twa.state === "ROUTED_MAINTENANCE_503",
    sourceFreezeDistinctFromTargetD1: true,
    verifiedDomains: [
      "legacySource",
      "publicFeedback",
      "targetWorkerAvailability",
      "cmsContentSettings",
      "adminUserManagement",
      "targetD1",
      "executorDriftCheck",
    ],
  };
}

function recordWriteFreezeConsumed(restrictedArtifactDir, writeFreezeStatus) {
  if (!restrictedArtifactDir || !writeFreezeStatus?.proofId) return;
  fs.mkdirSync(restrictedArtifactDir, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(restrictedArtifactDir, 0o700);
  } catch {
    // Ignore on Windows
  }
  const registryPath = path.join(restrictedArtifactDir, ".write_freeze_consumed.json");
  let existing = [];
  if (fs.existsSync(registryPath)) {
    const parsed = JSON.parse(fs.readFileSync(registryPath, "utf8"));
    if (Array.isArray(parsed)) existing = parsed;
  }
  const key = `${writeFreezeStatus.targetDb}::${writeFreezeStatus.ticketId}::${writeFreezeStatus.proofId}`;
  if (existing.includes(key)) {
    throw new Error(
      `WRITE_FREEZE_PROOF_REUSED: Bukti write-freeze '${writeFreezeStatus.ticketId}/${writeFreezeStatus.proofId}' sudah terpakai.`
    );
  }
  existing.push(key);
  fs.writeFileSync(registryPath, `${JSON.stringify(existing, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  try {
    fs.chmodSync(registryPath, 0o600);
  } catch {
    // Ignore on Windows
  }
}

function verifySnapshotVsPreExecutionConsistency(preSnapshot, beforeCounts, beforeRows) {
  const normBefore = normalizeBaselineRowsObject(beforeRows, false);
  if (!normBefore) {
    throw new Error(
      "BASELINE_INCONSISTENT_STATE: Pembacaan beforeRows gagal memenuhi definisi lengkap 5 tabel."
    );
  }
  for (const spec of BASELINE_TABLE_SPECS) {
    if (Number(beforeCounts[spec.table]) !== normBefore[spec.listKey].length) {
      throw new Error(
        `BASELINE_SNAPSHOT_INCONSISTENT: Jumlah beforeCounts['${spec.table}'] (${beforeCounts[spec.table]}) != beforeRows (${normBefore[spec.listKey].length}).`
      );
    }
  }
  resolveValidatedLegacyBaseline({
    beforeCounts,
    beforeRows: normBefore,
    preSnapshot: preSnapshot.path.toLowerCase().endsWith(".json") ? preSnapshot : undefined,
  });
  return normBefore;
}

function verifyPostExecutionConcurrentChanges(beforeCounts, completedSteps, verification) {
  const unexpectedConcurrentChanges = [];
  const insertedPerTable = {
    admin_users: 0,
    admin_sessions: 0,
    site_settings: 0,
    site_content: 0,
    content_history: 0,
    feedback: 0,
  };
  for (const st of completedSteps) {
    if (Object.prototype.hasOwnProperty.call(insertedPerTable, st.table)) {
      insertedPerTable[st.table] += Number(st.changes ?? 0);
    }
  }
  for (const tbl of Object.keys(insertedPerTable)) {
    const expectedCount = Number(beforeCounts[tbl] ?? 0) + insertedPerTable[tbl];
    const actualCount = Number(verification.counts?.[tbl] ?? 0);
    if (actualCount !== expectedCount) {
      unexpectedConcurrentChanges.push({
        table: tbl,
        expectedCount,
        actualCount,
        reason: "POST_EXECUTION_UNEXPECTED_ROW_COUNT",
      });
    }
  }
  return unexpectedConcurrentChanges;
}

export function sanitizeVerificationForAuditReport(verification) {
  return {
    counts: verification.counts,
    fkCheckOk: verification.fkCheckOk !== false,
    fkErrors: verification.fkErrors,
    isRemoteD1Driver: Boolean(verification.isRemoteD1Driver),
    integrityCheckMode: verification.integrityCheckMode || "sqlite-pragma-integrity-check",
    integrityCheckExecuted: Boolean(verification.integrityCheckExecuted),
    integrityOk: verification.integrityOk ?? null,
    remoteIntegrityNote: verification.remoteIntegrityNote ?? null,
    superadminChecks: (verification.superadminChecks || []).map((s) => ({
      id: s.id,
      ok: Boolean(s.ok),
      reason: s.reason || null,
      role: s.role || null,
      is_active: s.is_active ?? null,
    })),
    releaseValid: Boolean(verification.releaseValid),
    latestVersion: verification.latestVersion ?? null,
    installerFilename: verification.installerFilename ?? null,
    hasPortableZip: Boolean(verification.hasPortableZip),
    domainValid: Boolean(verification.domainValid),
    siteUrl: verification.siteUrl ?? null,
    contentMismatches: (verification.contentMismatches || []).map((m) => ({
      key: m.key,
      reason: m.reason,
      differingColumns: (m.differingColumns || []).map((d) => ({ column: d.column })),
    })),
    conflictMutations: (verification.conflictMutations || []).map((c) => ({
      table: c.table,
      pk: c.pk,
      reason: c.reason || "ROW_MUTATED",
      changedColumns: (c.changedColumns || []).map((ch) => ({ column: ch.column })),
    })),
    unexpectedConcurrentChanges: verification.unexpectedConcurrentChanges || [],
    canonicalBlockers: (verification.canonicalBlockers || []).map((b) => ({
      target: b.target,
      reason: b.reason,
      manualAction: redactSensitiveText(b.manualAction),
    })),
    passed: Boolean(verification.passed),
  };
}

export async function runProductionMigrationExecutor(opts, { driverOverride = null } = {}) {
  validateTargetIsolation(opts);
  const pkg = verifyPackageAndChecksums(opts);
  const steps = buildOrderedExecutionSteps(pkg.validated);

  if (opts.mode === "preflight") {
    const report = {
      status: "PREFLIGHT_PASS",
      mode: opts.mode,
      target: opts.target,
      env: opts.env || null,
      db: opts.db,
      atomicTransactionGuaranteed: false,
      bundle: {
        path: pkg.inputPath,
        sizeBytes: pkg.inputSizeBytes,
        sha256: pkg.actualSha256,
        manifestPath: pkg.manifestPath,
      },
      plannedStepCount: steps.length,
      warnings: pkg.validated.warnings,
    };
    if (opts.reportOut) {
      writeRestrictedJsonFile(opts.reportOut, report, "REPORT_ALREADY_EXISTS", "laporan preflight");
    }
    return report;
  }

  if (opts.mode === "dry-run") {
    const sim = await runInMemorySimulation(pkg.validated);
    const report = {
      status: "DRY_RUN_PASS",
      mode: opts.mode,
      target: opts.target,
      env: opts.env || null,
      db: opts.db,
      atomicTransactionGuaranteed: false,
      bundle: {
        path: pkg.inputPath,
        sizeBytes: pkg.inputSizeBytes,
        sha256: pkg.actualSha256,
        manifestPath: pkg.manifestPath,
      },
      plannedStepCount: steps.length,
      simulation: sim,
      warnings: pkg.validated.warnings,
    };
    if (opts.reportOut) {
      writeRestrictedJsonFile(opts.reportOut, report, "REPORT_ALREADY_EXISTS", "laporan dry-run");
    }
    return report;
  }

  // Mode EXECUTE
  const simCheck = await runInMemorySimulation(pkg.validated);
  if (simCheck.fkErrors !== 0 || simCheck.integrityCheck !== "ok") {
    throw new Error("IN_MEMORY_SIMULATION_FAILED: Eksekusi dibatalkan sebelum menyentuh target.");
  }

  const driver =
    driverOverride ||
    (opts.target === "production"
      ? createWranglerRemoteDriver(opts.db)
      : createLocalSqliteDriver(opts.sqliteFile));

  const outBaseDir = path.dirname(opts.input);
  const restrictedArtifactDir =
    opts.artifactDir || path.join(outBaseDir, ".kronabel_restricted_recovery");
  validateArtifactLocationSafe(restrictedArtifactDir, "direktori artefak pemulihan");

  // C.1-C.3: Wajibkan kondisi maintenance / write-freeze yang terverifikasi & anti-replay SEBELUM snapshot & INSERT
  const writeFreezeStatus = await validateWriteFreezeCondition(opts, driver, restrictedArtifactDir);

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const uniqueId = crypto.randomUUID().slice(0, 8);
  const ext = driver.snapshotExtension || (opts.target === "production" ? ".sql" : ".json");
  const snapshotPath =
    opts.snapshotOut ||
    path.join(restrictedArtifactDir, `pre_import_snapshot_${opts.db}_${stamp}_${uniqueId}${ext}`);
  const ledgerPath =
    opts.ledgerOut ||
    path.join(restrictedArtifactDir, `execution_ledger_${opts.db}_${stamp}_${uniqueId}.json`);
  const walPath = opts.walOut || `${ledgerPath}.wal.jsonl`;

  // A.5 & B.5 & C.6: Dilarang menempatkan di direktori deploy/web & dilarang menimpa artefak lama
  validateArtifactLocationSafe(snapshotPath, "snapshot");
  validateArtifactLocationSafe(ledgerPath, "ledger pemulihan");
  validateArtifactLocationSafe(walPath, "jurnal WAL");
  ensureSnapshotPathUnused(snapshotPath);
  ensureArtifactPathUnused(ledgerPath, "LEDGER_ALREADY_EXISTS", "ledger pemulihan");
  ensureArtifactPathUnused(walPath, "WAL_ALREADY_EXISTS", "jurnal WAL");
  if (opts.reportOut) {
    ensureArtifactPathUnused(opts.reportOut, "REPORT_ALREADY_EXISTS", "laporan audit");
  }

  let preSnapshot;
  let beforeCounts;
  let beforeRows;
  if (driver.supportsAtomicTransaction && typeof driver.runInTransaction === "function") {
    driver.runInTransaction(() => {
      const exportedMeta = driver.exportSnapshot(snapshotPath);
      preSnapshot = verifySnapshotFileIntegrity(snapshotPath, exportedMeta);
      beforeCounts = readTargetCountsViaDriver(driver);
      beforeRows = captureAllTableRows(driver);
    });
  } else {
    const exportedMeta = driver.exportSnapshot(snapshotPath);
    preSnapshot = verifySnapshotFileIntegrity(snapshotPath, exportedMeta);
    beforeCounts = readTargetCountsViaDriver(driver);
    beforeRows = captureAllTableRows(driver);
  }
  beforeRows = verifySnapshotVsPreExecutionConsistency(preSnapshot, beforeCounts, beforeRows);

  // C.4 & A.6: Re-verifikasi write-freeze & konsistensi live tepat sebelum INSERT pertama
  if (Date.now() >= writeFreezeStatus.expiresAtMs) {
    throw new Error("WRITE_FREEZE_EXPIRED: Jendela write-freeze kedaluwarsa sebelum INSERT pertama.");
  }
  if (driver && typeof driver.verifyWriteFreeze === "function") {
    const preInsertWfCheck = await driver.verifyWriteFreeze(opts.writeFreeze, opts);
    if (!preInsertWfCheck || preInsertWfCheck.verified !== true) {
      throw new Error(
        "WRITE_FREEZE_UNVERIFIED_ON_TARGET: Write-freeze tidak lagi terverifikasi sebelum INSERT pertama."
      );
    }
  }

  const preInsertCounts = readTargetCountsViaDriver(driver);
  const preInsertRows = normalizeBaselineRowsObject(captureAllTableRows(driver), false);
  if (!preInsertRows) {
    throw new Error("PRE_INSERT_CONCURRENT_MUTATION_DETECTED: Baseline tabel sebelum INSERT tidak valid.");
  }
  resolveValidatedLegacyBaseline({
    beforeCounts: preInsertCounts,
    beforeRows: preInsertRows,
    preSnapshot: preSnapshot.path.toLowerCase().endsWith(".json") ? preSnapshot : undefined,
  });
  for (const spec of BASELINE_TABLE_SPECS) {
    if (
      preInsertCounts[spec.table] !== beforeCounts[spec.table] ||
      JSON.stringify(preInsertRows[spec.listKey]) !== JSON.stringify(beforeRows[spec.listKey])
    ) {
      throw new Error(
        `PRE_INSERT_CONCURRENT_MUTATION_DETECTED: Perubahan data terdeteksi pada '${spec.table}' di antara snapshot dan INSERT pertama.`
      );
    }
  }

  // Catat bukti write-freeze terpakai & buka jurnal WAL append-only (0o600) sebelum INSERT #1
  recordWriteFreezeConsumed(restrictedArtifactDir, writeFreezeStatus);
  fs.mkdirSync(path.dirname(walPath), { recursive: true, mode: 0o700 });
  const walFd = fs.openSync(
    walPath,
    fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_APPEND,
    0o600
  );
  try {
    fs.chmodSync(walPath, 0o600);
  } catch {
    // Ignore on Windows
  }

  const partialManifest = emptyManifestAccumulator();
  const insertedStepRecords = [];
  const completedSteps = [];

  try {
    appendWalRecordSync(walFd, {
      phase: "PRE_INSERT",
      atomicTransactionGuaranteed: Boolean(driver.supportsAtomicTransaction),
      target: opts.target,
      db: opts.db,
      writeFreeze: writeFreezeStatus,
      preSnapshot,
      beforeCounts,
      beforeRows,
      totalPlannedSteps: steps.length,
    });

    for (let idx = 0; idx < steps.length; idx += 1) {
      const step = steps[idx];
      if (Date.now() >= writeFreezeStatus.expiresAtMs) {
        throw new Error(
          `WRITE_FREEZE_EXPIRED_MID_EXECUTION: Jendela write-freeze habis sebelum langkah ${idx + 1}/${steps.length}.`
        );
      }
      appendWalRecordSync(walFd, {
        phase: "STEP_INTENT",
        stepIndex: idx + 1,
        stepId: step.stepId,
        table: step.table,
        pkColumn: step.pkColumn,
        pkType: step.pkType,
        pkValue: step.pkValue,
        fingerprint: step.fingerprint,
      });

      const { changes } = driver.execSqlStatement(step.sql);
      recordStepResult(partialManifest, insertedStepRecords, step, changes);
      const committedSummary = {
        stepIndex: idx + 1,
        stepId: step.stepId,
        table: step.table,
        pkValue: step.pkValue,
        changes,
      };
      completedSteps.push(committedSummary);
      appendWalRecordSync(walFd, {
        phase: "STEP_COMMITTED",
        ...committedSummary,
        pkColumn: step.pkColumn,
        pkType: step.pkType,
        fingerprint: step.fingerprint,
      });
    }

    appendWalRecordSync(walFd, {
      phase: "ALL_INSERTS_COMPLETED_UNVERIFIED",
      completedStepCount: completedSteps.length,
    });
  } catch (err) {
    try {
      fs.closeSync(walFd);
    } catch {
      // Ignore close error
    }
    const recoverySql = buildConditionalRecoverySql(insertedStepRecords);
    const ledgerPayload = {
      status: "PARTIAL_FAILURE",
      atomicTransactionGuaranteed: Boolean(driver.supportsAtomicTransaction),
      error: redactSensitiveText(err instanceof Error ? err.message : String(err)),
      target: opts.target,
      db: opts.db,
      writeFreeze: writeFreezeStatus,
      preSnapshot,
      beforeCounts,
      beforeRows,
      completedStepCount: completedSteps.length,
      totalPlannedSteps: steps.length,
      completedSteps,
      insertedStepRecords,
      partialManifest,
      recoverySql,
      walPath,
    };
    writeRestrictedJsonFile(ledgerPath, ledgerPayload, "LEDGER_ALREADY_EXISTS", "ledger pemulihan");

    const failureError = new Error(
      `PARTIAL_EXECUTION_FAILED pada langkah ${completedSteps.length + 1}/${steps.length}: ${
        ledgerPayload.error
      }. Ledger pemulihan tertulis terpisah ke ${ledgerPath}`
    );
    failureError.status = "PARTIAL_FAILURE";
    failureError.ledger = ledgerPayload;
    failureError.ledgerPath = ledgerPath;
    failureError.walPath = walPath;
    throw failureError;
  }

  try {
    fs.closeSync(walFd);
  } catch {
    // Ignore close error
  }

  // A.1-A.4 & A.6: Lindungi seluruh tahapan pasca-INSERT & re-verifikasi write-freeze
  let verification;
  try {
    if (Date.now() >= writeFreezeStatus.expiresAtMs) {
      throw new Error("WRITE_FREEZE_EXPIRED_BEFORE_VERIFICATION: Jendela write-freeze habis sebelum verifikasi selesai.");
    }
    if (driver && typeof driver.verifyWriteFreeze === "function") {
      const postWfCheck = await driver.verifyWriteFreeze(opts.writeFreeze, opts);
      if (!postWfCheck || postWfCheck.verified !== true) {
        throw new Error("WRITE_FREEZE_BROKEN_BEFORE_VERIFICATION: Write-freeze terputus selama eksekusi.");
      }
    }
    verification = verifyPostImportIntegrityViaDriver(driver, pkg.validated, beforeRows);
    const unexpectedConcurrentChanges = verifyPostExecutionConcurrentChanges(
      beforeCounts,
      completedSteps,
      verification
    );
    verification.unexpectedConcurrentChanges = unexpectedConcurrentChanges;
    if (unexpectedConcurrentChanges.length > 0) {
      verification.passed = false;
    }
  } catch (verifyErr) {
    const recoverySql = buildConditionalRecoverySql(insertedStepRecords);
    const postVerifyLedger = {
      status: "POST_EXECUTION_VERIFICATION_FAILED",
      atomicTransactionGuaranteed: Boolean(driver.supportsAtomicTransaction),
      error: redactSensitiveText(verifyErr instanceof Error ? verifyErr.message : String(verifyErr)),
      target: opts.target,
      db: opts.db,
      writeFreeze: writeFreezeStatus,
      preSnapshot,
      beforeCounts,
      beforeRows,
      completedStepCount: completedSteps.length,
      totalPlannedSteps: steps.length,
      completedSteps,
      insertedStepRecords,
      partialManifest,
      recoverySql,
      walPath,
    };
    writeRestrictedJsonFile(ledgerPath, postVerifyLedger, "LEDGER_ALREADY_EXISTS", "ledger pemulihan");

    const failureError = new Error(
      `POST_EXECUTION_VERIFICATION_FAILED setelah ${completedSteps.length}/${steps.length} langkah dijalankan: ${
        postVerifyLedger.error
      }. Ledger pemulihan aman tersimpan di ${ledgerPath}`
    );
    failureError.status = "POST_EXECUTION_VERIFICATION_FAILED";
    failureError.ledger = postVerifyLedger;
    failureError.ledgerPath = ledgerPath;
    failureError.walPath = walPath;
    throw failureError;
  }

  const status = verification.passed
    ? "EXECUTE_PASS"
    : verification.conflictMutations.length > 0 ||
        verification.unexpectedConcurrentChanges.length > 0 ||
        verification.fkCheckOk === false ||
        verification.fkErrors > 0 ||
        (!verification.isRemoteD1Driver && verification.integrityOk !== true)
      ? "FAILED"
      : "BLOCKED";

  // Artefak pemulihan lengkap disimpan HANYA ke ledger terbatas (terpisah dari laporan audit)
  const recoveryLedger = {
    status,
    mode: opts.mode,
    target: opts.target,
    env: opts.env || null,
    db: opts.db,
    atomicTransactionGuaranteed: Boolean(driver.supportsAtomicTransaction),
    writeFreeze: writeFreezeStatus,
    bundle: {
      path: pkg.inputPath,
      sha256: pkg.actualSha256,
      manifestPath: pkg.manifestPath,
    },
    preSnapshot,
    beforeCounts,
    beforeRows,
    completedStepCount: completedSteps.length,
    completedSteps,
    insertedStepRecords,
    partialManifest,
    verification,
    manualActionRequired: verification.canonicalBlockers.map((b) => redactSensitiveText(b.manualAction)),
    recoveryRollbackSql: buildConditionalRecoverySql(insertedStepRecords),
    ledgerPath,
    walPath,
  };

  try {
    writeRestrictedJsonFile(ledgerPath, recoveryLedger, "LEDGER_ALREADY_EXISTS", "ledger pemulihan");
  } catch (ledgerErr) {
    const errOut = new Error(
      `POST_EXECUTION_LEDGER_WRITE_FAILED: Penyimpanan ledger pemulihan ke '${ledgerPath}' gagal (${redactSensitiveText(
        ledgerErr instanceof Error ? ledgerErr.message : String(ledgerErr)
      )}).`
    );
    errOut.status = "POST_EXECUTION_LEDGER_WRITE_FAILED";
    throw errOut;
  }

  // B.1-B.4: Laporan audit ringkas bersih tanpa data sensitif (beforeRows/hash/email/feedback/recoverySql)
  const sanitizedVerification = sanitizeVerificationForAuditReport(verification);
  const auditReport = {
    status,
    mode: opts.mode,
    target: opts.target,
    env: opts.env || null,
    db: opts.db,
    atomicTransactionGuaranteed: Boolean(driver.supportsAtomicTransaction),
    writeFreeze: writeFreezeStatus,
    bundle: {
      path: pkg.inputPath,
      sizeBytes: pkg.inputSizeBytes,
      sha256: pkg.actualSha256,
      manifestPath: pkg.manifestPath,
    },
    preSnapshot: {
      path: preSnapshot.path,
      sizeBytes: preSnapshot.sizeBytes,
      sha256: preSnapshot.sha256,
      verifiedTables: preSnapshot.verifiedTables,
      readable: preSnapshot.readable,
      restrictedArtifact: true,
    },
    beforeCounts,
    completedStepCount: completedSteps.length,
    completedSteps,
    partialManifest,
    verification: sanitizedVerification,
    manualActionRequired: sanitizedVerification.canonicalBlockers.map((b) => b.manualAction),
    ledgerPath,
  };

  if (opts.reportOut) {
    try {
      writeRestrictedJsonFile(opts.reportOut, auditReport, "REPORT_ALREADY_EXISTS", "laporan audit");
    } catch (reportErr) {
      const errOut = new Error(
        `POST_EXECUTION_REPORT_WRITE_FAILED: Penyimpanan laporan audit ke '${opts.reportOut}' gagal (${redactSensitiveText(
          reportErr instanceof Error ? reportErr.message : String(reportErr)
        )}). Ledger pemulihan tetap aman tersimpan di ${ledgerPath}`
      );
      errOut.status = "POST_EXECUTION_REPORT_WRITE_FAILED";
      errOut.ledgerPath = ledgerPath;
      throw errOut;
    }
  }

  return auditReport;
}

function printHelp() {
  console.log(`
KRONABEL Remote D1 Production Migration Executor (Phase 16E.4.9.2 / CHK-01D Final)

Pemakaian:
  node scripts/migrate-production-d1.mjs --input <bundle.json> --manifest <manifest.json>
    --target <production|local-sqlite> --db <kronabel-db> [--env production]
    --mode <preflight|dry-run|execute> [--confirm ${REQUIRED_EXECUTE_CONFIRMATION}]
    [--write-freeze-proof <proof.json>] [--artifact-dir <restricted-dir>] [--report-out <audit-report.json>]
`);
}

async function main() {
  const opts = parseExecutorArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }
  const result = await runProductionMigrationExecutor(opts);
  console.log(JSON.stringify(result, null, 2));
  if (
    result.status !== "PREFLIGHT_PASS" &&
    result.status !== "DRY_RUN_PASS" &&
    result.status !== "EXECUTE_PASS"
  ) {
    process.exitCode = 2;
  }
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMainModule) {
  main().catch((err) => {
    console.error(`[ERROR] ${redactSensitiveText(err instanceof Error ? err.message : String(err))}`);
    process.exitCode = 1;
  });
}
