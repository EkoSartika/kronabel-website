import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const PREVIEW_WORKER_NAME = "kronabel-website-preview";
export const PREVIEW_D1_DATABASE_NAME = "kronabel-db-preview";
export const PREVIEW_D1_DATABASE_ID = "f4a0c2b6-8a71-4a20-baee-83a25e752a90";
export const PREVIEW_ACCESS_POLICY_AUD =
  "f368c36e2e3f57f695fbde526b9047767060c67170a480faf4c56110addc26e2";
export const OLD_DISCARDED_ACCESS_AUD =
  "8bca39fe99a2fd9b9e62a1ef6be3bcabd2b35db72359e36f5933f545ec291157";

export const EXPECTED_PRODUCTION_WORKER_NAME = "kronabel-website";
export const EXPECTED_PRODUCTION_D1_NAME = "kronabel-db";
export const EXPECTED_PRODUCTION_DOMAIN = "kronabel.my.id";
export const REQUIRED_CONFIRM_INPUT = "DEPLOY_PRODUCTION";
export const REQUIRED_WORKFLOW_SECRETS = ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"];
export const REQUIRED_RUNTIME_SECRETS = ["RATE_LIMIT_SALT", "ADMIN_SETUP_SECRET"];

/**
 * Mengurai berkas JSONC secara aman (menghapus komentar `//`, blok komentar, dan trailing comma
 * di luar literal string) sebelum memanggil `JSON.parse()`.
 */
export function parseJsonc(rawText) {
  if (typeof rawText !== "string" || !rawText.trim()) {
    throw new Error("Konten JSONC kosong.");
  }

  let stripped = "";
  let inString = false;
  let escapeNext = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < rawText.length; i += 1) {
    const ch = rawText[i];
    const next = rawText[i + 1];

    if (inLineComment) {
      if (ch === "\n") {
        inLineComment = false;
        stripped += ch;
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }

    if (inString) {
      stripped += ch;
      if (escapeNext) {
        escapeNext = false;
      } else if (ch === "\\") {
        escapeNext = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      stripped += ch;
      continue;
    }

    if (ch === "/" && next === "/") {
      inLineComment = true;
      i += 1;
      continue;
    }

    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i += 1;
      continue;
    }

    stripped += ch;
  }

  // Hapus trailing commas sebelum `}` atau `]` di luar string
  const withoutTrailingCommas = stripped.replace(/,\s*([}\]])/g, "$1");
  return JSON.parse(withoutTrailingCommas);
}

function isPlaceholder(val) {
  if (typeof val !== "string") return true;
  const trimmed = val.trim();
  return !trimmed || /^<.*>$/.test(trimmed) || trimmed.toUpperCase().includes("REPLACE_WITH");
}

/**
 * Memvalidasi kesiapan deployment Worker Production secara fail-closed:
 * - Memastikan konfirmasi eksplisit `DEPLOY_PRODUCTION`.
 * - Memastikan `env.production` terpisah dari seluruh resource Preview (ID D1, Access AUD, Worker name).
 * - Memastikan `workers_dev: false`, routes `kronabel.my.id`, observability, DO RateLimiterDO, dan secrets lengkap.
 */
