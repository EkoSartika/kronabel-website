#!/usr/bin/env node
/**
 * KRONABEL Stage 4 - Safe Production Security Configuration Helper
 *
 * Mempersiapkan pembaruan terkontrol `env.production` di `wrangler.jsonc` setelah
 * Cloudflare Access Production Application dibuat oleh pemilik akun:
 * - Memvalidasi `ACCESS_TEAM_DOMAIN` & `ACCESS_POLICY_AUD` secara ketat (tolak Preview/placeholder/lama).
 * - Memasang route kanonis `{ pattern: "kronabel.my.id", custom_domain: true }` tanpa menyentuh `env.preview`.
 * - Memvalidasi kelayakan entropi secret runtime (`RATE_LIMIT_SALT`, `ADMIN_SETUP_SECRET`) di memori
 *   tanpa pernah menulis atau mencetak nilai rahasia.
 */

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "..");

const {
  EXPECTED_PRODUCTION_DOMAIN,
  OLD_DISCARDED_ACCESS_AUD,
  PREVIEW_ACCESS_POLICY_AUD,
  parseJsonc,
  validateProductionDeploymentConfig,
} = await import(pathToFileURL(path.join(PROJECT_ROOT, "scripts/validate-production-config.mjs")).href);

export const DEFAULT_PRODUCTION_TEAM_DOMAIN = "https://damp-butterfly-b44a.cloudflareaccess.com";
const FORBIDDEN_PREVIEW_SECRET = "preview-isolated-rate-limit-salt-not-production";

