import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

const {
  DEFAULT_PRODUCTION_TEAM_DOMAIN,
  buildStage4ProductionWranglerConfig,
  validateProductionAccessInput,
  validateRuntimeSecretCandidate,
} = await import(
  pathToFileURL(path.join(projectRoot, "scripts/configure-production-stage4.mjs")).href
);

const {
  OLD_DISCARDED_ACCESS_AUD,
  PREVIEW_ACCESS_POLICY_AUD,
  PREVIEW_D1_DATABASE_ID,
  parseJsonc,
  validateProductionDeploymentConfig,
} = await import(
  pathToFileURL(path.join(projectRoot, "scripts/validate-production-config.mjs")).href
);

test("Stage 4 Prep - Rejects placeholder, Preview, discarded, and malformed ACCESS_POLICY_AUD", () => {
  for (const badAud of [
    "",
    "   ",
    "<AUD_PRODUCTION_BARU>",
    "REPLACE_WITH_PRODUCTION_AUD",
    PREVIEW_ACCESS_POLICY_AUD,
    OLD_DISCARDED_ACCESS_AUD,
    "too-short",
  ]) {
    assert.throws(
      () =>
        validateProductionAccessInput({
          teamDomain: DEFAULT_PRODUCTION_TEAM_DOMAIN,
          policyAud: badAud,
        }),
      /ACCESS_POLICY_AUD_/
    );
  }

  assert.throws(
    () =>
      validateProductionAccessInput({
        teamDomain: "http://damp-butterfly-b44a.cloudflareaccess.com",
        policyAud: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      }),
    /ACCESS_TEAM_DOMAIN_INSECURE/
  );

  assert.throws(
    () =>
      validateProductionAccessInput({
        teamDomain: "https://preview-isolated.invalid",
        policyAud: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      }),
    /ACCESS_TEAM_DOMAIN_PREVIEW_FORBIDDEN/
  );
});

test("Stage 4 Prep - Builds valid Production config while preserving Preview & kronabel-db isolation", () => {
  const currentWrangler = parseJsonc(
    fs.readFileSync(path.join(projectRoot, "wrangler.jsonc"), "utf8")
  );
  const prodAudFixture = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

  const updated = buildStage4ProductionWranglerConfig(currentWrangler, {
    teamDomain: DEFAULT_PRODUCTION_TEAM_DOMAIN,
    policyAud: prodAudFixture,
  });

  // Preview tidak tersentuh sedikit pun
  assert.deepEqual(updated.env.preview, currentWrangler.env.preview);

  // Production memenuhi seluruh guard preflight + deploy
  assert.equal(updated.env.production.workers_dev, false);
  assert.deepEqual(updated.env.production.routes, [
    { pattern: "kronabel.my.id", custom_domain: true },
  ]);
  assert.equal(updated.env.production.d1_databases[0].database_name, "kronabel-db");
  assert.notEqual(updated.env.production.d1_databases[0].database_id, PREVIEW_D1_DATABASE_ID);
  assert.equal(updated.env.production.vars.ACCESS_TEAM_DOMAIN, DEFAULT_PRODUCTION_TEAM_DOMAIN);
  assert.equal(updated.env.production.vars.ACCESS_POLICY_AUD, prodAudFixture);

  const deployGuard = validateProductionDeploymentConfig({
    wranglerConfig: updated,
    confirmInput: "DEPLOY_PRODUCTION",
    requireConfirm: true,
    requireRoutes: true,
    workflowSecrets: {
      CLOUDFLARE_API_TOKEN: "fixture-token",
      CLOUDFLARE_ACCOUNT_ID: "3b47f62e561ccab8904fa6e9fc1e22e5",
    },
    runtimeSecrets: ["RATE_LIMIT_SALT", "ADMIN_SETUP_SECRET"],
  });
  assert.equal(deployGuard.ok, true, `Unexpected guard errors: ${deployGuard.errors.join("; ")}`);
});

test("Stage 4 Prep - Validates runtime secrets entropy and rejects Preview/weak values", () => {
  assert.throws(
    () => validateRuntimeSecretCandidate("RATE_LIMIT_SALT", "short-salt"),
    /RUNTIME_SECRET_WEAK/
  );
  assert.throws(
    () =>
      validateRuntimeSecretCandidate(
        "RATE_LIMIT_SALT",
        "preview-isolated-rate-limit-salt-not-production"
      ),
    /RUNTIME_SECRET_FORBIDDEN/
  );
  assert.throws(
    () =>
      validateRuntimeSecretCandidate(
        "ADMIN_SETUP_SECRET",
        "placeholder-secret-value-at-least-32-chars"
      ),
    /RUNTIME_SECRET_FORBIDDEN/
  );

  const valid = validateRuntimeSecretCandidate("RATE_LIMIT_SALT", "a".repeat(64));
  assert.deepEqual(valid, { name: "RATE_LIMIT_SALT", valid: true, length: 64 });
});
