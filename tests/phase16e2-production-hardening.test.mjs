import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

const {
  PREVIEW_ACCESS_POLICY_AUD,
  PREVIEW_D1_DATABASE_ID,
  PREVIEW_D1_DATABASE_NAME,
  PREVIEW_WORKER_NAME,
  parseJsonc,
  validateProductionDeploymentConfig,
} = await import(
  pathToFileURL(path.join(projectRoot, "scripts/validate-production-config.mjs")).href
);

function buildValidProductionWranglerFixture(overrides = {}) {
  const base = JSON.parse(fs.readFileSync(path.join(projectRoot, "wrangler.jsonc"), "utf8"));
  base.env.production = {
    name: "kronabel-website",
    workers_dev: false,
    observability: {
      logs: {
        enabled: true,
        head_sampling_rate: 1,
        invocation_logs: true,
        persist: true,
      },
    },
    routes: [{ pattern: "kronabel.my.id", custom_domain: true }],
    services: [{ binding: "WORKER_SELF_REFERENCE", service: "kronabel-website" }],
    durable_objects: {
      bindings: [{ name: "RATE_LIMITER", class_name: "RateLimiterDO" }],
    },
    d1_databases: [
      {
        binding: "DB",
        database_name: "kronabel-db",
        database_id: "11111111-2222-4333-8444-555555555555",
        migrations_dir: "d1/migrations",
      },
    ],
    vars: {
      NEXTJS_ENV: "production",
      TRUSTED_PROXY_PLATFORM: "cloudflare",
      ACCESS_TEAM_DOMAIN: "https://damp-butterfly-b44a.cloudflareaccess.com",
      ACCESS_POLICY_AUD: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    },
    ...overrides,
  };
  return base;
}

test("Phase 16E.2 Hardening - Valid Production config passes and Preview remains isolated/functional", () => {
  const validConfig = buildValidProductionWranglerFixture();
  const res = validateProductionDeploymentConfig({
    wranglerConfig: validConfig,
    confirmInput: "DEPLOY_PRODUCTION",
    workflowSecrets: {
      CLOUDFLARE_API_TOKEN: "cf-token-valid-fixture",
      CLOUDFLARE_ACCOUNT_ID: "3b47f62e561ccab8904fa6e9fc1e22e5",
    },
    runtimeSecrets: ["RATE_LIMIT_SALT", "ADMIN_SETUP_SECRET"],
  });
  assert.equal(res.ok, true, `Expected PASS, got errors: ${res.errors.join("; ")}`);
  assert.equal(res.errors.length, 0);

  // Verifikasi JSONC dengan komentar juga terurai bersih
  const jsoncWithComments = `{
    // komentar JSONC
    "a": 1, /* blok komentar */
    "b": [1, 2,],
  }`;
  assert.deepEqual(parseJsonc(jsoncWithComments), { a: 1, b: [1, 2] });

  // Verifikasi wrangler.jsonc aktual: Preview tetap lengkap & Production terisolasi fail-closed
  const repoWrangler = JSON.parse(
    fs.readFileSync(path.join(projectRoot, "wrangler.jsonc"), "utf8")
  );
  assert.equal(repoWrangler.env.preview.name, PREVIEW_WORKER_NAME);
  assert.equal(repoWrangler.env.preview.workers_dev, true);
  assert.equal(repoWrangler.env.preview.d1_databases[0].database_id, PREVIEW_D1_DATABASE_ID);
  assert.equal(repoWrangler.env.preview.vars.ACCESS_POLICY_AUD, PREVIEW_ACCESS_POLICY_AUD);
  assert.equal(repoWrangler.env.production.workers_dev, false);
  assert.equal(repoWrangler.env.production.observability?.logs?.enabled, true);

  // Repo aktual sudah memiliki kronabel-db, Access Production, dan route kronabel.my.id terisolasi dari Preview
  assert.equal(repoWrangler.env.production.d1_databases?.[0]?.database_name, "kronabel-db");
  assert.notEqual(repoWrangler.env.production.d1_databases?.[0]?.database_id, PREVIEW_D1_DATABASE_ID);
  assert.notEqual(repoWrangler.env.production.vars?.ACCESS_POLICY_AUD, PREVIEW_ACCESS_POLICY_AUD);
  const repoCheck = validateProductionDeploymentConfig({
    wranglerConfig: repoWrangler,
    confirmInput: "DEPLOY_PRODUCTION",
  });
  assert.equal(repoCheck.ok, true, `Expected Production config PASS, got: ${repoCheck.errors.join("; ")}`);

  // Simulasi konfigurasi tanpa routes/Access harus tetap ditolak (fail-closed)
  const missingProdConfig = buildValidProductionWranglerFixture({
    routes: [],
    vars: { NEXTJS_ENV: "production", TRUSTED_PROXY_PLATFORM: "cloudflare" },
  });
  const missingCheck = validateProductionDeploymentConfig({
    wranglerConfig: missingProdConfig,
    confirmInput: "DEPLOY_PRODUCTION",
  });
  assert.equal(missingCheck.ok, false);
  assert.ok(missingCheck.errors.some((e) => e.startsWith("ROUTES_MISSING:")));
  assert.ok(missingCheck.errors.some((e) => e.startsWith("ACCESS_DOMAIN_MISSING:")));
  assert.ok(missingCheck.errors.some((e) => e.startsWith("ACCESS_AUD_MISSING:")));
});