function normalizeTeamDomain(raw) {
  const trimmed = typeof raw === "string" ? raw.trim().replace(/\/+$/, "") : "";
  if (!trimmed) {
    throw new Error("ACCESS_TEAM_DOMAIN_MISSING: Team domain Cloudflare Access wajib diisi.");
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("ACCESS_TEAM_DOMAIN_INVALID: Format URL ACCESS_TEAM_DOMAIN tidak valid.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("ACCESS_TEAM_DOMAIN_INSECURE: ACCESS_TEAM_DOMAIN wajib menggunakan HTTPS.");
  }
  if (parsed.hostname.endsWith(".invalid") || parsed.hostname.includes("preview-isolated")) {
    throw new Error("ACCESS_TEAM_DOMAIN_PREVIEW_FORBIDDEN: Domain placeholder/.invalid ditolak.");
  }
  return parsed.origin.toLowerCase();
}

export function validateProductionAccessInput({ teamDomain, policyAud }) {
  const cleanDomain = normalizeTeamDomain(teamDomain);
  const cleanAud = typeof policyAud === "string" ? policyAud.trim() : "";

  if (!cleanAud || /^<.*>$/.test(cleanAud) || cleanAud.toUpperCase().includes("REPLACE_WITH")) {
    throw new Error("ACCESS_POLICY_AUD_MISSING: Nilai ACCESS_POLICY_AUD Production tidak boleh kosong atau placeholder.");
  }
  if (cleanAud === PREVIEW_ACCESS_POLICY_AUD || cleanAud === OLD_DISCARDED_ACCESS_AUD) {
    throw new Error("ACCESS_POLICY_AUD_PREVIEW_FORBIDDEN: AUD Preview/lama dilarang dipakai untuk Production.");
  }
  if (!/^[a-zA-Z0-9_-]{16,128}$/.test(cleanAud)) {
    throw new Error("ACCESS_POLICY_AUD_INVALID: Format AUD tag harus 16..128 karakter alfanumerik/hex.");
  }

  return {
    teamDomain: cleanDomain,
    policyAud: cleanAud,
  };
}

export function validateRuntimeSecretCandidate(name, value) {
  const clean = typeof value === "string" ? value.trim() : "";
  if (!clean || clean.length < 32) {
    throw new Error(`RUNTIME_SECRET_WEAK: Secret '${name}' wajib minimal 32 karakter.`);
  }
  if (
    clean === FORBIDDEN_PREVIEW_SECRET ||
    clean.toLowerCase().includes("preview") ||
    clean.toLowerCase().includes("placeholder") ||
    clean.toLowerCase().includes("changeme")
  ) {
    throw new Error(`RUNTIME_SECRET_FORBIDDEN: Secret '${name}' menggunakan nilai contoh/Preview yang dilarang.`);
  }
  return { name, valid: true, length: clean.length };
}

export function buildStage4ProductionWranglerConfig(
  wranglerConfig,
  { teamDomain = DEFAULT_PRODUCTION_TEAM_DOMAIN, policyAud }
) {
  const verifiedAccess = validateProductionAccessInput({ teamDomain, policyAud });
  if (!wranglerConfig || typeof wranglerConfig !== "object") {
    throw new Error("WRANGLER_INVALID: Objek konfigurasi Wrangler tidak valid.");
  }

  const next = structuredClone(wranglerConfig);
  const prod = next?.env?.production;
  if (!prod || typeof prod !== "object") {
    throw new Error("ENV_PRODUCTION_MISSING: Blok env.production tidak ditemukan.");
  }

  prod.workers_dev = false;
  prod.routes = [{ pattern: EXPECTED_PRODUCTION_DOMAIN, custom_domain: true }];
  prod.vars = {
    ...(prod.vars && typeof prod.vars === "object" ? prod.vars : {}),
    NEXTJS_ENV: "production",
    TRUSTED_PROXY_PLATFORM: "cloudflare",
    ACCESS_TEAM_DOMAIN: verifiedAccess.teamDomain,
    ACCESS_POLICY_AUD: verifiedAccess.policyAud,
  };

  const guardCheck = validateProductionDeploymentConfig({
    wranglerConfig: next,
    confirmInput: "",
    requireConfirm: false,
    requireRoutes: true,
    workflowSecrets: null,
    runtimeSecrets: null,
  });

  if (!guardCheck.ok) {
    throw new Error(`STAGE4_CONFIG_GUARD_FAILED: ${guardCheck.errors.join("; ")}`);
  }

  return next;
}

async function promptVisibleLine(label) {
  if (!process.stdin.isTTY) {
    throw new Error(`TTY interaktif tidak tersedia untuk ${label}. Berikan via argumen atau env.`);
  }
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
    historySize: 0,
  });
  return new Promise((resolve, reject) => {
    rl.on("SIGINT", () => {
      rl.close();
      reject(new Error("Dibatalkan oleh pengguna."));
    });
    rl.question(label, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function parseCliArgs(argv) {
  const opts = {
    aud: process.env.ACCESS_POLICY_AUD || "",
    teamDomain: process.env.ACCESS_TEAM_DOMAIN || DEFAULT_PRODUCTION_TEAM_DOMAIN,
    wranglerPath: path.join(PROJECT_ROOT, "wrangler.jsonc"),
    apply: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--help" || token === "-h") {
      opts.help = true;
    } else if (token === "--apply") {
      opts.apply = true;
    } else if (token === "--dry-run") {
      opts.apply = false;
    } else if (token === "--aud") {
      opts.aud = String(argv[i + 1] || "");
      i += 1;
    } else if (token === "--team-domain") {
      opts.teamDomain = String(argv[i + 1] || "");
      i += 1;
    } else if (token === "--config") {
      opts.wranglerPath = path.resolve(String(argv[i + 1] || ""));
      i += 1;
    } else {
      throw new Error(`Argumen tidak dikenal: ${token}`);
    }
  }
  return opts;
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(
      "Pemakaian: node scripts/configure-production-stage4.mjs [--aud <PRODUCTION_AUD>] [--team-domain <HTTPS_ORIGIN>] [--dry-run | --apply]"
    );
    return;
  }

  let policyAud = opts.aud;
  if (!policyAud.trim()) {
    policyAud = await promptVisibleLine("Masukkan Production ACCESS_POLICY_AUD tag: ");
  }

  const rawText = fs.readFileSync(opts.wranglerPath, "utf8");
  const currentConfig = parseJsonc(rawText);
  const updatedConfig = buildStage4ProductionWranglerConfig(currentConfig, {
    teamDomain: opts.teamDomain,
    policyAud,
  });

  if (opts.apply) {
    fs.writeFileSync(opts.wranglerPath, `${JSON.stringify(updatedConfig, null, 2)}\n`, "utf8");
  }

  console.log(
    JSON.stringify(
      {
        status: opts.apply ? "STAGE4_CONFIG_APPLIED" : "STAGE4_CONFIG_DRY_RUN_PASS",
        wranglerPath: opts.wranglerPath,
        productionRoutes: updatedConfig.env.production.routes,
        accessTeamDomain: updatedConfig.env.production.vars.ACCESS_TEAM_DOMAIN,
        accessPolicyAudConfigured: true,
        previewPreserved:
          JSON.stringify(updatedConfig.env.preview) === JSON.stringify(currentConfig.env.preview),
      },
      null,
      2
    )
  );
}

const isMainModule =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  main().catch((err) => {
    console.error(`[ERROR] ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}