export function validateProductionDeploymentConfig({
  wranglerConfig,
  confirmInput,
  requireConfirm = true,
  workflowSecrets = null,
  runtimeSecrets = null,
  requireRoutes = true,
}) {
  const errors = [];
  const warnings = [];

  if (requireConfirm && confirmInput !== REQUIRED_CONFIRM_INPUT) {
    errors.push(
      `CONFIRM_REQUIRED: Input confirm_production wajib bernilai '${REQUIRED_CONFIRM_INPUT}'.`
    );
  }

  if (!wranglerConfig || typeof wranglerConfig !== "object") {
    errors.push("WRANGLER_INVALID: Konfigurasi Wrangler tidak valid.");
    return { ok: false, errors, warnings };
  }

  const prod = wranglerConfig?.env?.production;
  if (!prod || typeof prod !== "object") {
    errors.push("ENV_PRODUCTION_MISSING: Blok env.production tidak ditemukan di wrangler.jsonc.");
    return { ok: false, errors, warnings };
  }

  // 1. Nama Worker Production & pemisahan dari Preview
  if (prod.name !== EXPECTED_PRODUCTION_WORKER_NAME) {
    errors.push(
      `WORKER_NAME_INVALID: env.production.name wajib '${EXPECTED_PRODUCTION_WORKER_NAME}' (terbaca '${prod.name ?? ""}').`
    );
  }
  if (String(prod.name || "").includes("preview") || prod.name === PREVIEW_WORKER_NAME) {
    errors.push("PREVIEW_LEAK_WORKER: env.production tidak boleh memakai nama Worker Preview.");
  }

  // 2. workers_dev wajib dimatikan pada Production
  if (prod.workers_dev !== false) {
    errors.push(
      "WORKERS_DEV_ENABLED: env.production.workers_dev wajib bernilai false sebelum cutover Production."
    );
  }

  // 3. Routes domain kanonis (kronabel.my.id custom_domain: true)
  const routes = Array.isArray(prod.routes) ? prod.routes : [];
  if (requireRoutes) {
    const hasCanonicalDomainRoute = routes.some(
      (r) => r && r.pattern === EXPECTED_PRODUCTION_DOMAIN && r.custom_domain === true
    );
    if (!hasCanonicalDomainRoute) {
      errors.push(
        `ROUTES_MISSING: env.production.routes wajib menyertakan { "pattern": "${EXPECTED_PRODUCTION_DOMAIN}", "custom_domain": true }.`
      );
    }
  }
  for (const r of routes) {
    if (r && typeof r.pattern === "string" && r.pattern.includes("workers.dev")) {
      errors.push(`ROUTES_INVALID: Domain Preview '${r.pattern}' dilarang pada env.production.routes.`);
    }
  }

  // 4. Binding SELF_REFERENCE, DO RateLimiterDO, Assets, & Observability
  const services = Array.isArray(prod.services) ? prod.services : [];
  const hasValidSelfRef = services.some(
    (s) =>
      s &&
      s.binding === "WORKER_SELF_REFERENCE" &&
      s.service === EXPECTED_PRODUCTION_WORKER_NAME
  );
  if (!hasValidSelfRef) {
    errors.push(
      `SELF_REFERENCE_INVALID: WORKER_SELF_REFERENCE pada env.production wajib menunjuk '${EXPECTED_PRODUCTION_WORKER_NAME}'.`
    );
  }

  const doBindings = Array.isArray(prod.durable_objects?.bindings)
    ? prod.durable_objects.bindings
    : [];
  const hasRateLimiterDo = doBindings.some(
    (b) => b && b.name === "RATE_LIMITER" && b.class_name === "RateLimiterDO"
  );
  if (!hasRateLimiterDo) {
    errors.push("RATE_LIMITER_MISSING: Binding RATE_LIMITER (RateLimiterDO) wajib ada pada env.production.");
  }

  const migrations = Array.isArray(wranglerConfig.migrations) ? wranglerConfig.migrations : [];
  const hasSqliteDoMigration = migrations.some(
    (m) => Array.isArray(m?.new_sqlite_classes) && m.new_sqlite_classes.includes("RateLimiterDO")
  );
  if (!hasSqliteDoMigration) {
    errors.push("DO_MIGRATION_MISSING: Migrasi new_sqlite_classes RateLimiterDO wajib terdaftar.");
  }

  if (wranglerConfig?.assets?.binding !== "ASSETS") {
    errors.push("ASSETS_MISSING: Binding top-level ASSETS wajib dikonfigurasi.");
  }

  if (prod.observability?.logs?.enabled !== true) {
    errors.push("OBSERVABILITY_DISABLED: env.production.observability.logs.enabled wajib true.");
  }

  // 5. D1 Binding & Anti-Preview D1 Guard
  const d1List = Array.isArray(prod.d1_databases) ? prod.d1_databases : [];
  const dbBinding = d1List.find((d) => d && d.binding === "DB");
  if (!dbBinding) {
    errors.push("D1_BINDING_MISSING: env.production.d1_databases wajib memiliki binding 'DB'.");
  } else {
    const dbName = String(dbBinding.database_name || "").trim();
    const dbId = String(dbBinding.database_id || "").trim();
    if (dbName !== EXPECTED_PRODUCTION_D1_NAME || dbName === PREVIEW_D1_DATABASE_NAME) {
      errors.push(
        `D1_NAME_INVALID: database_name Production wajib '${EXPECTED_PRODUCTION_D1_NAME}' (terbaca '${dbName}').`
      );
    }
    if (isPlaceholder(dbId)) {
      errors.push("D1_ID_MISSING: env.production.d1_databases[].database_id belum diisi.");
    } else if (dbId.toLowerCase() === PREVIEW_D1_DATABASE_ID) {
      errors.push(
        `PREVIEW_D1_FORBIDDEN: env.production dilarang menggunakan D1 Preview ID '${PREVIEW_D1_DATABASE_ID}'.`
      );
    }
  }

  // 6. Access Vars, Environment Vars & Anti-Preview AUD Guard
  const prodVars = prod.vars && typeof prod.vars === "object" ? prod.vars : {};
  const serializedVars = JSON.stringify(prodVars).toLowerCase();
  if (serializedVars.includes(".invalid") || serializedVars.includes("preview-isolated")) {
    errors.push("PREVIEW_VAR_LEAK: env.production.vars mengandung nilai dummy/preview (.invalid).");
  }
  if (prodVars.NEXTJS_ENV !== "production") {
    errors.push("NEXTJS_ENV_INVALID: env.production.vars.NEXTJS_ENV wajib 'production'.");
  }
  if (prodVars.TRUSTED_PROXY_PLATFORM !== "cloudflare") {
    errors.push(
      "PROXY_PLATFORM_INVALID: env.production.vars.TRUSTED_PROXY_PLATFORM wajib 'cloudflare'."
    );
  }

  const teamDomain = String(prodVars.ACCESS_TEAM_DOMAIN || "").trim();
  if (isPlaceholder(teamDomain) || !teamDomain.startsWith("https://")) {
    errors.push("ACCESS_DOMAIN_MISSING: env.production.vars.ACCESS_TEAM_DOMAIN wajib URL https:// yang valid.");
  }

  const accessAud = String(prodVars.ACCESS_POLICY_AUD || "").trim();
  if (isPlaceholder(accessAud) || !/^[a-zA-Z0-9_-]{16,128}$/.test(accessAud)) {
    errors.push("ACCESS_AUD_MISSING: env.production.vars.ACCESS_POLICY_AUD belum valid (16..128 alfanumerik/hex).");
  } else if (accessAud === PREVIEW_ACCESS_POLICY_AUD || accessAud === OLD_DISCARDED_ACCESS_AUD) {
    errors.push(
      `PREVIEW_AUD_FORBIDDEN: env.production dilarang menggunakan Access Policy AUD Preview ('${accessAud}').`
    );
  }

  // 7. Secrets Verification (Workflow Secrets & Runtime Secrets)
  if (workflowSecrets && typeof workflowSecrets === "object") {
    for (const secretName of REQUIRED_WORKFLOW_SECRETS) {
      const val = workflowSecrets[secretName];
      if (typeof val !== "string" || !val.trim()) {
        errors.push(`WORKFLOW_SECRET_MISSING: Secret '${secretName}' wajib disetel.`);
      }
    }
  }

  if (runtimeSecrets !== null) {
    const presentSet = Array.isArray(runtimeSecrets)
      ? new Set(runtimeSecrets.map((s) => String(s || "").trim()))
      : new Set(
          Object.entries(runtimeSecrets)
            .filter(([, v]) => typeof v === "string" && v.trim().length > 0)
            .map(([k]) => k)
        );
    for (const secretName of REQUIRED_RUNTIME_SECRETS) {
      if (!presentSet.has(secretName)) {
        errors.push(`RUNTIME_SECRET_MISSING: Secret Worker Production '${secretName}' wajib terpasang.`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
  };
}

function parseCliArgs(argv) {
  let stage = "preflight";
  let wranglerPath = path.resolve(process.cwd(), "wrangler.jsonc");
  for (const arg of argv) {
    if (arg.startsWith("--stage=")) stage = arg.slice("--stage=".length);
    else if (arg.startsWith("--config=")) wranglerPath = path.resolve(process.cwd(), arg.slice("--config=".length));
  }
  return { stage, wranglerPath };
}

const isMainModule =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  const { stage, wranglerPath } = parseCliArgs(process.argv.slice(2));
  const raw = fs.readFileSync(wranglerPath, "utf8");
  const parsed = parseJsonc(raw);

  const checkWorkflowSecrets = stage === "deploy";
  const result = validateProductionDeploymentConfig({
    wranglerConfig: parsed,
    confirmInput: process.env.CONFIRM_PRODUCTION || "",
    requireConfirm: true,
    requireRoutes: true,
    workflowSecrets: checkWorkflowSecrets
      ? {
          CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN || "",
          CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID || "",
        }
      : null,
    runtimeSecrets: null,
  });

  if (!result.ok) {
    console.error(`[Production Guard FAIL] stage=${stage}`);
    for (const err of result.errors) {
      console.error(` - ${err}`);
    }
    process.exit(1);
  }

  console.log(`[Production Guard PASS] stage=${stage}: Konfigurasi env.production lengkap & terisolasi dari Preview.`);
}