test("Phase 16E.2 Hardening - Rejects Preview D1 ID, Preview Access AUD, missing D1, missing secrets, & unconfirmed deploy", () => {
  // 1) D1 Preview ID & nama Preview ditolak
  const withPreviewD1 = buildValidProductionWranglerFixture({
    d1_databases: [
      {
        binding: "DB",
        database_name: PREVIEW_D1_DATABASE_NAME,
        database_id: PREVIEW_D1_DATABASE_ID,
      },
    ],
  });
  const resPreviewD1 = validateProductionDeploymentConfig({
    wranglerConfig: withPreviewD1,
    confirmInput: "DEPLOY_PRODUCTION",
  });
  assert.equal(resPreviewD1.ok, false);
  assert.ok(resPreviewD1.errors.some((e) => e.startsWith("D1_NAME_INVALID:")));
  assert.ok(resPreviewD1.errors.some((e) => e.startsWith("PREVIEW_D1_FORBIDDEN:")));

  // 2) Access AUD Preview ditolak
  const withPreviewAud = buildValidProductionWranglerFixture();
  withPreviewAud.env.production.vars.ACCESS_POLICY_AUD = PREVIEW_ACCESS_POLICY_AUD;
  const resPreviewAud = validateProductionDeploymentConfig({
    wranglerConfig: withPreviewAud,
    confirmInput: "DEPLOY_PRODUCTION",
  });
  assert.equal(resPreviewAud.ok, false);
  assert.ok(resPreviewAud.errors.some((e) => e.startsWith("PREVIEW_AUD_FORBIDDEN:")));

  // 3) Missing D1 binding ditolak
  const withoutD1 = buildValidProductionWranglerFixture({ d1_databases: [] });
  const resMissingD1 = validateProductionDeploymentConfig({
    wranglerConfig: withoutD1,
    confirmInput: "DEPLOY_PRODUCTION",
  });
  assert.equal(resMissingD1.ok, false);
  assert.ok(resMissingD1.errors.some((e) => e.startsWith("D1_BINDING_MISSING:")));

  // 4) Missing workflow secrets & runtime secrets ditolak
  const validConfig = buildValidProductionWranglerFixture();
  const resMissingSecrets = validateProductionDeploymentConfig({
    wranglerConfig: validConfig,
    confirmInput: "DEPLOY_PRODUCTION",
    workflowSecrets: { CLOUDFLARE_API_TOKEN: "", CLOUDFLARE_ACCOUNT_ID: "" },
    runtimeSecrets: ["RATE_LIMIT_SALT"], // ADMIN_SETUP_SECRET hilang
  });
  assert.equal(resMissingSecrets.ok, false);
  assert.ok(
    resMissingSecrets.errors.some((e) => e.includes("CLOUDFLARE_API_TOKEN")) &&
      resMissingSecrets.errors.some((e) => e.includes("CLOUDFLARE_ACCOUNT_ID")) &&
      resMissingSecrets.errors.some((e) => e.includes("ADMIN_SETUP_SECRET"))
  );

  // 5) Konfirmasi salah/kosong ditolak & workflow Production hanya manual dispatch
  const resBadConfirm = validateProductionDeploymentConfig({
    wranglerConfig: validConfig,
    confirmInput: "deploy",
  });
  assert.equal(resBadConfirm.ok, false);
  assert.ok(resBadConfirm.errors.some((e) => e.startsWith("CONFIRM_REQUIRED:")));

  // 6) workers_dev: true pada env.production ditolak
  const withWorkersDevTrue = buildValidProductionWranglerFixture({ workers_dev: true });
  const resWorkersDev = validateProductionDeploymentConfig({
    wranglerConfig: withWorkersDevTrue,
    confirmInput: "DEPLOY_PRODUCTION",
  });
  assert.equal(resWorkersDev.ok, false);
  assert.ok(resWorkersDev.errors.some((e) => e.startsWith("WORKERS_DEV_ENABLED:")));

  // 7) Workflow YAML hanya workflow_dispatch & memanggil validate-production-config.mjs
  const prodWorkflow = fs.readFileSync(
    path.join(projectRoot, ".github/workflows/cloudflare-free-production.yml"),
    "utf8"
  );
  assert.match(prodWorkflow, /on:\s*\r?\n\s*workflow_dispatch:/);
  assert.doesNotMatch(prodWorkflow, /\bpush:|\bpull_request:/);
  assert.match(prodWorkflow, /validate-production-config\.mjs --stage=preflight/);
  assert.match(prodWorkflow, /validate-production-config\.mjs --stage=deploy/);

  // 8) Preview workflow tetap tidak berubah & terisolasi
  const previewWorkflow = fs.readFileSync(
    path.join(projectRoot, ".github/workflows/cloudflare-free-preview.yml"),
    "utf8"
  );
  assert.match(previewWorkflow, /wrangler deploy --env preview/);
});
