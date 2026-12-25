import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

const {
  REQUIRED_EXECUTE_CONFIRMATION,
  REQUIRED_RESTORE_CONFIRMATION,
  buildConditionalRecoverySql,
  buildOrderedExecutionSteps,
  captureAllTableRows,
  classifySqlRestoreTargetState,
  createLocalSqliteDriver,
  createWranglerRemoteDriver,
  executeConditionalRecovery,
  inspectSqlRestoreSafety,
  normalizeBaselineRowsObject,
  parseExecutorArgs,
  reconstructRecoveryLedgerFromWal,
  resolveValidatedLegacyBaseline,
  restoreLocalSqliteFromSnapshot,
  runProductionMigrationExecutor,
  validateTargetIsolation,
  validateWriteFreezeCondition,
  verifyPackageAndChecksums,
  verifyPostImportIntegrityViaDriver,
  verifySnapshotFileIntegrity,
} = await import("../scripts/migrate-production-d1.mjs");

const {
  executeProductionBundleOnD1,
  validateProductionMigrationBundle,
} = await import("../src/lib/db/production-migration.ts");

function sha256Hex(bufOrText) {
  return crypto.createHash("sha256").update(bufOrText).digest("hex");
}

const UNROUTED_TEST_WRANGLER_DIR = fs.mkdtempSync(
  path.join(os.tmpdir(), "kronabel-unrouted-wrangler-")
);
const UNROUTED_TEST_WRANGLER_PATH = path.join(
  UNROUTED_TEST_WRANGLER_DIR,
  "wrangler.unrouted.jsonc"
);
{
  const baseCfg = JSON.parse(fs.readFileSync(path.join(projectRoot, "wrangler.jsonc"), "utf8"));
  baseCfg.env.production.workers_dev = false;
  delete baseCfg.env.production.routes;
  delete baseCfg.env.production.route;
  fs.writeFileSync(UNROUTED_TEST_WRANGLER_PATH, JSON.stringify(baseCfg, null, 2), "utf8");
}
test.after(() => {
  fs.rmSync(UNROUTED_TEST_WRANGLER_DIR, { recursive: true, force: true });
});

function createTestWriteFreeze(targetDb, mechanism = "sqlite-exclusive-lock") {
  const now = Date.now();
  const verifiedIso = new Date(now - 5_000).toISOString();
  return {
    enabled: true,
    ticketId: "CHG-TEST-16E47",
    proofId: `wf-${crypto.randomUUID()}`,
    mechanism,
    targetDb,
    publicWritesDisabledVerified: mechanism !== "sqlite-exclusive-lock",
    verifiedAt: verifiedIso,
    expiresAt: new Date(now + 30 * 60_000).toISOString(),
    domainProofs: {
      legacySource: {
        pausedOrReadOnly: true,
        proofMethod: "synthetic-freeze-lock",
        verifiedAt: verifiedIso,
        lastWriteTimestampUtc: new Date(now - 60_000).toISOString(),
      },
      publicFeedback: {
        targetScope: "legacy-source",
        returningMaintenance503: true,
        httpStatusObserved: 503,
        probeCheckedAt: verifiedIso,
      },
      targetWorkerAvailability: {
        state: "UNROUTED_NO_PUBLIC_ACCESS",
        workersDevDisabledInConfig: true,
        zeroPublicRoutesVerified: true,
        liveHttpProbePossible: false,
      },
      cmsContentSettings: {
        frozen: true,
        activeEditorsBlocked: true,
      },
      adminUserManagement: {
        frozen: true,
        setupEndpointRestricted: true,
      },
      targetD1: {
        activeSessionsZeroRequired: true,
      },
    },
  };
}

function createSampleValidBundle({ includeHistoryAndFeedback = false } = {}) {
  const bundle = {
    schema_version: 1,
    source: "supabase:production",
    admin_users: [
      {
        id: "9b8581e3-6be7-4f91-bbc2-066643185251",
        email: "superadmin-fixture@kronabel-test.invalid",
        username: "admin",
        role: "superadmin",
        is_active: true,
        created_at: "2026-10-31T06:43:43.404Z",
        updated_at: "2026-10-31T06:43:43.404Z",
      },
    ],
    site_settings: [
      {
        key: "general",
        value: {
          brandName: "KRONABEL",
          siteUrl: "https://kronabel.my.id",
        },
        description: "Umum",
        is_public: true,
        updated_at: "2026-10-31T05:12:48.785Z",
        updated_by: null,
      },
      {
        key: "donation",
        value: {
          platform: "Saweria",
          url: "https://saweria.co/sartikamuhammadeko",
        },
        description: "Donasi",
        is_public: true,
        updated_at: "2026-10-31T05:12:48.785Z",
        updated_by: null,
      },
      {
        key: "release",
        value: {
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
        },
        description: "Rilis v1.2.5",
        is_public: true,
        updated_at: "2026-10-31T05:12:48.785Z",
        updated_by: null,
      },
    ],
    site_content: [
      {
        key: "home.hero",
        page: "beranda",
        section: "hero",
        title: "Hero",
        content: {
          heading: "KRONABEL",
          ctaDownloadText: "Unduh Gratis (v1.2.5)",
          previewImage: "/images/screenshot_real_compact.png",
        },
        status: "published",
        updated_at: "2026-10-31T05:12:48.785Z",
        updated_by: null,
      },
      {
        key: "about.intro",
        page: "tentang",
        section: "intro",
        title: "Tentang",
        content: { title: "Mengenal KRONABEL" },
        status: "published",
        updated_at: "2026-10-31T05:12:48.785Z",
        updated_by: null,
      },
    ],
    content_history: [],
    feedback: [],
  };

  if (includeHistoryAndFeedback) {
    bundle.content_history = [
      {
        id: "33333333-3333-4333-8333-333333333333",
        content_key: "home.hero",
        page: "beranda",
        section: "hero",
        content: { heading: "KRONABEL", previewImage: "/images/screenshot_real_compact.png" },
        status: "published",
        changed_by: "9b8581e3-6be7-4f91-bbc2-066643185251",
        created_at: "2026-10-31T07:00:00.000Z",
      },
    ];
    bundle.feedback = [
      {
        id: "44444444-4444-4444-8444-444444444444",
        name: "Budi",
        email: "budi@sekolah.sch.id",
        category: "saran",
        message: "Mohon tambah fitur jadwal Ramadan",
        status: "baru",
        ip_hash: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        user_agent: "Mozilla/5.0 Test",
        created_at: "2026-11-01T01:00:00.000Z",
        updated_at: "2026-11-01T01:00:00.000Z",
      },
    ];
  }

  return bundle;
}

function initEmptySqliteDb(sqliteFile) {
  const initSql = fs.readFileSync(
    path.join(projectRoot, "d1/migrations/0001_kronabel_d1_init.sql"),
    "utf8"
  );
  const db = new DatabaseSync(sqliteFile);
  db.exec(initSql);
  db.close();
}

function writeBundleWithManifest(dirPath, bundleObj, fileName = "cms_bundle.json") {
  fs.mkdirSync(dirPath, { recursive: true });
  const bundlePath = path.join(dirPath, fileName);
  const text = `${JSON.stringify(bundleObj, null, 2)}\n`;
  fs.writeFileSync(bundlePath, text, "utf8");
  const buf = Buffer.from(text, "utf8");
  const manifestPath = path.join(dirPath, "reconciliation_manifest.json");
  fs.writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        schema_version: 1,
        reconciled_file: fileName,
        reconciled_size_bytes: buf.byteLength,
        reconciled_sha256: sha256Hex(buf),
      },
      null,
      2
    ),
    "utf8"
  );
  return { bundlePath, manifestPath, sha256: sha256Hex(buf) };
}

test("Phase 16E.4.5/16E.4.6 - Target isolation blocks Preview and missing explicit Production params", () => {
  assert.throws(
    () =>
      validateTargetIsolation(
        parseExecutorArgs(["--target", "preview", "--db", "kronabel-db-preview", "--mode", "preflight"])
      ),
    /TARGET_REQUIRED/
  );
  assert.throws(
    () =>
      validateTargetIsolation(
        parseExecutorArgs(["--target", "production", "--env", "preview", "--db", "kronabel-db", "--mode", "preflight"])
      ),
    /PREVIEW_ENV_BLOCKED/
  );
  assert.throws(
    () =>
      validateTargetIsolation(
        parseExecutorArgs(["--target", "production", "--env", "production", "--db", "kronabel-db-preview", "--mode", "preflight"])
      ),
    /PREVIEW_TARGET_BLOCKED/
  );
  const tmpIsolationDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-iso-nod1-"));
  try {
    const noD1Cfg = JSON.parse(fs.readFileSync(path.join(projectRoot, "wrangler.jsonc"), "utf8"));
    delete noD1Cfg.env.production.d1_databases;
    const noD1CfgPath = path.join(tmpIsolationDir, "wrangler.nod1.jsonc");
    fs.writeFileSync(noD1CfgPath, JSON.stringify(noD1Cfg), "utf8");

    assert.throws(
      () =>
        validateTargetIsolation(
          parseExecutorArgs([
            "--target",
            "production",
            "--env",
            "production",
            "--db",
            "kronabel-db",
            "--mode",
            "execute",
            "--confirm",
            REQUIRED_EXECUTE_CONFIRMATION,
            "--wrangler-config",
            noD1CfgPath,
          ])
        ),
      /D1_BINDING_MISSING/
    );
    assert.throws(
      () =>
        validateTargetIsolation(
          parseExecutorArgs([
            "--target",
            "production",
            "--env",
            "production",
            "--db",
            "kronabel-db",
            "--mode",
            "execute",
          ])
        ),
      /CONFIRM_REQUIRED/
    );
  } finally {
    fs.rmSync(tmpIsolationDir, { recursive: true, force: true });
  }
});

test("Phase 16E.4.5/16E.4.6 - Checksum mismatch, detached manifest, and invalid bundle rejected", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-p16e46-chk-"));
  const otherDir = path.join(tmpDir, "other");
  try {
    const valid = createSampleValidBundle();
    const { bundlePath, manifestPath, sha256 } = writeBundleWithManifest(tmpDir, valid);

    const verified = verifyPackageAndChecksums({
      input: bundlePath,
      manifest: manifestPath,
      expectedSha256: sha256,
      allowDetachedManifest: false,
    });
    assert.equal(verified.actualSha256, sha256);

    assert.throws(
      () =>
        verifyPackageAndChecksums({
          input: bundlePath,
          manifest: manifestPath,
          expectedSha256: "0".repeat(64),
          allowDetachedManifest: false,
        }),
      /CHECKSUM_MISMATCH/
    );

    fs.writeFileSync(bundlePath, `${JSON.stringify({ ...valid, mutated: true })}\n`, "utf8");
    assert.throws(
      () =>
        verifyPackageAndChecksums({
          input: bundlePath,
          manifest: manifestPath,
          expectedSha256: "",
          allowDetachedManifest: false,
        }),
      /CHECKSUM_MISMATCH/
    );

    const otherPkg = writeBundleWithManifest(otherDir, valid);
    assert.throws(
      () =>
        verifyPackageAndChecksums({
          input: otherPkg.bundlePath,
          manifest: manifestPath,
          expectedSha256: "",
          allowDetachedManifest: false,
        }),
      /DETACHED_MANIFEST_REJECTED/
    );

    const badBundle = createSampleValidBundle();
    badBundle.admin_users[0].email = "invalid-email";
    const badPkg = writeBundleWithManifest(path.join(tmpDir, "bad"), badBundle);
    assert.throws(
      () =>
        verifyPackageAndChecksums({
          input: badPkg.bundlePath,
          manifest: badPkg.manifestPath,
          expectedSha256: "",
          allowDetachedManifest: false,
        }),
      /BUNDLE_VALIDATION_FAILED/
    );

    // Consistency with production-migration.ts: duplicate username also rejected
    const dupUser = createSampleValidBundle();
    dupUser.admin_users.push({
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      email: "other@kronabel.my.id",
      username: "admin",
      role: "admin",
    });
    const dupCheck = validateProductionMigrationBundle(dupUser);
    assert.ok(dupCheck.validationErrors.some((e) => /username/i.test(e)));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Phase 16E.4.6 - Empty DB: preflight, dry-run, execute, post-import verification & idempotency", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-p16e46-empty-"));
  const sqliteFile = path.join(tmpDir, "local-d1.sqlite");
  try {
    initEmptySqliteDb(sqliteFile);
    const { bundlePath, manifestPath } = writeBundleWithManifest(
      tmpDir,
      createSampleValidBundle({ includeHistoryAndFeedback: true })
    );
    const optsBase = {
      input: bundlePath,
      manifest: manifestPath,
      expectedSha256: "",
      target: "local-sqlite",
      env: "",
      db: "kronabel-local-empty",
      sqliteFile,
      snapshotOut: "",
      ledgerOut: "",
      reportOut: "",
      wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
      allowDetachedManifest: false,
    };

    const pre = await runProductionMigrationExecutor({ ...optsBase, mode: "preflight" });
    assert.equal(pre.status, "PREFLIGHT_PASS");

    const dry = await runProductionMigrationExecutor({ ...optsBase, mode: "dry-run" });
    assert.equal(dry.status, "DRY_RUN_PASS");
    assert.equal(dry.simulation.fkErrors, 0);

    const driver1 = createLocalSqliteDriver(sqliteFile);
    let execRes;
    try {
      execRes = await runProductionMigrationExecutor(
        { ...optsBase, mode: "execute", writeFreeze: createTestWriteFreeze(optsBase.db) },
        { driverOverride: driver1 }
      );
    } finally {
      driver1.close();
    }

    assert.equal(execRes.status, "EXECUTE_PASS");
    assert.equal(execRes.preSnapshot.readable, true);
    assert.ok(execRes.preSnapshot.sizeBytes > 0);
    assert.equal(execRes.verification.passed, true);
    assert.equal(execRes.verification.fkErrors, 0);
    assert.equal(execRes.verification.integrityOk, true);
    assert.equal(execRes.verification.superadminChecks[0].ok, true);
    assert.equal(execRes.verification.releaseValid, true);
    assert.equal(execRes.verification.domainValid, true);
    assert.equal(execRes.verification.hasPortableZip, false);
    assert.equal(execRes.verification.contentMismatches.length, 0);

    // Re-run execute -> idempotent (0 new rows inserted)
    const driver2 = createLocalSqliteDriver(sqliteFile);
    let repeatRes;
    try {
      repeatRes = await runProductionMigrationExecutor(
        { ...optsBase, mode: "execute", writeFreeze: createTestWriteFreeze(optsBase.db) },
        { driverOverride: driver2 }
      );
    } finally {
      driver2.close();
    }
    assert.equal(repeatRes.status, "EXECUTE_PASS");
    assert.notEqual(repeatRes.preSnapshot.path, execRes.preSnapshot.path);
    assert.equal(repeatRes.partialManifest.insertedAdminUserIds.length, 0);
    assert.equal(repeatRes.partialManifest.insertedSettingKeys.length, 0);
    assert.equal(repeatRes.partialManifest.insertedContentKeys.length, 0);
    assert.equal(repeatRes.verification.conflictMutations.length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Phase 16E.4.6 R-02 - Snapshot rejects existing path, corrupt JSON, and incomplete/invalid SQL dumps before writes", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-p16e46-snap-"));
  const sqliteFile = path.join(tmpDir, "snap-d1.sqlite");
  try {
    initEmptySqliteDb(sqliteFile);
    const { bundlePath, manifestPath } = writeBundleWithManifest(tmpDir, createSampleValidBundle());

    // 1. Existing snapshot path rejected before DB touched
    const existingSnap = path.join(tmpDir, "existing_snap.json");
    fs.writeFileSync(existingSnap, "{\"keep\":true}\n", "utf8");
    const driver1 = createLocalSqliteDriver(sqliteFile);
    try {
      await assert.rejects(
        runProductionMigrationExecutor(
          {
            input: bundlePath,
            manifest: manifestPath,
            expectedSha256: "",
            target: "local-sqlite",
            env: "",
            db: "kronabel-local-snap",
            mode: "execute",
            writeFreeze: createTestWriteFreeze("kronabel-local-snap"),
            sqliteFile,
            snapshotOut: existingSnap,
            ledgerOut: "",
            reportOut: "",
            wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
            allowDetachedManifest: false,
          },
          { driverOverride: driver1 }
        ),
        /SNAPSHOT_ALREADY_EXISTS/
      );
    } finally {
      driver1.close();
    }

    // 2. JSON snapshot missing one of the 5 required tables rejected before SQL writes
    const incompleteJson = path.join(tmpDir, "incomplete.json");
    fs.writeFileSync(
      incompleteJson,
      JSON.stringify({ admin_users: [], site_settings: [], site_content: [], content_history: [] }),
      "utf8"
    );
    assert.throws(() => verifySnapshotFileIntegrity(incompleteJson), /SNAPSHOT_INCOMPLETE_TABLES/);

    // 3. Corrupt JSON snapshot exported by driver aborts BEFORE any SQL execution
    const driverBad = createLocalSqliteDriver(sqliteFile);
    let execCalled = false;
    const corruptSnapshotDriver = {
      kind: "corrupt-snapshot-mock",
      atomicTransactionGuaranteed: false,
      snapshotExtension: ".json",
      exportSnapshot(outPath) {
        fs.writeFileSync(outPath, "{not-valid-json", "utf8");
        return { path: outPath, sizeBytes: 15, sha256: sha256Hex("{not-valid-json") };
      },
      queryJson: (sql) => driverBad.queryJson(sql),
      execSqlStatement() {
        execCalled = true;
        return { changes: 0 };
      },
    };
    try {
      await assert.rejects(
        runProductionMigrationExecutor(
          {
            input: bundlePath,
            manifest: manifestPath,
            expectedSha256: "",
            target: "local-sqlite",
            env: "",
            db: "kronabel-local-snap-bad",
            mode: "execute",
            writeFreeze: createTestWriteFreeze("kronabel-local-snap-bad"),
            sqliteFile,
            snapshotOut: path.join(tmpDir, "bad_snap.json"),
            ledgerOut: "",
            reportOut: "",
            wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
            allowDetachedManifest: false,
          },
          { driverOverride: corruptSnapshotDriver }
        ),
        /SNAPSHOT_UNREADABLE_JSON/
      );
      assert.equal(execCalled, false);
    } finally {
      driverBad.close();
    }

    // 4. SQL snapshot missing required tables (even if it contains PRAGMA/CREATE TABLE for 1 table) MUST fail
    const partialSqlSnap = path.join(tmpDir, "partial.sql");
    fs.writeFileSync(
      partialSqlSnap,
      "PRAGMA foreign_keys=OFF;\nCREATE TABLE admin_users (id TEXT PRIMARY KEY);\n",
      "utf8"
    );
    assert.throws(() => verifySnapshotFileIntegrity(partialSqlSnap), /SNAPSHOT_INCOMPLETE_TABLES/);

    // 5. HTML error page disguised as .sql rejected
    const htmlSqlSnap = path.join(tmpDir, "error.sql");
    fs.writeFileSync(htmlSqlSnap, "<!DOCTYPE html><html><body>502 Bad Gateway</body></html>", "utf8");
    assert.throws(() => verifySnapshotFileIntegrity(htmlSqlSnap), /SNAPSHOT_UNREADABLE_SQL/);

    // 6. Full valid SQL snapshot with all 5 tables passes
    const fullInitSql = fs.readFileSync(
      path.join(projectRoot, "d1/migrations/0001_kronabel_d1_init.sql"),
      "utf8"
    );
    const validSqlSnap = path.join(tmpDir, "full.sql");
    fs.writeFileSync(validSqlSnap, fullInitSql, "utf8");
    const verifiedSql = verifySnapshotFileIntegrity(validSqlSnap);
    assert.equal(verifiedSql.verifiedTables.length, 5);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Phase 16E.4.6 R-03A - Mutation of EVERY column written by INSERT across all 5 tables triggers recovery conflict", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-p16e46-fp-"));
  const sqliteFile = path.join(tmpDir, "fp-d1.sqlite");
  try {
    initEmptySqliteDb(sqliteFile);
    const bundle = createSampleValidBundle({ includeHistoryAndFeedback: true });
    const validated = validateProductionMigrationBundle(bundle);
    const steps = buildOrderedExecutionSteps(validated);

    const driver = createLocalSqliteDriver(sqliteFile);
    for (const step of steps) {
      const { changes } = driver.execSqlStatement(step.sql);
      assert.equal(changes, 1);
    }

    // Verify every single column in every step's fingerprint triggers RECOVERY_CONFLICT_DETECTED
    const altMutations = {
      admin_users: {
        email: "changed@kronabel.my.id",
        username: "changed_user",
        password_hash: "TAMPERED_HASH",
        password_salt: "tampered_salt",
        password_algo: "tampered_algo",
        role: "editor",
        is_active: 0,
        must_reset_password: 1,
        token_version: 99,
        created_at: "2099-01-01T00:00:00.000Z",
        updated_at: "2099-01-01T00:00:00.000Z",
      },
      site_settings: {
        value: '{"changed":true}',
        description: "Changed description",
        is_public: 0,
        updated_at: "2099-01-01T00:00:00.000Z",
        updated_by: "9b8581e3-6be7-4f91-bbc2-066643185251",
      },
      site_content: {
        page: "beranda_changed",
        section: "hero_changed",
        title: "Changed Title",
        content: '{"changed":true}',
        status: "draft",
        updated_at: "2099-01-01T00:00:00.000Z",
        updated_by: "9b8581e3-6be7-4f91-bbc2-066643185251",
      },
      content_history: {
        content_key: "other.key",
        page: "other_page",
        section: "other_section",
        content: '{"changed":true}',
        status: "draft",
        changed_by: null,
        created_at: "2099-01-01T00:00:00.000Z",
      },
      feedback: {
        name: "Other",
        email: "other@example.com",
        category: "bug",
        message: "Changed feedback message",
        status: "dibaca",
        ip_hash: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        user_agent: "Changed-UA",
        created_at: "2099-01-01T00:00:00.000Z",
        updated_at: "2099-01-01T00:00:00.000Z",
      },
    };

    const emptyBefore = {
      admin_users: 0,
      site_settings: 0,
      site_content: 0,
      content_history: 0,
      feedback: 0,
    };
    const emptyBeforeRows = {
      adminUsers: [],
      siteSettings: [],
      siteContent: [],
      contentHistory: [],
      feedback: [],
    };
    const testedColumns = [];
    for (const step of steps) {
      const tableMuts = altMutations[step.table] || {};
      for (const [col, newVal] of Object.entries(tableMuts)) {
        const origVal = step.fingerprint[col] ?? null;
        driver.sqlite
          .prepare(`UPDATE ${step.table} SET ${col} = ? WHERE ${step.pkColumn} = ?`)
          .run(newVal, step.pkValue);

        assert.throws(
          () =>
            executeConditionalRecovery(driver, {
              beforeCounts: emptyBefore,
              beforeRows: emptyBeforeRows,
              insertedStepRecords: steps,
            }),
          /RECOVERY_CONFLICT_DETECTED/,
          `Perubahan kolom ${step.table}.${col} harus membatalkan recovery`
        );

        // Restore original column value for next column check
        driver.sqlite
          .prepare(`UPDATE ${step.table} SET ${col} = ? WHERE ${step.pkColumn} = ?`)
          .run(origVal, step.pkValue);
        testedColumns.push(`${step.table}.${col}`);
      }
    }

    assert.ok(testedColumns.includes("admin_users.password_salt"));
    assert.ok(testedColumns.includes("admin_users.must_reset_password"));
    assert.ok(testedColumns.includes("admin_users.token_version"));
    assert.ok(testedColumns.includes("site_settings.description"));
    assert.ok(testedColumns.includes("site_content.title"));
    assert.ok(testedColumns.includes("content_history.page"));
    assert.ok(testedColumns.includes("feedback.user_agent"));

    // Once restored, atomic recovery succeeds and removes all inserted rows cleanly
    const recRes = executeConditionalRecovery(driver, {
      beforeCounts: emptyBefore,
      beforeRows: emptyBeforeRows,
      insertedStepRecords: steps,
    });
    assert.equal(recRes.status, "RECOVERY_APPLIED");
    assert.equal(recRes.atomicTransaction, true);
    assert.equal(recRes.deletedCount, steps.length);
    driver.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Phase 16E.4.6 R-03B - Mid-recovery DELETE failure triggers full transaction rollback & remote fails closed", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-p16e46-atom-"));
  const sqliteFile = path.join(tmpDir, "atom-d1.sqlite");
  try {
    initEmptySqliteDb(sqliteFile);
    const validated = validateProductionMigrationBundle(createSampleValidBundle());
    const steps = buildOrderedExecutionSteps(validated);

    const realDriver = createLocalSqliteDriver(sqliteFile);
    for (const step of steps) {
      realDriver.execSqlStatement(step.sql);
    }
    const totalBefore = realDriver.sqlite.prepare("SELECT COUNT(*) AS c FROM site_settings").get().c +
      realDriver.sqlite.prepare("SELECT COUNT(*) AS c FROM site_content").get().c +
      realDriver.sqlite.prepare("SELECT COUNT(*) AS c FROM admin_users").get().c;
    assert.equal(totalBefore, steps.length);

    // 1. Failing DELETE on 2nd delete inside atomic transaction MUST rollback the 1st DELETE too
    let deleteCount = 0;
    const failingDeleteDriver = {
      kind: "local-sqlite",
      supportsAtomicTransaction: true,
      runInTransaction: (fn) => realDriver.runInTransaction(fn),
      queryJson: (sql) => realDriver.queryJson(sql),
      execSqlStatement(sql) {
        deleteCount += 1;
        if (deleteCount === 2) {
          throw new Error("SIMULATED_IO_ERROR_ON_SECOND_DELETE");
        }
        return realDriver.execSqlStatement(sql);
      },
    };

    const emptyBefore = {
      admin_users: 0,
      site_settings: 0,
      site_content: 0,
      content_history: 0,
      feedback: 0,
    };
    const emptyBeforeRows = {
      adminUsers: [],
      siteSettings: [],
      siteContent: [],
      contentHistory: [],
      feedback: [],
    };
    assert.throws(
      () =>
        executeConditionalRecovery(failingDeleteDriver, {
          beforeCounts: emptyBefore,
          beforeRows: emptyBeforeRows,
          insertedStepRecords: steps,
        }),
      /SIMULATED_IO_ERROR_ON_SECOND_DELETE/
    );

    const totalAfterRollback = realDriver.sqlite.prepare("SELECT COUNT(*) AS c FROM site_settings").get().c +
      realDriver.sqlite.prepare("SELECT COUNT(*) AS c FROM site_content").get().c +
      realDriver.sqlite.prepare("SELECT COUNT(*) AS c FROM admin_users").get().c;
    assert.equal(totalAfterRollback, steps.length, "Rollback penuh wajib mengembalikan baris yang sempat dihapus");

    // 2. Non-atomic remote driver MUST fail closed (never fake atomic recovery)
    const remoteMockDriver = {
      kind: "wrangler-remote-d1",
      supportsAtomicTransaction: false,
      queryJson: (sql) => realDriver.queryJson(sql),
      execSqlStatement: (sql) => realDriver.execSqlStatement(sql),
    };
    assert.throws(
      () => executeConditionalRecovery(remoteMockDriver, { insertedStepRecords: steps }),
      /ATOMIC_RECOVERY_UNSUPPORTED_ON_REMOTE/
    );

    realDriver.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Phase 16E.4.6 R-01/R-04A/R-04B - Conflicts (email, username, release, domain, site_content) & non-primary column diff", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-p16e46-conf-"));
  try {
    // A. UNIQUE email conflict & UNIQUE username conflict with different IDs yield BLOCKED (never EXECUTE_PASS)
    for (const conflictCase of [
      {
        name: "unique-email-diff-id",
        existingId: "00000000-0000-4000-8000-000000000077",
        existingEmail: "superadmin-fixture@kronabel-test.invalid",
        existingUsername: "other_admin",
      },
      {
        name: "unique-username-diff-id",
        existingId: "00000000-0000-4000-8000-000000000088",
        existingEmail: "other@kronabel.my.id",
        existingUsername: "admin",
      },
    ]) {
      const dbPath = path.join(tmpDir, `${conflictCase.name}.sqlite`);
      initEmptySqliteDb(dbPath);
      const db = new DatabaseSync(dbPath);
      db.prepare(
        `INSERT INTO admin_users (id, email, username, password_hash, password_salt, password_algo, role, is_active)
         VALUES (?, ?, ?, '!CF_ACCESS_MANAGED!', 'none', 'cloudflare-access-rs256', 'superadmin', 1)`
      ).run(conflictCase.existingId, conflictCase.existingEmail, conflictCase.existingUsername);
      db.close();

      const { bundlePath, manifestPath } = writeBundleWithManifest(
        path.join(tmpDir, conflictCase.name),
        createSampleValidBundle()
      );
      const driver = createLocalSqliteDriver(dbPath);
      const res = await runProductionMigrationExecutor(
        {
          input: bundlePath,
          manifest: manifestPath,
          expectedSha256: "",
          target: "local-sqlite",
          env: "",
          db: `local-${conflictCase.name}`,
          mode: "execute",
          writeFreeze: createTestWriteFreeze(`local-${conflictCase.name}`),
          sqliteFile: dbPath,
          snapshotOut: "",
          ledgerOut: "",
          reportOut: "",
          wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
          allowDetachedManifest: false,
        },
        { driverOverride: driver }
      );
      driver.close();

      assert.equal(res.status, "BLOCKED", `${conflictCase.name} wajib BLOCKED`);
      assert.equal(res.verification.passed, false);
      assert.equal(res.verification.conflictMutations.length, 0);
      assert.ok(
        res.verification.canonicalBlockers.some((b) => b.reason === "ADMIN_CONFLICT_MISMATCH")
      );
    }

    // B. Stale release v1.2.2, stale general.siteUrl, and stale site_content conflicts MUST return BLOCKED
    {
      const dbPath = path.join(tmpDir, "stale-conflicts.sqlite");
      initEmptySqliteDb(dbPath);
      const db = new DatabaseSync(dbPath);
      db.prepare(
        `INSERT INTO site_settings (key, value, description, is_public)
         VALUES ('release', '{"latestVersion":"1.2.2","portable":{"filename":"old.zip"}}', 'Old', 1)`
      ).run();
      db.prepare(
        `INSERT INTO site_settings (key, value, description, is_public)
         VALUES ('general', '{"brandName":"KRONABEL","siteUrl":"https://kronabel.vercel.app"}', 'Old', 1)`
      ).run();
      db.prepare(
        `INSERT INTO site_content (key, page, section, title, content, status)
         VALUES ('about.intro', 'tentang', 'intro', 'Legacy Title', '{"title":"Old About"}', 'published')`
      ).run();
      db.close();

      const { bundlePath, manifestPath } = writeBundleWithManifest(
        path.join(tmpDir, "stale-pkg"),
        createSampleValidBundle()
      );
      const driver = createLocalSqliteDriver(dbPath);
      const res = await runProductionMigrationExecutor(
        {
          input: bundlePath,
          manifest: manifestPath,
          expectedSha256: "",
          target: "local-sqlite",
          env: "",
          db: "local-stale",
          mode: "execute",
          writeFreeze: createTestWriteFreeze("local-stale"),
          sqliteFile: dbPath,
          snapshotOut: "",
          ledgerOut: "",
          reportOut: "",
          wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
          allowDetachedManifest: false,
        },
        { driverOverride: driver }
      );

      assert.equal(res.status, "BLOCKED");
      assert.equal(res.verification.passed, false);
      assert.equal(res.verification.releaseValid, false);
      assert.equal(res.verification.domainValid, false);
      assert.equal(res.verification.hasPortableZip, true);
      assert.ok(res.verification.contentMismatches.some((m) => m.key === "about.intro"));
      assert.equal(res.verification.conflictMutations.length, 0);
      assert.ok(res.manualActionRequired.length >= 3);

      // Verify existing conflicting legacy rows remained untouched & snapshot restore works cleanly
      const snapRes = restoreLocalSqliteFromSnapshot(driver, res.preSnapshot.path, res.preSnapshot, {
        confirm: REQUIRED_RESTORE_CONFIRMATION,
      });
      assert.equal(snapRes.status, "SNAPSHOT_RESTORED");
      driver.close();
    }

    // C. Non-primary / non-status column mutation detection in verifyPostImportIntegrityViaDriver & captureAllTableRows
    {
      const dbPath = path.join(tmpDir, "non-pk-mutation.sqlite");
      initEmptySqliteDb(dbPath);
      const db = new DatabaseSync(dbPath);
      db.prepare(
        `INSERT INTO feedback (id, name, email, category, message, status, user_agent)
         VALUES ('55555555-5555-4555-8555-555555555555', 'A', 'a@b.id', 'saran', 'Pesan awal uji', 'baru', 'OldUA/1.0')`
      ).run();
      db.close();

      const driver = createLocalSqliteDriver(dbPath);
      const beforeRows = captureAllTableRows(driver);
      // Mutate non-primary, non-status column `user_agent` on existing legacy row
      driver.sqlite
        .prepare("UPDATE feedback SET user_agent = 'MutatedUA/2.0' WHERE id = '55555555-5555-4555-8555-555555555555'")
        .run();

      const validated = validateProductionMigrationBundle(createSampleValidBundle());
      const vRes = verifyPostImportIntegrityViaDriver(driver, validated, beforeRows);
      driver.close();

      assert.equal(vRes.conflictMutations.length, 1);
      assert.equal(vRes.conflictMutations[0].table, "feedback");
      assert.equal(vRes.conflictMutations[0].changedColumns[0].column, "user_agent");
      assert.equal(vRes.passed, false);
    }

    // D. Consistency check: production-migration.ts also detects & reports skipped conflicts explicitly
    {
      const sqlite = new DatabaseSync(":memory:");
      sqlite.exec(
        fs.readFileSync(path.join(projectRoot, "d1/migrations/0001_kronabel_d1_init.sql"), "utf8")
      );
      sqlite
        .prepare(
          `INSERT INTO site_settings (key, value, description, is_public)
           VALUES ('general', '{"brandName":"OLD","siteUrl":"https://old.invalid"}', 'Old', 1)`
        )
        .run();
      const wrap = (query, boundArgs = []) => ({
        bind: (...v) => wrap(query, v),
        first: async (c) => {
          const r = sqlite.prepare(query).get(...boundArgs) ?? null;
          return r ? (c ? (r[c] ?? null) : r) : null;
        },
        all: async () => ({ results: sqlite.prepare(query).all(...boundArgs), success: true, meta: {} }),
        run: async () => ({ results: [], success: true, meta: { changes: Number(sqlite.prepare(query).run(...boundArgs).changes ?? 0) } }),
      });
      const validated = validateProductionMigrationBundle(createSampleValidBundle());
      const execOut = await executeProductionBundleOnD1({ prepare: (q) => wrap(q) }, validated);
      sqlite.close();

      assert.ok(Array.isArray(execOut.skippedConflicts));
      const generalConflict = execOut.skippedConflicts.find(
        (c) => c.table === "site_settings" && c.identifier === "general"
      );
      assert.ok(generalConflict);
      assert.equal(generalConflict.existingMatchesBundle, false);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Phase 16E.4.6 Review A - site_content differing only in page, section, title, updated_at, or updated_by yields BLOCKED", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-p16e46-sc-cols-"));
  try {
    const columnVariants = [
      { col: "page", legacyValue: "beranda_lama" },
      { col: "section", legacyValue: "hero_lama" },
      { col: "title", legacyValue: "Judul Hero Lama" },
      { col: "updated_at", legacyValue: "2026-01-01T00:00:00.000Z" },
      { col: "updated_by", legacyValue: "00000000-0000-4000-8000-000000000099" },
    ];

    for (const variant of columnVariants) {
      const dbPath = path.join(tmpDir, `sc-${variant.col}.sqlite`);
      initEmptySqliteDb(dbPath);
      const db = new DatabaseSync(dbPath);
      if (variant.col === "updated_by") {
        db.prepare(
          `INSERT INTO admin_users (id, email, username, password_hash, password_salt, password_algo, role, is_active)
           VALUES ('00000000-0000-4000-8000-000000000099', 'old_actor@kronabel.my.id', 'old_actor', '!CF_ACCESS_MANAGED!', 'none', 'cloudflare-access-rs256', 'editor', 1)`
        ).run();
      }
      db.prepare(
        `INSERT INTO site_content (key, page, section, title, content, status, updated_at, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        "home.hero",
        variant.col === "page" ? variant.legacyValue : "beranda",
        variant.col === "section" ? variant.legacyValue : "hero",
        variant.col === "title" ? variant.legacyValue : "Hero",
        JSON.stringify({
          heading: "KRONABEL",
          ctaDownloadText: "Unduh Gratis (v1.2.5)",
          previewImage: "/images/screenshot_real_compact.png",
        }),
        "published",
        variant.col === "updated_at" ? variant.legacyValue : "2026-10-31T05:12:48.785Z",
        variant.col === "updated_by" ? variant.legacyValue : null
      );
      db.close();

      const { bundlePath, manifestPath } = writeBundleWithManifest(
        path.join(tmpDir, `pkg-${variant.col}`),
        createSampleValidBundle()
      );
      const driver = createLocalSqliteDriver(dbPath);
      const res = await runProductionMigrationExecutor(
        {
          input: bundlePath,
          manifest: manifestPath,
          expectedSha256: "",
          target: "local-sqlite",
          env: "",
          db: `local-sc-${variant.col}`,
          mode: "execute",
          writeFreeze: createTestWriteFreeze(`local-sc-${variant.col}`),
          sqliteFile: dbPath,
          snapshotOut: "",
          ledgerOut: "",
          reportOut: "",
          wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
          allowDetachedManifest: false,
        },
        { driverOverride: driver }
      );
      driver.close();

      assert.equal(res.status, "BLOCKED", `Kolom '${variant.col}' berbeda wajib menghasilkan BLOCKED`);
      assert.equal(res.verification.passed, false);
      assert.equal(res.verification.conflictMutations.length, 0);
      const heroMismatch = res.verification.contentMismatches.find((m) => m.key === "home.hero");
      assert.ok(heroMismatch, `contentMismatches harus mencatat home.hero untuk kolom '${variant.col}'`);
      assert.ok(
        heroMismatch.differingColumns.some((d) => d.column === variant.col),
        `differingColumns harus merinci '${variant.col}'`
      );
      const contentBlocker = res.verification.canonicalBlockers.find(
        (b) => b.reason === "NON_CANONICAL_CONTENT_CONFLICT"
      );
      assert.ok(contentBlocker);
      assert.match(contentBlocker.manualAction, new RegExp(variant.col));
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Phase 16E.4.6 Review B - Primary key mutation across all 5 tables, ambiguous replacement, & genuinely absent row recovery", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-p16e46-pk-mut-"));
  try {
    // 1. Test PK mutation detection across EACH of the 5 tables
    const pkCases = [
      {
        table: "admin_users",
        runMutation(sqlite, step) {
          sqlite.prepare("UPDATE admin_users SET id = '99999999-9999-4999-8999-999999999991' WHERE id = ?").run(step.pkValue);
        },
      },
      {
        table: "site_settings",
        // Delete existing 'donation' first or pick bundle with only 'general' so 'general' -> 'donation' obeys CHECK
        singleSettingOnly: true,
        runMutation(sqlite, step) {
          sqlite.prepare("UPDATE site_settings SET key = 'donation' WHERE key = ?").run(step.pkValue);
        },
      },
      {
        table: "site_content",
        runMutation(sqlite, step) {
          sqlite.prepare("UPDATE site_content SET key = 'home.hero.renamed' WHERE key = ?").run(step.pkValue);
        },
      },
      {
        table: "content_history",
        runMutation(sqlite, step) {
          sqlite.prepare("UPDATE content_history SET id = '99999999-9999-4999-8999-999999999994' WHERE id = ?").run(step.pkValue);
        },
      },
      {
        table: "feedback",
        runMutation(sqlite, step) {
          sqlite.prepare("UPDATE feedback SET id = '99999999-9999-4999-8999-999999999995' WHERE id = ?").run(step.pkValue);
        },
      },
    ];

    for (const pkCase of pkCases) {
      const dbPath = path.join(tmpDir, `pk-${pkCase.table}.sqlite`);
      initEmptySqliteDb(dbPath);
      const bundle = createSampleValidBundle({ includeHistoryAndFeedback: true });
      // For admin_users PK mutation test, ensure content_history.changed_by = null so SQLite allows PK update
      if (pkCase.table === "admin_users") {
        bundle.content_history[0].changed_by = null;
      }
      if (pkCase.singleSettingOnly) {
        bundle.site_settings = bundle.site_settings.filter((s) => s.key === "general");
      }

      const validated = validateProductionMigrationBundle(bundle);
      const steps = buildOrderedExecutionSteps(validated);
      const driver = createLocalSqliteDriver(dbPath);
      for (const step of steps) {
        assert.equal(driver.execSqlStatement(step.sql).changes, 1);
      }

      const targetStep = steps.find((s) => s.table === pkCase.table);
      assert.ok(targetStep);
      pkCase.runMutation(driver.sqlite, targetStep);

      const beforeFeedbackCount = driver.sqlite.prepare("SELECT COUNT(*) AS c FROM feedback").get().c;
      const beforeAdminCount = driver.sqlite.prepare("SELECT COUNT(*) AS c FROM admin_users").get().c;

      let thrown = null;
      try {
        executeConditionalRecovery(driver, {
          beforeCounts: { admin_users: 0, site_settings: 0, site_content: 0, content_history: 0, feedback: 0 },
          beforeRows: { adminUsers: [], siteSettings: [], siteContent: [], contentHistory: [], feedback: [] },
          insertedStepRecords: steps,
        });
      } catch (err) {
        thrown = err;
      }

      assert.ok(thrown, `Mutasi PK pada ${pkCase.table} wajib menggagalkan recovery`);
      assert.match(thrown.message, /RECOVERY_CONFLICT_DETECTED/);
      assert.ok(
        Array.isArray(thrown.conflicts) &&
          thrown.conflicts.some((c) => c.table === pkCase.table && c.reason === "PRIMARY_KEY_CHANGED"),
        `Konflik harus melaporkan PRIMARY_KEY_CHANGED untuk ${pkCase.table}`
      );

      // Confirm ZERO rows were deleted when recovery aborted
      assert.equal(driver.sqlite.prepare("SELECT COUNT(*) AS c FROM feedback").get().c, beforeFeedbackCount);
      assert.equal(driver.sqlite.prepare("SELECT COUNT(*) AS c FROM admin_users").get().c, beforeAdminCount);
      driver.close();
    }

    // 2. Ambiguous replacement row (both PK and non-PK columns changed so row appears missing by PK/secondary lookup)
    {
      const dbPath = path.join(tmpDir, "ambiguous.sqlite");
      initEmptySqliteDb(dbPath);
      const bundle = createSampleValidBundle({ includeHistoryAndFeedback: true });
      bundle.content_history[0].changed_by = null;
      const validated = validateProductionMigrationBundle(bundle);
      const steps = buildOrderedExecutionSteps(validated);

      const driver = createLocalSqliteDriver(dbPath);
      for (const step of steps) {
        driver.execSqlStatement(step.sql);
      }

      // Mutate BOTH PK and all secondary lookup columns of feedback row
      driver.sqlite
        .prepare(
          `UPDATE feedback
           SET id = '99999999-9999-4999-8999-999999999999',
               message = 'Pesan diganti total sehingga tidak cocok fingerprint',
               created_at = '2099-12-31T23:59:59.000Z'
           WHERE id = '44444444-4444-4444-8444-444444444444'`
        )
        .run();

      let thrown = null;
      try {
        executeConditionalRecovery(driver, {
          beforeCounts: { admin_users: 0, site_settings: 0, site_content: 0, content_history: 0, feedback: 0 },
          beforeRows: { adminUsers: [], siteSettings: [], siteContent: [], contentHistory: [], feedback: [] },
          insertedStepRecords: steps,
        });
      } catch (err) {
        thrown = err;
      }

      assert.ok(thrown);
      assert.match(thrown.message, /RECOVERY_CONFLICT_DETECTED/);
      const countConflict = thrown.conflicts.find(
        (c) => c.table === "feedback" && c.reason === "TABLE_ROW_COUNT_MISMATCH"
      );
      assert.ok(countConflict);
      assert.equal(countConflict.expectedCount, 0);
      assert.equal(countConflict.actualCount, 1);
      // Confirm ZERO rows were deleted across all tables
      assert.equal(driver.sqlite.prepare("SELECT COUNT(*) AS c FROM admin_users").get().c, 1);
      assert.equal(driver.sqlite.prepare("SELECT COUNT(*) AS c FROM feedback").get().c, 1);
      driver.close();
    }

    // 3. Normal recovery when one inserted row was genuinely deleted beforehand -> documented alreadyAbsentCount & deletes remaining untouched rows cleanly
    {
      const dbPath = path.join(tmpDir, "genuinely-absent.sqlite");
      initEmptySqliteDb(dbPath);
      const validated = validateProductionMigrationBundle(
        createSampleValidBundle({ includeHistoryAndFeedback: true })
      );
      const steps = buildOrderedExecutionSteps(validated);

      const driver = createLocalSqliteDriver(dbPath);
      for (const step of steps) {
        driver.execSqlStatement(step.sql);
      }

      // Genuinely delete the feedback row before recovery runs
      driver.sqlite
        .prepare("DELETE FROM feedback WHERE id = '44444444-4444-4444-8444-444444444444'")
        .run();

      const recRes = executeConditionalRecovery(driver, {
        beforeCounts: { admin_users: 0, site_settings: 0, site_content: 0, content_history: 0, feedback: 0 },
        beforeRows: { adminUsers: [], siteSettings: [], siteContent: [], contentHistory: [], feedback: [] },
        insertedStepRecords: steps,
      });

      assert.equal(recRes.status, "RECOVERY_APPLIED");
      assert.equal(recRes.atomicTransaction, true);
      assert.equal(recRes.alreadyAbsentCount, 1);
      assert.deepEqual(recRes.absentStepIds, ["feedback:44444444-4444-4444-8444-444444444444"]);
      assert.equal(recRes.deletedCount, steps.length - 1);
      assert.equal(driver.sqlite.prepare("SELECT COUNT(*) AS c FROM admin_users").get().c, 0);
      assert.equal(driver.sqlite.prepare("SELECT COUNT(*) AS c FROM site_content").get().c, 0);
      driver.close();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Phase 16E.4.6 Row Count Hardening - Missing legacy + missing migrated row, extra rows, invalid beforeCounts, & exact expected count", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-p16e46-cnt-"));
  try {
    // 1. One migrated row missing AND one legacy row also missing -> actualCount < expectedCount -> REJECTED (0 deletions)
    {
      const dbPath = path.join(tmpDir, "double-missing.sqlite");
      initEmptySqliteDb(dbPath);
      const seed = new DatabaseSync(dbPath);
      seed
        .prepare(
          `INSERT INTO feedback (id, name, email, category, message, status)
           VALUES ('11111111-1111-4111-8111-111111111101', 'Legacy User', 'legacy@sch.id', 'saran', 'Masukan lama sebelum migrasi', 'dibaca')`
        )
        .run();
      seed.close();

      const validated = validateProductionMigrationBundle(
        createSampleValidBundle({ includeHistoryAndFeedback: true })
      );
      const steps = buildOrderedExecutionSteps(validated);
      const driver = createLocalSqliteDriver(dbPath);
      const beforeRows = captureAllTableRows(driver);
      for (const step of steps) {
        driver.execSqlStatement(step.sql);
      }

      // Remove BOTH the legacy feedback row AND the migrated feedback row
      driver.sqlite.prepare("DELETE FROM feedback").run();

      const beforeCounts = {
        admin_users: 0,
        site_settings: 0,
        site_content: 0,
        content_history: 0,
        feedback: 1,
      };
      let thrown = null;
      try {
        executeConditionalRecovery(driver, { beforeCounts, beforeRows, insertedStepRecords: steps });
      } catch (err) {
        thrown = err;
      }

      assert.ok(thrown);
      assert.match(thrown.message, /RECOVERY_CONFLICT_DETECTED/);
      const mismatch = thrown.conflicts.find(
        (c) => c.table === "feedback" && c.reason === "TABLE_ROW_COUNT_MISMATCH"
      );
      assert.ok(mismatch);
      assert.equal(mismatch.expectedCount, 1); // before(1) + inserted(1) - missingMigrated(1) = 1
      assert.equal(mismatch.actualCount, 0);

      // Zero rows deleted from any other table
      assert.equal(driver.sqlite.prepare("SELECT COUNT(*) AS c FROM admin_users").get().c, 1);
      assert.equal(driver.sqlite.prepare("SELECT COUNT(*) AS c FROM site_settings").get().c, 3);
      driver.close();
    }

    // 2. Actual row count greater than expected (concurrent extra row added) -> REJECTED (0 deletions)
    {
      const dbPath = path.join(tmpDir, "extra-row.sqlite");
      initEmptySqliteDb(dbPath);
      const seed = new DatabaseSync(dbPath);
      seed
        .prepare(
          `INSERT INTO feedback (id, name, email, category, message, status)
           VALUES ('11111111-1111-4111-8111-111111111102', 'Legacy', 'a@b.id', 'saran', 'Lama sebelum migrasi', 'baru')`
        )
        .run();
      seed.close();

      const validated = validateProductionMigrationBundle(
        createSampleValidBundle({ includeHistoryAndFeedback: true })
      );
      const steps = buildOrderedExecutionSteps(validated);
      const driver = createLocalSqliteDriver(dbPath);
      const beforeRows = captureAllTableRows(driver);
      for (const step of steps) {
        driver.execSqlStatement(step.sql);
      }

      // Concurrent new feedback row added after partial migration
      driver.sqlite
        .prepare(
          `INSERT INTO feedback (id, name, email, category, message, status)
           VALUES ('11111111-1111-4111-8111-111111111199', 'Visitor', 'v@b.id', 'bug', 'Masukan baru konkuren', 'baru')`
        )
        .run();

      const beforeCounts = {
        admin_users: 0,
        site_settings: 0,
        site_content: 0,
        content_history: 0,
        feedback: 1,
      };
      let thrown = null;
      try {
        executeConditionalRecovery(driver, { beforeCounts, beforeRows, insertedStepRecords: steps });
      } catch (err) {
        thrown = err;
      }

      assert.ok(thrown);
      assert.match(thrown.message, /RECOVERY_CONFLICT_DETECTED/);
      const mismatch = thrown.conflicts.find(
        (c) => c.table === "feedback" && c.reason === "TABLE_ROW_COUNT_MISMATCH"
      );
      assert.ok(mismatch);
      assert.equal(mismatch.expectedCount, 2); // before(1) + inserted(1) - missing(0)
      assert.equal(mismatch.actualCount, 3);
      assert.equal(driver.sqlite.prepare("SELECT COUNT(*) AS c FROM admin_users").get().c, 1);
      assert.equal(driver.sqlite.prepare("SELECT COUNT(*) AS c FROM feedback").get().c, 3);
      driver.close();
    }

    // 3. Invalid, incomplete, or missing ledger.beforeCounts -> fail-closed BEFORE any deletions
    {
      const dbPath = path.join(tmpDir, "invalid-beforecounts.sqlite");
      initEmptySqliteDb(dbPath);
      const validated = validateProductionMigrationBundle(
        createSampleValidBundle({ includeHistoryAndFeedback: true })
      );
      const steps = buildOrderedExecutionSteps(validated);
      const driver = createLocalSqliteDriver(dbPath);
      for (const step of steps) {
        driver.execSqlStatement(step.sql);
      }

      const invalidCases = [
        undefined,
        null,
        [],
        { admin_users: 0, site_settings: 0, site_content: 0, content_history: 0 }, // missing feedback
        { admin_users: -1, site_settings: 0, site_content: 0, content_history: 0, feedback: 0 },
        { admin_users: 1.5, site_settings: 0, site_content: 0, content_history: 0, feedback: 0 },
        { admin_users: "0", site_settings: 0, site_content: 0, content_history: 0, feedback: 0 },
        { admin_users: Number.NaN, site_settings: 0, site_content: 0, content_history: 0, feedback: 0 },
      ];

      for (const badCounts of invalidCases) {
        assert.throws(
          () =>
            executeConditionalRecovery(driver, {
              beforeCounts: badCounts,
              beforeRows: { adminUsers: [], siteSettings: [], siteContent: [], contentHistory: [], feedback: [] },
              insertedStepRecords: steps,
            }),
          /BEFORE_COUNTS_INVALID/
        );
        assert.equal(driver.sqlite.prepare("SELECT COUNT(*) AS c FROM admin_users").get().c, 1);
        assert.equal(driver.sqlite.prepare("SELECT COUNT(*) AS c FROM feedback").get().c, 1);
      }
      driver.close();
    }

    // 4. Exact expected count matches with 1 legacy row intact + 1 migrated row genuinely deleted -> PASS
    {
      const dbPath = path.join(tmpDir, "exact-expected.sqlite");
      initEmptySqliteDb(dbPath);
      const seed = new DatabaseSync(dbPath);
      seed
        .prepare(
          `INSERT INTO feedback (id, name, email, category, message, status)
           VALUES ('11111111-1111-4111-8111-111111111103', 'Legacy', 'a@b.id', 'saran', 'Lama tetap dipertahankan', 'dibaca')`
        )
        .run();
      seed.close();

      const validated = validateProductionMigrationBundle(
        createSampleValidBundle({ includeHistoryAndFeedback: true })
      );
      const steps = buildOrderedExecutionSteps(validated);
      const driver = createLocalSqliteDriver(dbPath);
      const beforeRows = captureAllTableRows(driver);
      for (const step of steps) {
        driver.execSqlStatement(step.sql);
      }

      // Genuinely delete ONLY the migrated feedback row while keeping legacy row intact
      driver.sqlite
        .prepare("DELETE FROM feedback WHERE id = '44444444-4444-4444-8444-444444444444'")
        .run();

      const recRes = executeConditionalRecovery(driver, {
        beforeCounts: {
          admin_users: 0,
          site_settings: 0,
          site_content: 0,
          content_history: 0,
          feedback: 1,
        },
        beforeRows,
        insertedStepRecords: steps,
      });

      assert.equal(recRes.status, "RECOVERY_APPLIED");
      assert.equal(recRes.alreadyAbsentCount, 1);
      assert.equal(recRes.deletedCount, steps.length - 1);
      assert.equal(driver.sqlite.prepare("SELECT COUNT(*) AS c FROM admin_users").get().c, 0);
      assert.equal(driver.sqlite.prepare("SELECT COUNT(*) AS c FROM feedback").get().c, 1);
      const remainingLegacy = driver.sqlite.prepare("SELECT id FROM feedback").get();
      assert.equal(remainingLegacy.id, "11111111-1111-4111-8111-111111111103");
      driver.close();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});


test("Phase 16E.4.6 R-03 Final - Legacy row replacement, single-column & PK protection across all 5 tables, corrupt snapshot fail-closed, & intact legacy recovery", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-p16e46-r03-final-"));
  try {
    function setupLegacyAndMigrated(dbName) {
      const dbPath = path.join(tmpDir, dbName);
      initEmptySqliteDb(dbPath);
      const seed = new DatabaseSync(dbPath);
      seed
        .prepare(
          `INSERT INTO admin_users (id, email, username, password_hash, password_salt, password_algo, role, is_active, must_reset_password, token_version, created_at, updated_at)
           VALUES ('00000000-0000-4000-8000-000000000010', 'legacy-admin@kronabel.my.id', 'legacy_admin', '!CF_ACCESS_MANAGED!', '!CF_ACCESS_MANAGED!', 'cf-access-rs256-v1', 'admin', 1, 0, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
        )
        .run();
      seed
        .prepare(
          `INSERT INTO site_settings (key, value, description, is_public, updated_at, updated_by)
           VALUES ('donation', '{"platform":"Saweria","url":"https://saweria.co/legacy"}', 'Donasi Lama', 1, '2026-01-01T00:00:00.000Z', NULL)`
        )
        .run();
      seed
        .prepare(
          `INSERT INTO site_content (key, page, section, title, content, status, updated_at, updated_by)
           VALUES ('home.legacy', 'beranda', 'legacy', 'Judul Lama', '{"text":"Konten lama"}', 'published', '2026-01-01T00:00:00.000Z', NULL)`
        )
        .run();
      seed
        .prepare(
          `INSERT INTO content_history (id, content_key, page, section, content, status, changed_by, created_at)
           VALUES ('00000000-0000-4000-8000-000000000020', 'home.legacy', 'beranda', 'legacy', '{"text":"Riwayat lama"}', 'published', NULL, '2026-01-01T00:00:00.000Z')`
        )
        .run();
      seed
        .prepare(
          `INSERT INTO feedback (id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at)
           VALUES ('00000000-0000-4000-8000-000000000030', 'Pengguna Lama', 'lama@sch.id', 'saran', 'Saran lama sebelum migrasi', 'dibaca', '1111111111111111111111111111111111111111111111111111111111111111', 'LegacyUA/1.0', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
        )
        .run();
      seed.close();

      const bundle = createSampleValidBundle({ includeHistoryAndFeedback: true });
      bundle.site_settings = bundle.site_settings.filter((s) => s.key === "general");
      const validated = validateProductionMigrationBundle(bundle);
      const steps = buildOrderedExecutionSteps(validated);

      const driver = createLocalSqliteDriver(dbPath);
      const beforeRows = captureAllTableRows(driver);
      const beforeCounts = {
        admin_users: beforeRows.adminUsers.length,
        site_settings: beforeRows.siteSettings.length,
        site_content: beforeRows.siteContent.length,
        content_history: beforeRows.contentHistory.length,
        feedback: beforeRows.feedback.length,
      };
      for (const step of steps) {
        assert.equal(driver.execSqlStatement(step.sql).changes, 1);
      }
      return { driver, steps, beforeRows, beforeCounts };
    }

    // 1. Legacy row deleted & replaced by another row (count unchanged) + migrated row absent -> MUST ABORT & preserve 0 deletions
    {
      const { driver, steps, beforeRows, beforeCounts } = setupLegacyAndMigrated("legacy-replaced.sqlite");
      driver.sqlite
        .prepare("DELETE FROM feedback WHERE id = '00000000-0000-4000-8000-000000000030'")
        .run();
      driver.sqlite
        .prepare(
          `INSERT INTO feedback (id, name, email, category, message, status, created_at, updated_at)
           VALUES ('00000000-0000-4000-8000-000000000999', 'Pengganti', 'new@sch.id', 'bug', 'Baris pengganti', 'baru', '2026-02-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z')`
        )
        .run();
      driver.sqlite
        .prepare("DELETE FROM feedback WHERE id = '44444444-4444-4444-8444-444444444444'")
        .run();

      const snapshotBeforeRecovery = captureAllTableRows(driver);
      let thrown = null;
      try {
        executeConditionalRecovery(driver, { beforeCounts, beforeRows, insertedStepRecords: steps });
      } catch (err) {
        thrown = err;
      }
      assert.ok(thrown);
      assert.match(thrown.message, /RECOVERY_CONFLICT_DETECTED/);
      assert.ok(
        thrown.conflicts.some(
          (c) => c.table === "feedback" && c.reason === "LEGACY_ROW_MISSING_OR_REPLACED"
        )
      );
      assert.deepEqual(captureAllTableRows(driver), snapshotBeforeRecovery);
      driver.close();
    }

    // 2. Single non-PK column change on legacy row across ALL 5 tables -> MUST ABORT with ZERO deletions
    {
      const { driver, steps, beforeRows, beforeCounts } = setupLegacyAndMigrated("legacy-col-mut.sqlite");
      const legacyColCases = [
        {
          table: "admin_users",
          col: "username",
          pkCol: "id",
          pkVal: "00000000-0000-4000-8000-000000000010",
          origVal: "legacy_admin",
          newVal: "legacy_admin_tampered",
        },
        {
          table: "site_settings",
          col: "description",
          pkCol: "key",
          pkVal: "donation",
          origVal: "Donasi Lama",
          newVal: "Donasi Diubah",
        },
        {
          table: "site_content",
          col: "title",
          pkCol: "key",
          pkVal: "home.legacy",
          origVal: "Judul Lama",
          newVal: "Judul Diubah",
        },
        {
          table: "content_history",
          col: "page",
          pkCol: "id",
          pkVal: "00000000-0000-4000-8000-000000000020",
          origVal: "beranda",
          newVal: "tentang",
        },
        {
          table: "feedback",
          col: "status",
          pkCol: "id",
          pkVal: "00000000-0000-4000-8000-000000000030",
          origVal: "dibaca",
          newVal: "selesai",
        },
      ];

      for (const tc of legacyColCases) {
        driver.sqlite
          .prepare(`UPDATE ${tc.table} SET ${tc.col} = ? WHERE ${tc.pkCol} = ?`)
          .run(tc.newVal, tc.pkVal);
        const snap = captureAllTableRows(driver);

        let thrown = null;
        try {
          executeConditionalRecovery(driver, { beforeCounts, beforeRows, insertedStepRecords: steps });
        } catch (err) {
          thrown = err;
        }
        assert.ok(thrown, `Mutasi kolom ${tc.table}.${tc.col} data lama wajib menggagalkan recovery`);
        assert.match(thrown.message, /RECOVERY_CONFLICT_DETECTED/);
        assert.ok(
          thrown.conflicts.some(
            (c) =>
              c.table === tc.table &&
              c.reason === "LEGACY_ROW_MODIFIED" &&
              Array.isArray(c.changedColumns) &&
              c.changedColumns.some((m) => m.column === tc.col)
          )
        );
        assert.deepEqual(captureAllTableRows(driver), snap);

        driver.sqlite
          .prepare(`UPDATE ${tc.table} SET ${tc.col} = ? WHERE ${tc.pkCol} = ?`)
          .run(tc.origVal, tc.pkVal);
      }
      driver.close();
    }

    // 3. Legacy PK mutation across ALL 5 tables -> MUST ABORT with LEGACY_PRIMARY_KEY_CHANGED & 0 deletions
    {
      const { driver, steps, beforeRows, beforeCounts } = setupLegacyAndMigrated("legacy-pk-mut.sqlite");
      const legacyPkCases = [
        {
          table: "admin_users",
          pkCol: "id",
          origPk: "00000000-0000-4000-8000-000000000010",
          newPk: "00000000-0000-4000-8000-000000000110",
        },
        {
          table: "site_settings",
          pkCol: "key",
          origPk: "donation",
          newPk: "release",
        },
        {
          table: "site_content",
          pkCol: "key",
          origPk: "home.legacy",
          newPk: "home.legacy.renamed",
        },
        {
          table: "content_history",
          pkCol: "id",
          origPk: "00000000-0000-4000-8000-000000000020",
          newPk: "00000000-0000-4000-8000-000000000120",
        },
        {
          table: "feedback",
          pkCol: "id",
          origPk: "00000000-0000-4000-8000-000000000030",
          newPk: "00000000-0000-4000-8000-000000000130",
        },
      ];

      for (const tc of legacyPkCases) {
        driver.sqlite
          .prepare(`UPDATE ${tc.table} SET ${tc.pkCol} = ? WHERE ${tc.pkCol} = ?`)
          .run(tc.newPk, tc.origPk);
        const snap = captureAllTableRows(driver);

        let thrown = null;
        try {
          executeConditionalRecovery(driver, { beforeCounts, beforeRows, insertedStepRecords: steps });
        } catch (err) {
          thrown = err;
        }
        assert.ok(thrown, `Mutasi PK data lama ${tc.table} wajib menggagalkan recovery`);
        assert.match(thrown.message, /RECOVERY_CONFLICT_DETECTED/);
        assert.ok(
          thrown.conflicts.some(
            (c) =>
              c.table === tc.table &&
              c.reason === "LEGACY_PRIMARY_KEY_CHANGED" &&
              c.actualPk === tc.newPk
          )
        );
        assert.deepEqual(captureAllTableRows(driver), snap);

        driver.sqlite
          .prepare(`UPDATE ${tc.table} SET ${tc.pkCol} = ? WHERE ${tc.pkCol} = ?`)
          .run(tc.origPk, tc.newPk);
      }
      driver.close();
    }

    // 4. Missing/invalid beforeRows or corrupt/incomplete/mismatched snapshot fails closed with 0 deletions
    {
      const { driver, steps, beforeRows, beforeCounts } = setupLegacyAndMigrated("legacy-bad-baseline.sqlite");
      const snapBefore = captureAllTableRows(driver);

      // (a) No beforeRows and no preSnapshot
      assert.throws(
        () => executeConditionalRecovery(driver, { beforeCounts, insertedStepRecords: steps }),
        /LEGACY_BASELINE_UNAVAILABLE_OR_INVALID/
      );

      // (b) Incomplete beforeRows (missing feedback array)
      assert.throws(
        () =>
          executeConditionalRecovery(driver, {
            beforeCounts,
            beforeRows: {
              adminUsers: beforeRows.adminUsers,
              siteSettings: beforeRows.siteSettings,
              siteContent: beforeRows.siteContent,
              contentHistory: beforeRows.contentHistory,
            },
            insertedStepRecords: steps,
          }),
        /LEGACY_BASELINE_UNAVAILABLE_OR_INVALID/
      );

      // (c) Incomplete JSON snapshot missing feedback key
      const badSnapPath = path.join(tmpDir, "incomplete-snap.json");
      const badSnapContent = JSON.stringify({
        admin_users: beforeRows.adminUsers,
        site_settings: beforeRows.siteSettings,
        site_content: beforeRows.siteContent,
        content_history: beforeRows.contentHistory,
      });
      fs.writeFileSync(badSnapPath, badSnapContent, "utf8");
      assert.throws(
        () =>
          executeConditionalRecovery(driver, {
            beforeCounts,
            preSnapshot: {
              path: badSnapPath,
              sha256: sha256Hex(badSnapContent),
              sizeBytes: Buffer.byteLength(badSnapContent, "utf8"),
            },
            insertedStepRecords: steps,
          }),
        /SNAPSHOT_INCOMPLETE_TABLES/
      );

      // (c2) JSON snapshot has all 5 table keys but invalid row structure (missing PK) -> SNAPSHOT_OR_BASELINE_INVALID
      const badRowSnapPath = path.join(tmpDir, "invalid-row-snap.json");
      const badRowSnapContent = JSON.stringify({
        admin_users: beforeRows.adminUsers,
        site_settings: beforeRows.siteSettings,
        site_content: beforeRows.siteContent,
        content_history: beforeRows.contentHistory,
        feedback: [{ email: "no-pk@sch.id" }],
      });
      fs.writeFileSync(badRowSnapPath, badRowSnapContent, "utf8");
      assert.throws(
        () =>
          executeConditionalRecovery(driver, {
            beforeCounts,
            preSnapshot: {
              path: badRowSnapPath,
              sha256: sha256Hex(badRowSnapContent),
              sizeBytes: Buffer.byteLength(badRowSnapContent, "utf8"),
            },
            insertedStepRecords: steps,
          }),
        /SNAPSHOT_OR_BASELINE_INVALID/
      );

      // (d) Valid JSON snapshot that diverges from beforeRows
      const goodSnapPath = path.join(tmpDir, "mismatched-snap.json");
      const goodSnapContent = JSON.stringify({
        admin_users: beforeRows.adminUsers,
        site_settings: beforeRows.siteSettings,
        site_content: beforeRows.siteContent,
        content_history: beforeRows.contentHistory,
        feedback: beforeRows.feedback,
      });
      fs.writeFileSync(goodSnapPath, goodSnapContent, "utf8");
      const alteredBeforeRows = { ...beforeRows, feedback: [] };
      assert.throws(
        () =>
          executeConditionalRecovery(driver, {
            beforeCounts,
            beforeRows: alteredBeforeRows,
            preSnapshot: {
              path: goodSnapPath,
              sha256: sha256Hex(goodSnapContent),
              sizeBytes: Buffer.byteLength(goodSnapContent, "utf8"),
            },
            insertedStepRecords: steps,
          }),
        /BASELINE_SNAPSHOT_DIVERGENCE/
      );

      // (e) Tampered snapshot checksum
      assert.throws(
        () =>
          executeConditionalRecovery(driver, {
            beforeCounts,
            beforeRows,
            preSnapshot: {
              path: goodSnapPath,
              sha256: "0".repeat(64),
              sizeBytes: Buffer.byteLength(goodSnapContent, "utf8"),
            },
            insertedStepRecords: steps,
          }),
        /SNAPSHOT_CHECKSUM_MISMATCH/
      );

      assert.deepEqual(captureAllTableRows(driver), snapBefore);
      driver.close();
    }

    // 5. Normal recovery succeeds when 1 migrated row is genuinely absent and ALL 5 legacy rows + preSnapshot are intact
    {
      const { driver, steps, beforeRows, beforeCounts } = setupLegacyAndMigrated("legacy-normal-recovery.sqlite");
      const snapPath = path.join(tmpDir, "valid-pre-snap.json");
      const snapJson = JSON.stringify({
        admin_users: beforeRows.adminUsers,
        site_settings: beforeRows.siteSettings,
        site_content: beforeRows.siteContent,
        content_history: beforeRows.contentHistory,
        feedback: beforeRows.feedback,
      });
      fs.writeFileSync(snapPath, snapJson, "utf8");

      // Genuinely delete the migrated feedback row while keeping all 5 legacy rows intact
      driver.sqlite
        .prepare("DELETE FROM feedback WHERE id = '44444444-4444-4444-8444-444444444444'")
        .run();

      const recRes = executeConditionalRecovery(driver, {
        beforeCounts,
        beforeRows,
        preSnapshot: {
          path: snapPath,
          sha256: sha256Hex(snapJson),
          sizeBytes: Buffer.byteLength(snapJson, "utf8"),
        },
        insertedStepRecords: steps,
      });

      assert.equal(recRes.status, "RECOVERY_APPLIED");
      assert.equal(recRes.atomicTransaction, true);
      assert.equal(recRes.alreadyAbsentCount, 1);
      assert.equal(recRes.deletedCount, steps.length - 1);
      assert.deepEqual(captureAllTableRows(driver), beforeRows);
      driver.close();
    }
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore transient Windows Defender/NTFS file lock during temp cleanup
    }
  }
});

test("Phase 16E.4.6 Part C - production-migration.ts checks all columns and reports UNIQUE/PK/metadata conflicts without mutating existing rows", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(
    fs.readFileSync(path.join(projectRoot, "d1/migrations/0001_kronabel_d1_init.sql"), "utf8")
  );

  // Seed existing rows colliding by PK, UNIQUE email, UNIQUE username, and metadata/non-content columns
  sqlite
    .prepare(
      `INSERT INTO admin_users (id, email, username, password_hash, password_salt, password_algo, role, is_active, must_reset_password, token_version, created_at, updated_at)
       VALUES ('11111111-1111-4111-8111-111111111001', 'pk-match@kronabel.my.id', 'pk_user', '!CF_ACCESS_MANAGED!', 'none', 'cloudflare-access-rs256', 'superadmin', 1, 0, 7, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
    )
    .run();
  sqlite
    .prepare(
      `INSERT INTO admin_users (id, email, username, password_hash, password_salt, password_algo, role, is_active, must_reset_password, token_version, created_at, updated_at)
       VALUES ('11111111-1111-4111-8111-111111111002', 'unique-email@kronabel.my.id', 'existing_other_uname', '!CF_ACCESS_MANAGED!', 'none', 'cloudflare-access-rs256', 'admin', 1, 0, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
    )
    .run();
  sqlite
    .prepare(
      `INSERT INTO admin_users (id, email, username, password_hash, password_salt, password_algo, role, is_active, must_reset_password, token_version, created_at, updated_at)
       VALUES ('11111111-1111-4111-8111-111111111003', 'existing-other@kronabel.my.id', 'shared_uname', '!CF_ACCESS_MANAGED!', 'none', 'cloudflare-access-rs256', 'editor', 1, 0, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
    )
    .run();
  sqlite
    .prepare(
      `INSERT INTO site_settings (key, value, description, is_public, updated_at, updated_by)
       VALUES ('general', '{"siteUrl": "https://kronabel.my.id", "brandName": "KRONABEL"}', 'Deskripsi Beda', 0, '2026-10-31T05:12:48.785Z', NULL)`
    )
    .run();
  sqlite
    .prepare(
      `INSERT INTO site_content (key, page, section, title, content, status, updated_at, updated_by)
       VALUES ('home.hero', 'beranda', 'hero', 'Judul Beda', '{"heading": "KRONABEL", "ctaDownloadText": "Unduh Gratis (v1.2.5)", "previewImage": "/images/screenshot_real_compact.png"}', 'published', '2026-10-31T05:12:48.785Z', NULL)`
    )
    .run();
  sqlite
    .prepare(
      `INSERT INTO content_history (id, content_key, page, section, content, status, changed_by, created_at)
       VALUES ('33333333-3333-4333-8333-333333333333', 'home.hero', 'tentang', 'hero', '{"previewImage": "/images/screenshot_real_compact.png", "heading": "KRONABEL"}', 'draft', NULL, '2026-10-31T07:00:00.000Z')`
    )
    .run();

  const bundle = createSampleValidBundle({ includeHistoryAndFeedback: true });
  bundle.admin_users = [
    {
      id: "11111111-1111-4111-8111-111111111001",
      email: "pk-match@kronabel.my.id",
      username: "pk_user",
      role: "superadmin",
      is_active: true,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "22222222-2222-4222-8222-222222222002",
      email: "unique-email@kronabel.my.id",
      username: "new_uname_2",
      role: "admin",
      is_active: true,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "22222222-2222-4222-8222-222222222003",
      email: "new-email-3@kronabel.my.id",
      username: "shared_uname",
      role: "editor",
      is_active: true,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    },
  ];
  bundle.content_history[0].changed_by = null;

  const wrap = (query, boundArgs = []) => ({
    bind: (...v) => wrap(query, v),
    first: async (c) => {
      const r = sqlite.prepare(query).get(...boundArgs) ?? null;
      return r ? (c ? (r[c] ?? null) : r) : null;
    },
    all: async () => ({ results: sqlite.prepare(query).all(...boundArgs), success: true, meta: {} }),
    run: async () => ({
      results: [],
      success: true,
      meta: { changes: Number(sqlite.prepare(query).run(...boundArgs).changes ?? 0) },
    }),
  });

  const validated = validateProductionMigrationBundle(bundle);
  const execOut = await executeProductionBundleOnD1(
    {
      prepare: (q) => wrap(q),
      batch: async (stmts) => Promise.all(stmts.map((s) => s.run())),
    },
    validated
  );

  // Existing rows must NOT be mutated silently
  assert.equal(
    sqlite.prepare("SELECT token_version FROM admin_users WHERE id = '11111111-1111-4111-8111-111111111001'").get().token_version,
    7
  );
  assert.equal(sqlite.prepare("SELECT description FROM site_settings WHERE key = 'general'").get().description, "Deskripsi Beda");
  assert.equal(sqlite.prepare("SELECT title FROM site_content WHERE key = 'home.hero'").get().title, "Judul Beda");
  assert.equal(sqlite.prepare("SELECT status FROM content_history WHERE id = '33333333-3333-4333-8333-333333333333'").get().status, "draft");
  sqlite.close();

  const pkAdmin = execOut.skippedConflicts.find(
    (c) => c.table === "admin_users" && c.identifier === "11111111-1111-4111-8111-111111111001"
  );
  assert.ok(pkAdmin);
  assert.equal(pkAdmin.conflictType, "PRIMARY_KEY");
  assert.equal(pkAdmin.existingMatchesBundle, false);
  assert.deepEqual(pkAdmin.differingColumns, ["token_version"]);

  const emailAdmin = execOut.skippedConflicts.find(
    (c) => c.table === "admin_users" && c.identifier === "22222222-2222-4222-8222-222222222002"
  );
  assert.ok(emailAdmin);
  assert.equal(emailAdmin.conflictType, "UNIQUE_EMAIL");
  assert.equal(emailAdmin.existingMatchesBundle, false);
  assert.ok(emailAdmin.differingColumns.includes("id"));

  const unameAdmin = execOut.skippedConflicts.find(
    (c) => c.table === "admin_users" && c.identifier === "22222222-2222-4222-8222-222222222003"
  );
  assert.ok(unameAdmin);
  assert.equal(unameAdmin.conflictType, "UNIQUE_USERNAME");
  assert.equal(unameAdmin.existingMatchesBundle, false);
  assert.ok(unameAdmin.differingColumns.includes("email"));

  const genConflict = execOut.skippedConflicts.find(
    (c) => c.table === "site_settings" && c.identifier === "general"
  );
  assert.ok(genConflict);
  assert.equal(genConflict.existingMatchesBundle, false);
  assert.deepEqual(genConflict.differingColumns, ["description", "is_public"]);

  const heroConflict = execOut.skippedConflicts.find(
    (c) => c.table === "site_content" && c.identifier === "home.hero"
  );
  assert.ok(heroConflict);
  assert.equal(heroConflict.existingMatchesBundle, false);
  assert.deepEqual(heroConflict.differingColumns, ["title"]);

  const histConflict = execOut.skippedConflicts.find(
    (c) => c.table === "content_history" && c.identifier === "33333333-3333-4333-8333-333333333333"
  );
  assert.ok(histConflict);
  assert.equal(histConflict.existingMatchesBundle, false);
  assert.deepEqual(histConflict.differingColumns, ["page", "status"]);
});


test("Phase 16E.4.6 Baseline Validation Final Fix - R-03A/R-03B strict column validation, deep snapshot comparison, & row-order independence", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-p16e46-baseline-fix-"));
  try {
    function setupSeededWithTwoRows(dbName) {
      const dbPath = path.join(tmpDir, dbName);
      initEmptySqliteDb(dbPath);
      const seed = new DatabaseSync(dbPath);
      seed
        .prepare(
          `INSERT INTO admin_users (id, email, username, password_hash, password_salt, password_algo, role, is_active, must_reset_password, token_version, last_login_at, created_at, updated_at)
           VALUES ('00000000-0000-4000-8000-000000000011', 'legacy1@kronabel.my.id', 'legacy_one', '!CF_ACCESS_MANAGED!', 'none', 'cloudflare-access-rs256', 'admin', 1, 0, 1, NULL, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
        )
        .run();
      seed
        .prepare(
          `INSERT INTO site_settings (key, value, description, is_public, updated_at, updated_by)
           VALUES ('donation', '{"platform":"Saweria","url":"https://saweria.co/legacy"}', 'Donasi', 1, '2026-01-01T00:00:00.000Z', NULL)`
        )
        .run();
      seed
        .prepare(
          `INSERT INTO site_content (key, page, section, title, content, status, updated_at, updated_by)
           VALUES ('home.legacy_a', 'beranda', 'legacy', NULL, '{"text":"A"}', 'published', '2026-01-01T00:00:00.000Z', NULL)`
        )
        .run();
      seed
        .prepare(
          `INSERT INTO site_content (key, page, section, title, content, status, updated_at, updated_by)
           VALUES ('home.legacy_b', 'beranda', 'legacy', 'B', '{"text":"B"}', 'published', '2026-01-01T00:00:00.000Z', NULL)`
        )
        .run();
      seed
        .prepare(
          `INSERT INTO content_history (id, content_key, page, section, content, status, changed_by, created_at)
           VALUES ('00000000-0000-4000-8000-000000000021', 'home.legacy_a', 'beranda', 'legacy', '{"text":"H1"}', 'published', NULL, '2026-01-01T00:00:00.000Z')`
        )
        .run();
      seed
        .prepare(
          `INSERT INTO feedback (id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at)
           VALUES ('00000000-0000-4000-8000-000000000031', 'U1', 'u1@sch.id', 'saran', 'Pesan lama satu', 'dibaca', NULL, 'UA/1', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
        )
        .run();
      seed
        .prepare(
          `INSERT INTO feedback (id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at)
           VALUES ('00000000-0000-4000-8000-000000000032', 'U2', 'u2@sch.id', 'bug', 'Pesan lama dua', 'baru', 'abcd', NULL, '2026-01-02T00:00:00.000Z', '2026-01-02T00:00:00.000Z')`
        )
        .run();
      seed.close();

      const bundle = createSampleValidBundle({ includeHistoryAndFeedback: true });
      bundle.site_settings = bundle.site_settings.filter((s) => s.key === "general");
      const validated = validateProductionMigrationBundle(bundle);
      const steps = buildOrderedExecutionSteps(validated);

      const driver = createLocalSqliteDriver(dbPath);
      const beforeRows = captureAllTableRows(driver);
      const beforeCounts = {
        admin_users: beforeRows.adminUsers.length,
        site_settings: beforeRows.siteSettings.length,
        site_content: beforeRows.siteContent.length,
        content_history: beforeRows.contentHistory.length,
        feedback: beforeRows.feedback.length,
      };
      for (const step of steps) {
        assert.equal(driver.execSqlStatement(step.sql).changes, 1);
      }
      return { driver, steps, beforeRows, beforeCounts };
    }

    function writeSnapFile(name, obj) {
      const p = path.join(tmpDir, name);
      const txt = JSON.stringify(obj);
      fs.writeFileSync(p, txt, "utf8");
      return { path: p, sha256: sha256Hex(txt), sizeBytes: Buffer.byteLength(txt, "utf8") };
    }

    function toSnakeSnapshot(beforeRows) {
      return {
        admin_users: structuredClone(beforeRows.adminUsers),
        site_settings: structuredClone(beforeRows.siteSettings),
        site_content: structuredClone(beforeRows.siteContent),
        content_history: structuredClone(beforeRows.contentHistory),
        feedback: structuredClone(beforeRows.feedback),
      };
    }

    // 1. Same row counts in snapshot & beforeRows, but 1 column value differs (including null vs "" and 0 vs 1) -> BASELINE_SNAPSHOT_DIVERGENCE & 0 deletions
    {
      const { driver, steps, beforeRows, beforeCounts } = setupSeededWithTwoRows("diverge-value.sqlite");
      const liveSnapBefore = captureAllTableRows(driver);

      // (a) Different string column value in feedback.message
      const snapDiffText = toSnakeSnapshot(beforeRows);
      snapDiffText.feedback[0].message = "Pesan lama satu (dimodifikasi di snapshot)";
      assert.throws(
        () =>
          executeConditionalRecovery(driver, {
            beforeCounts,
            beforeRows,
            preSnapshot: writeSnapFile("snap-diff-text.json", snapDiffText),
            insertedStepRecords: steps,
          }),
        /BASELINE_SNAPSHOT_DIVERGENCE/
      );

      // (b) Meaningful null vs "" distinction on nullable column admin_users.last_login_at
      const snapNullVsEmpty = toSnakeSnapshot(beforeRows);
      snapNullVsEmpty.admin_users[0].last_login_at = "";
      assert.throws(
        () =>
          executeConditionalRecovery(driver, {
            beforeCounts,
            beforeRows,
            preSnapshot: writeSnapFile("snap-null-empty.json", snapNullVsEmpty),
            insertedStepRecords: steps,
          }),
        /BASELINE_SNAPSHOT_DIVERGENCE/
      );

      // (c) Different integer column site_settings.is_public (1 vs 0)
      const snapDiffInt = toSnakeSnapshot(beforeRows);
      snapDiffInt.site_settings[0].is_public = 0;
      assert.throws(
        () =>
          executeConditionalRecovery(driver, {
            beforeCounts,
            beforeRows,
            preSnapshot: writeSnapFile("snap-diff-int.json", snapDiffInt),
            insertedStepRecords: steps,
          }),
        /BASELINE_SNAPSHOT_DIVERGENCE/
      );

      assert.deepEqual(captureAllTableRows(driver), liveSnapBefore);
      driver.close();
    }

    // 2. Same row counts in snapshot & beforeRows, but PK differs -> BASELINE_SNAPSHOT_DIVERGENCE & 0 deletions
    {
      const { driver, steps, beforeRows, beforeCounts } = setupSeededWithTwoRows("diverge-pk.sqlite");
      const liveSnapBefore = captureAllTableRows(driver);

      const snapDiffPk = toSnakeSnapshot(beforeRows);
      snapDiffPk.feedback[0].id = "00000000-0000-4000-8000-000000009999";
      assert.throws(
        () =>
          executeConditionalRecovery(driver, {
            beforeCounts,
            beforeRows,
            preSnapshot: writeSnapFile("snap-diff-pk.json", snapDiffPk),
            insertedStepRecords: steps,
          }),
        /BASELINE_SNAPSHOT_DIVERGENCE/
      );

      assert.deepEqual(captureAllTableRows(driver), liveSnapBefore);
      driver.close();
    }

    // 3. Baseline missing 1 non-PK column on EACH of the 5 tables -> rejected & 0 deletions
    {
      const { driver, steps, beforeRows, beforeCounts } = setupSeededWithTwoRows("missing-col.sqlite");
      const liveSnapBefore = captureAllTableRows(driver);

      const missingColCases = [
        { listKey: "adminUsers", snakeKey: "admin_users", dropCol: "last_login_at" },
        { listKey: "siteSettings", snakeKey: "site_settings", dropCol: "updated_by" },
        { listKey: "siteContent", snakeKey: "site_content", dropCol: "title" },
        { listKey: "contentHistory", snakeKey: "content_history", dropCol: "changed_by" },
        { listKey: "feedback", snakeKey: "feedback", dropCol: "ip_hash" },
      ];

      for (const tc of missingColCases) {
        const badBefore = structuredClone(beforeRows);
        delete badBefore[tc.listKey][0][tc.dropCol];
        assert.equal(normalizeBaselineRowsObject(badBefore, false), null);
        assert.throws(
          () =>
            executeConditionalRecovery(driver, {
              beforeCounts,
              beforeRows: badBefore,
              insertedStepRecords: steps,
            }),
          /LEGACY_BASELINE_UNAVAILABLE_OR_INVALID/
        );

        const badSnap = toSnakeSnapshot(beforeRows);
        delete badSnap[tc.snakeKey][0][tc.dropCol];
        assert.equal(normalizeBaselineRowsObject(badSnap, true), null);
        assert.throws(
          () =>
            executeConditionalRecovery(driver, {
              beforeCounts,
              preSnapshot: writeSnapFile(`snap-missing-${tc.snakeKey}.json`, badSnap),
              insertedStepRecords: steps,
            }),
          /SNAPSHOT_OR_BASELINE_INVALID/
        );
      }

      assert.deepEqual(captureAllTableRows(driver), liveSnapBefore);
      driver.close();
    }

    // 4. Baseline contains extra column or invalid cell/row structure -> rejected & 0 deletions
    {
      const { driver, steps, beforeRows, beforeCounts } = setupSeededWithTwoRows("extra-bad-shape.sqlite");
      const liveSnapBefore = captureAllTableRows(driver);

      // (a) Extra column on a row
      const extraColBefore = structuredClone(beforeRows);
      extraColBefore.feedback[0].extra_col = "unexpected";
      assert.equal(normalizeBaselineRowsObject(extraColBefore, false), null);
      assert.throws(
        () =>
          executeConditionalRecovery(driver, {
            beforeCounts,
            beforeRows: extraColBefore,
            insertedStepRecords: steps,
          }),
        /LEGACY_BASELINE_UNAVAILABLE_OR_INVALID/
      );

      // (b) Extra top-level property on beforeRows
      const extraTopBefore = { ...structuredClone(beforeRows), adminSessions: [] };
      assert.equal(normalizeBaselineRowsObject(extraTopBefore, false), null);

      // (c) Wrong cell data type (string "1" for INTEGER column is_active; boolean true; null on NOT NULL field; duplicate PK)
      const strIntBefore = structuredClone(beforeRows);
      strIntBefore.adminUsers[0].is_active = "1";
      assert.equal(normalizeBaselineRowsObject(strIntBefore, false), null);

      const boolIntBefore = structuredClone(beforeRows);
      boolIntBefore.siteSettings[0].is_public = true;
      assert.equal(normalizeBaselineRowsObject(boolIntBefore, false), null);

      const nullRequiredBefore = structuredClone(beforeRows);
      nullRequiredBefore.feedback[0].message = null;
      assert.equal(normalizeBaselineRowsObject(nullRequiredBefore, false), null);

      const dupPkBefore = structuredClone(beforeRows);
      dupPkBefore.feedback.push({ ...dupPkBefore.feedback[0] });
      assert.equal(normalizeBaselineRowsObject(dupPkBefore, false), null);

      assert.throws(
        () =>
          executeConditionalRecovery(driver, {
            beforeCounts,
            beforeRows: strIntBefore,
            insertedStepRecords: steps,
          }),
        /LEGACY_BASELINE_UNAVAILABLE_OR_INVALID/
      );

      assert.deepEqual(captureAllTableRows(driver), liveSnapBefore);
      driver.close();
    }

    // 5. Complete valid baseline & identical JSON snapshot (with reversed row order) succeed cleanly in normal recovery
    {
      const { driver, steps, beforeRows, beforeCounts } = setupSeededWithTwoRows("valid-reordered-snap.sqlite");
      const reorderedSnap = toSnakeSnapshot(beforeRows);
      reorderedSnap.site_content.reverse();
      reorderedSnap.feedback.reverse();

      const snapMeta = writeSnapFile("snap-reordered-valid.json", reorderedSnap);
      const validatedBaseline = resolveValidatedLegacyBaseline({
        beforeCounts,
        beforeRows,
        preSnapshot: snapMeta,
      });
      assert.equal(validatedBaseline.baseline.feedback.length, 2);

      // Genuinely delete migrated feedback row beforehand
      driver.sqlite
        .prepare("DELETE FROM feedback WHERE id = '44444444-4444-4444-8444-444444444444'")
        .run();

      const recRes = executeConditionalRecovery(driver, {
        beforeCounts,
        beforeRows,
        preSnapshot: snapMeta,
        insertedStepRecords: steps,
      });

      assert.equal(recRes.status, "RECOVERY_APPLIED");
      assert.equal(recRes.atomicTransaction, true);
      assert.equal(recRes.alreadyAbsentCount, 1);
      assert.equal(recRes.deletedCount, steps.length - 1);
      assert.deepEqual(captureAllTableRows(driver), beforeRows);
      driver.close();
    }
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore transient Windows NTFS lock
    }
  }
});


test("Phase 16E.4.7 Part A - Post-INSERT verification failure preserves ledger & report write failure refuses success status", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-p16e47-parta-"));
  try {
    // 1. Error during post-INSERT verification MUST persist ledger with POST_EXECUTION_VERIFICATION_FAILED & full insertedStepRecords
    {
      const dbPath = path.join(tmpDir, "post-verify-fail.sqlite");
      initEmptySqliteDb(dbPath);
      const { bundlePath, manifestPath } = writeBundleWithManifest(
        path.join(tmpDir, "pkg1"),
        createSampleValidBundle({ includeHistoryAndFeedback: true })
      );
      const realDriver = createLocalSqliteDriver(dbPath);
      const ledgerPath = path.join(tmpDir, "restricted1", "ledger.json");

      let inVerification = false;
      const failAfterInsertDriver = {
        kind: "local-sqlite",
        atomicTransactionGuaranteed: false,
        supportsAtomicTransaction: true,
        snapshotExtension: ".json",
        verifyWriteFreeze: (wf) => realDriver.verifyWriteFreeze(wf),
        runInTransaction: (fn) => realDriver.runInTransaction(fn),
        exportSnapshot: (out) => realDriver.exportSnapshot(out),
        execSqlStatement(sql) {
          const res = realDriver.execSqlStatement(sql);
          inVerification = true; // Next queryJson after INSERTs simulates verification failure after last step
          return res;
        },
        queryJson(sql) {
          if (inVerification && String(sql).includes("PRAGMA foreign_key_check")) {
            throw new Error("SIMULATED_CONNECTION_RESET_DURING_VERIFICATION");
          }
          return realDriver.queryJson(sql);
        },
      };

      let thrown = null;
      try {
        await runProductionMigrationExecutor(
          {
            input: bundlePath,
            manifest: manifestPath,
            expectedSha256: "",
            target: "local-sqlite",
            env: "",
            db: "local-post-verify-fail",
            mode: "execute",
            writeFreeze: createTestWriteFreeze("local-post-verify-fail"),
            sqliteFile: dbPath,
            snapshotOut: path.join(tmpDir, "restricted1", "snap.json"),
            ledgerOut: ledgerPath,
            reportOut: "",
            wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
            allowDetachedManifest: false,
          },
          { driverOverride: failAfterInsertDriver }
        );
      } catch (err) {
        thrown = err;
      } finally {
        realDriver.close();
      }

      assert.ok(thrown);
      assert.equal(thrown.status, "POST_EXECUTION_VERIFICATION_FAILED");
      assert.match(thrown.message, /POST_EXECUTION_VERIFICATION_FAILED/);
      assert.ok(fs.existsSync(ledgerPath), "Ledger pemulihan wajib tersimpan walau verifikasi pasca-INSERT gagal");
      const savedLedger = JSON.parse(fs.readFileSync(ledgerPath, "utf8"));
      assert.equal(savedLedger.status, "POST_EXECUTION_VERIFICATION_FAILED");
      assert.equal(savedLedger.completedStepCount, savedLedger.totalPlannedSteps);
      assert.equal(savedLedger.insertedStepRecords.length, savedLedger.totalPlannedSteps);
      assert.ok(savedLedger.recoverySql.includes("DELETE FROM"));
    }

    // 2. Failure saving --report-out MUST NOT return EXECUTE_PASS & keeps ledger safely persisted
    {
      const dbPath = path.join(tmpDir, "report-fail.sqlite");
      initEmptySqliteDb(dbPath);
      const { bundlePath, manifestPath } = writeBundleWithManifest(
        path.join(tmpDir, "pkg2"),
        createSampleValidBundle()
      );
      const driver = createLocalSqliteDriver(dbPath);
      const ledgerPath = path.join(tmpDir, "restricted2", "ledger.json");
      const blockingFile = path.join(tmpDir, "not-a-dir");
      fs.writeFileSync(blockingFile, "existing-file", "utf8");
      const impossibleReportOut = path.join(blockingFile, "audit_report.json");

      let thrown = null;
      try {
        await runProductionMigrationExecutor(
          {
            input: bundlePath,
            manifest: manifestPath,
            expectedSha256: "",
            target: "local-sqlite",
            env: "",
            db: "local-report-fail",
            mode: "execute",
            writeFreeze: createTestWriteFreeze("local-report-fail"),
            sqliteFile: dbPath,
            snapshotOut: path.join(tmpDir, "restricted2", "snap.json"),
            ledgerOut: ledgerPath,
            reportOut: impossibleReportOut,
            wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
            allowDetachedManifest: false,
          },
          { driverOverride: driver }
        );
      } catch (err) {
        thrown = err;
      } finally {
        driver.close();
      }

      assert.ok(thrown);
      assert.equal(thrown.status, "POST_EXECUTION_REPORT_WRITE_FAILED");
      assert.match(thrown.message, /POST_EXECUTION_REPORT_WRITE_FAILED/);
      assert.ok(fs.existsSync(ledgerPath), "Ledger pemulihan wajib tetap ada saat penyimpanan report gagal");
    }

    // 3. Existing ledger path refused before INSERTs
    {
      const dbPath = path.join(tmpDir, "ledger-exists.sqlite");
      initEmptySqliteDb(dbPath);
      const { bundlePath, manifestPath } = writeBundleWithManifest(
        path.join(tmpDir, "pkg3"),
        createSampleValidBundle()
      );
      const driver = createLocalSqliteDriver(dbPath);
      const existingLedger = path.join(tmpDir, "existing_ledger.json");
      fs.writeFileSync(existingLedger, "{\"keep\":true}\n", "utf8");
      try {
        await assert.rejects(
          runProductionMigrationExecutor(
            {
              input: bundlePath,
              manifest: manifestPath,
              expectedSha256: "",
              target: "local-sqlite",
              env: "",
              db: "local-ledger-exists",
              mode: "execute",
              writeFreeze: createTestWriteFreeze("local-ledger-exists"),
              sqliteFile: dbPath,
              snapshotOut: path.join(tmpDir, "snap3.json"),
              ledgerOut: existingLedger,
              reportOut: "",
              wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
              allowDetachedManifest: false,
            },
            { driverOverride: driver }
          ),
          /LEDGER_ALREADY_EXISTS/
        );
        assert.equal(driver.sqlite.prepare("SELECT COUNT(*) AS c FROM admin_users").get().c, 0);
      } finally {
        driver.close();
      }
    }
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore Windows NTFS lock
    }
  }
});

test("Phase 16E.4.7 Part B - Audit report and CLI stdout redact beforeRows, hashes, emails, and feedback messages while keeping separated restricted ledger", async () => {
  const { execFileSync } = await import("node:child_process");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-p16e47-partb-"));
  try {
    const dbPath = path.join(tmpDir, "sensitive.sqlite");
    initEmptySqliteDb(dbPath);
    const seed = new DatabaseSync(dbPath);
    seed
      .prepare(
        `INSERT INTO admin_users (id, email, username, password_hash, password_salt, password_algo, role, is_active)
         VALUES ('00000000-0000-4000-8000-000000000077', 'legacy-secret@kronabel.my.id', 'legacy_user', '$pbkdf2$SECRET_HASH_12345', 'SECRET_SALT_XYZ', 'pbkdf2', 'editor', 1)`
      )
      .run();
    seed
      .prepare(
        `INSERT INTO feedback (id, name, email, category, message, status, ip_hash, user_agent)
         VALUES ('00000000-0000-4000-8000-000000000088', 'Pelapor Rahasia', 'pelapor-pii@sekolah.sch.id', 'bug', 'ISI_FEEDBACK_SENSITIF_P16E47', 'baru', 'deadbeef1234', 'PrivateUA/9.9')`
      )
      .run();
    seed.close();

    const { bundlePath, manifestPath } = writeBundleWithManifest(
      path.join(tmpDir, "pkg"),
      createSampleValidBundle({ includeHistoryAndFeedback: true })
    );
    const wfPath = path.join(tmpDir, "write_freeze.json");
    fs.writeFileSync(wfPath, JSON.stringify(createTestWriteFreeze("local-sensitive")), "utf8");
    const restrictedDir = path.join(tmpDir, "restricted_recovery_only");
    const reportOut = path.join(tmpDir, "audit_summary.json");

    const stdout = execFileSync(
      process.execPath,
      [
        path.join(projectRoot, "scripts/migrate-production-d1.mjs"),
        "--input",
        bundlePath,
        "--manifest",
        manifestPath,
        "--target",
        "local-sqlite",
        "--db",
        "local-sensitive",
        "--mode",
        "execute",
        "--sqlite-file",
        dbPath,
        "--write-freeze-proof",
        wfPath,
        "--artifact-dir",
        restrictedDir,
        "--report-out",
        reportOut,
        "--wrangler-config",
        UNROUTED_TEST_WRANGLER_PATH,
      ],
      { cwd: projectRoot, encoding: "utf8" }
    );

    const parsedOut = JSON.parse(stdout);
    assert.equal(parsedOut.status, "EXECUTE_PASS");
    assert.equal(parsedOut.beforeRows, undefined);
    assert.equal(parsedOut.insertedStepRecords, undefined);
    assert.equal(parsedOut.recoveryRollbackSql, undefined);
    assert.ok(parsedOut.ledgerPath.startsWith(restrictedDir));
    assert.ok(parsedOut.preSnapshot.path.startsWith(restrictedDir));
    assert.equal(parsedOut.preSnapshot.restrictedArtifact, true);

    const auditText = fs.readFileSync(reportOut, "utf8");
    for (const leakedTarget of [
      stdout,
      auditText,
    ]) {
      assert.ok(!leakedTarget.includes("beforeRows"));
      assert.ok(!leakedTarget.includes("SECRET_HASH_12345"));
      assert.ok(!leakedTarget.includes("SECRET_SALT_XYZ"));
      assert.ok(!leakedTarget.includes("legacy-secret@kronabel.my.id"));
      assert.ok(!leakedTarget.includes("pelapor-pii@sekolah.sch.id"));
      assert.ok(!leakedTarget.includes("ISI_FEEDBACK_SENSITIF_P16E47"));
      assert.ok(!leakedTarget.includes("superadmin-fixture@kronabel-test.invalid"));
      assert.ok(!leakedTarget.includes("DELETE FROM "));
    }

    // Source snapshot and restricted recovery ledger exist intact inside restricted dir
    assert.ok(fs.existsSync(parsedOut.preSnapshot.path));
    assert.ok(fs.existsSync(parsedOut.ledgerPath));
    const ledger = JSON.parse(fs.readFileSync(parsedOut.ledgerPath, "utf8"));
    assert.equal(ledger.beforeRows.feedback.length, 1);
    assert.equal(ledger.insertedStepRecords.length, parsedOut.completedStepCount);
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore Windows NTFS lock
    }
  }
});

test("Phase 16E.4.7 Part C - Unverified write-freeze & inconsistent snapshot/concurrent state fail closed before INSERT / pass guard", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-p16e47-partc-"));
  try {
    const { bundlePath, manifestPath } = writeBundleWithManifest(
      path.join(tmpDir, "pkg"),
      createSampleValidBundle()
    );

    // 1. Missing, disabled, expired, wrong-DB, unsafe remote mechanism, or driver-rejected write-freeze MUST fail BEFORE snapshot/INSERT
    const badWriteFreezeCases = [
      { name: "missing", wf: null, expectErr: /WRITE_FREEZE_REQUIRED/ },
      { name: "disabled", wf: { ...createTestWriteFreeze("local-wf"), enabled: false }, expectErr: /WRITE_FREEZE_NOT_ENABLED/ },
      {
        name: "expired",
        wf: {
          ...createTestWriteFreeze("local-wf"),
          verifiedAt: new Date(Date.now() - 120_000).toISOString(),
          expiresAt: new Date(Date.now() - 1_000).toISOString(),
        },
        expectErr: /WRITE_FREEZE_EXPIRED/,
      },
      {
        name: "target-mismatch",
        wf: createTestWriteFreeze("other-db"),
        expectErr: /WRITE_FREEZE_TARGET_MISMATCH/,
      },
    ];

    for (const tc of badWriteFreezeCases) {
      const dbPath = path.join(tmpDir, `wf-${tc.name}.sqlite`);
      initEmptySqliteDb(dbPath);
      const driver = createLocalSqliteDriver(dbPath);
      let snapCalled = false;
      const guardedDriver = {
        ...driver,
        exportSnapshot(out) {
          snapCalled = true;
          return driver.exportSnapshot(out);
        },
      };
      await assert.rejects(
        runProductionMigrationExecutor(
          {
            input: bundlePath,
            manifest: manifestPath,
            expectedSha256: "",
            target: "local-sqlite",
            env: "",
            db: "local-wf",
            mode: "execute",
            writeFreeze: tc.wf,
            sqliteFile: dbPath,
            snapshotOut: path.join(tmpDir, `snap-${tc.name}.json`),
            ledgerOut: path.join(tmpDir, `ledger-${tc.name}.json`),
            reportOut: "",
            wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
            allowDetachedManifest: false,
          },
          { driverOverride: guardedDriver }
        ),
        tc.expectErr
      );
      assert.equal(snapCalled, false, `${tc.name} harus gagal sebelum exportSnapshot & INSERT`);
      assert.equal(driver.sqlite.prepare("SELECT COUNT(*) AS c FROM admin_users").get().c, 0);
      driver.close();
    }

    // 2. Driver rejecting write-freeze verification rejects BEFORE any INSERT
    {
      const dbPath = path.join(tmpDir, "wf-driver-reject.sqlite");
      initEmptySqliteDb(dbPath);
      const driver = createLocalSqliteDriver(dbPath);
      await assert.rejects(
        runProductionMigrationExecutor(
          {
            input: bundlePath,
            manifest: manifestPath,
            expectedSha256: "",
            target: "local-sqlite",
            env: "",
            db: "local-wf-reject",
            mode: "execute",
            writeFreeze: createTestWriteFreeze("local-wf-reject"),
            sqliteFile: dbPath,
            snapshotOut: path.join(tmpDir, "snap-reject.json"),
            ledgerOut: path.join(tmpDir, "ledger-reject.json"),
            reportOut: "",
            wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
            allowDetachedManifest: false,
          },
          {
            driverOverride: {
              ...driver,
              verifyWriteFreeze: () => ({ verified: false, reason: "maintenance lock unavailable" }),
            },
          }
        ),
        /WRITE_FREEZE_UNVERIFIED_ON_TARGET/
      );
      driver.close();
    }

    // 3. Inconsistent non-atomic snapshot vs beforeRows aborts BEFORE INSERT #1
    {
      const dbPath = path.join(tmpDir, "wf-inconsistent-snap.sqlite");
      initEmptySqliteDb(dbPath);
      const driver = createLocalSqliteDriver(dbPath);
      let execCalled = false;
      const racingDriver = {
        kind: "non-atomic-mock",
        supportsAtomicTransaction: false,
        snapshotExtension: ".json",
        verifyWriteFreeze: () => ({ verified: true }),
        exportSnapshot(outPath) {
          return driver.exportSnapshot(outPath);
        },
        queryJson(sql) {
          // Mutate DB right after exportSnapshot so beforeRows diverges from snapshot
          if (String(sql).includes("FROM admin_users ORDER BY")) {
            driver.sqlite
              .prepare(
                `INSERT INTO feedback (id, name, email, category, message, status)
                 VALUES ('00000000-0000-4000-8000-000000000555', 'Race', 'r@r.id', 'bug', 'Concurrent write!', 'baru')`
              )
              .run();
          }
          return driver.queryJson(sql);
        },
        execSqlStatement() {
          execCalled = true;
          return { changes: 0 };
        },
      };
      await assert.rejects(
        runProductionMigrationExecutor(
          {
            input: bundlePath,
            manifest: manifestPath,
            expectedSha256: "",
            target: "local-sqlite",
            env: "",
            db: "local-race",
            mode: "execute",
            writeFreeze: createTestWriteFreeze("local-race", "worker-maintenance-mode"),
            sqliteFile: dbPath,
            snapshotOut: path.join(tmpDir, "snap-race.json"),
            ledgerOut: path.join(tmpDir, "ledger-race.json"),
            reportOut: "",
            wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
            allowDetachedManifest: false,
          },
          { driverOverride: racingDriver }
        ),
        /BASELINE_SNAPSHOT_INCONSISTENT|BASELINE_SNAPSHOT_DIVERGENCE/
      );
      assert.equal(execCalled, false);
      driver.close();
    }

    // 4. Unexpected concurrent row added DURING execution causes status FAILED (never EXECUTE_PASS)
    {
      const dbPath = path.join(tmpDir, "wf-post-race.sqlite");
      initEmptySqliteDb(dbPath);
      const driver = createLocalSqliteDriver(dbPath);
      let injectConcurrentDone = false;
      const postRaceDriver = {
        ...driver,
        execSqlStatement(sql) {
          const res = driver.execSqlStatement(sql);
          if (!injectConcurrentDone) {
            injectConcurrentDone = true;
            driver.sqlite
              .prepare(
                `INSERT INTO feedback (id, name, email, category, message, status)
                 VALUES ('00000000-0000-4000-8000-000000000666', 'Concurrent', 'c@c.id', 'bug', 'Inserted mid-migration!', 'baru')`
              )
              .run();
          }
          return res;
        },
      };
      const res = await runProductionMigrationExecutor(
        {
          input: bundlePath,
          manifest: manifestPath,
          expectedSha256: "",
          target: "local-sqlite",
          env: "",
          db: "local-post-race",
          mode: "execute",
          writeFreeze: createTestWriteFreeze("local-post-race"),
          sqliteFile: dbPath,
          snapshotOut: path.join(tmpDir, "snap-post-race.json"),
          ledgerOut: path.join(tmpDir, "ledger-post-race.json"),
          reportOut: "",
          wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
          allowDetachedManifest: false,
        },
        { driverOverride: postRaceDriver }
      );
      assert.equal(res.status, "FAILED");
      assert.equal(res.verification.passed, false);
      assert.equal(res.verification.unexpectedConcurrentChanges.length, 1);
      assert.equal(res.verification.unexpectedConcurrentChanges[0].table, "feedback");
      driver.close();
    }
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore Windows NTFS lock
    }
  }
});

test("Phase 16E.4.7 Part D - Strict snapshot schema validation before restore, mid-restore rollback, & exact full-table equivalence after restore", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-p16e47-partd-"));
  try {
    const dbPath = path.join(tmpDir, "restore-db.sqlite");
    initEmptySqliteDb(dbPath);
    const seed = new DatabaseSync(dbPath);
    seed
      .prepare(
        `INSERT INTO admin_users (id, email, username, password_hash, password_salt, password_algo, role, is_active, must_reset_password, token_version, last_login_at, created_at, updated_at)
         VALUES ('00000000-0000-4000-8000-000000000015', 'restore-admin@kronabel.my.id', 'restore_admin', '!CF_ACCESS_MANAGED!', 'none', 'cloudflare-access-rs256', 'superadmin', 1, 0, 2, NULL, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
      )
      .run();
    seed
      .prepare(
        `INSERT INTO site_settings (key, value, description, is_public, updated_at, updated_by)
         VALUES ('general', '{"brandName":"KRONABEL","siteUrl":"https://kronabel.my.id"}', 'Desc', 1, '2026-01-01T00:00:00.000Z', NULL)`
      )
      .run();
    seed
      .prepare(
        `INSERT INTO feedback (id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at)
         VALUES ('00000000-0000-4000-8000-000000000025', 'Asli', 'asli@sch.id', 'saran', 'Data asli sebelum restore', 'dibaca', NULL, 'UA/1.0', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
      )
      .run();
    seed.close();

    const driver = createLocalSqliteDriver(dbPath);
    const validSnapPath = path.join(tmpDir, "valid_source_snap.json");
    const validMeta = driver.exportSnapshot(validSnapPath);
    const sourceRows = captureAllTableRows(driver);
    const sourceSnapObj = JSON.parse(fs.readFileSync(validSnapPath, "utf8"));

    // 1. Corrupt DB state slightly so we can prove failed restore leaves current DB untouched
    driver.sqlite
      .prepare("UPDATE feedback SET message = 'Mutasi sementara sebelum restore' WHERE id = '00000000-0000-4000-8000-000000000025'")
      .run();
    const stateBeforeRestoreAttempts = captureAllTableRows(driver);

    // 2. Snapshot with missing column (no default-filling!) -> rejected BEFORE restore
    const missingColSnap = structuredClone(sourceSnapObj);
    delete missingColSnap.admin_users[0].token_version;
    const missingColPath = path.join(tmpDir, "bad_missing_col.json");
    fs.writeFileSync(missingColPath, JSON.stringify(missingColSnap), "utf8");
    assert.throws(
      () =>
        restoreLocalSqliteFromSnapshot(driver, missingColPath, null, {
          confirm: REQUIRED_RESTORE_CONFIRMATION,
        }),
      /RESTORE_SNAPSHOT_INVALID/
    );

    // 3. Snapshot with wrong cell data type -> rejected BEFORE restore
    const wrongTypeSnap = structuredClone(sourceSnapObj);
    wrongTypeSnap.site_settings[0].is_public = "1";
    const wrongTypePath = path.join(tmpDir, "bad_wrong_type.json");
    fs.writeFileSync(wrongTypePath, JSON.stringify(wrongTypeSnap), "utf8");
    assert.throws(
      () =>
        restoreLocalSqliteFromSnapshot(driver, wrongTypePath, null, {
          confirm: REQUIRED_RESTORE_CONFIRMATION,
        }),
      /RESTORE_SNAPSHOT_INVALID/
    );

    // DB state MUST be 100% unchanged after rejected restores
    assert.deepEqual(captureAllTableRows(driver), stateBeforeRestoreAttempts);

    // 4. Mid-restore failure inside transaction rolls back cleanly (admin_users delete+insert rolled back!)
    driver.sqlite.exec(`
      CREATE TRIGGER fail_mid_restore_on_settings
      BEFORE INSERT ON site_settings
      BEGIN
        SELECT RAISE(ABORT, 'SIMULATED_MID_RESTORE_FAILURE');
      END;
    `);
    assert.throws(
      () =>
        restoreLocalSqliteFromSnapshot(driver, validSnapPath, validMeta, {
          confirm: REQUIRED_RESTORE_CONFIRMATION,
        }),
      /SIMULATED_MID_RESTORE_FAILURE/
    );
    assert.deepEqual(captureAllTableRows(driver), stateBeforeRestoreAttempts);
    driver.sqlite.exec("DROP TRIGGER fail_mid_restore_on_settings;");

    // 5. Valid restore succeeds atomically and produces 100% byte-identical state to source snapshot across all 5 tables
    const restoreRes = restoreLocalSqliteFromSnapshot(driver, validSnapPath, validMeta, {
      confirm: REQUIRED_RESTORE_CONFIRMATION,
    });
    assert.equal(restoreRes.status, "SNAPSHOT_RESTORED");
    assert.equal(restoreRes.atomicTransaction, true);
    assert.deepEqual(captureAllTableRows(driver), sourceRows);
    driver.close();
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore Windows NTFS lock
    }
  }
});


test("Phase 16E.4.8 Independent Review - Write-freeze anti-replay & mid-run expiry, abrupt crash WAL recovery, artifact security, & restore overwrite guard", async () => {
  const { spawnSync } = await import("node:child_process");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-p16e48-review-"));
  try {
    // === SECTION A: Write-Freeze Replay, Missing proofId, Pre-INSERT Mutation, Mid-Run Expiry, & Post-Run Verification Break ===
    {
      const dbPath = path.join(tmpDir, "wf-hardened.sqlite");
      initEmptySqliteDb(dbPath);
      const { bundlePath, manifestPath } = writeBundleWithManifest(
        path.join(tmpDir, "pkg-a"),
        createSampleValidBundle()
      );
      const restrictedDir = path.join(tmpDir, "restricted-a");
      const reusableWf = createTestWriteFreeze("local-wf-replay");

      // A1. First run consumes reusableWf cleanly
      const driver1 = createLocalSqliteDriver(dbPath);
      const res1 = await runProductionMigrationExecutor(
        {
          input: bundlePath,
          manifest: manifestPath,
          expectedSha256: "",
          target: "local-sqlite",
          env: "",
          db: "local-wf-replay",
          mode: "execute",
          writeFreeze: reusableWf,
          sqliteFile: dbPath,
          artifactDir: restrictedDir,
          snapshotOut: "",
          ledgerOut: "",
          reportOut: "",
          wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
          allowDetachedManifest: false,
        },
        { driverOverride: driver1 }
      );
      assert.equal(res1.status, "EXECUTE_PASS");
      driver1.close();

      // A2. Reusing the exact same write-freeze proof MUST fail closed BEFORE snapshot/INSERT
      const driver2 = createLocalSqliteDriver(dbPath);
      await assert.rejects(
        runProductionMigrationExecutor(
          {
            input: bundlePath,
            manifest: manifestPath,
            expectedSha256: "",
            target: "local-sqlite",
            env: "",
            db: "local-wf-replay",
            mode: "execute",
            writeFreeze: reusableWf,
            sqliteFile: dbPath,
            artifactDir: restrictedDir,
            snapshotOut: "",
            ledgerOut: "",
            reportOut: "",
            wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
            allowDetachedManifest: false,
          },
          { driverOverride: driver2 }
        ),
        /WRITE_FREEZE_PROOF_REUSED/
      );

      // A3. Missing proofId MUST be rejected
      const noProofIdWf = createTestWriteFreeze("local-wf-replay");
      delete noProofIdWf.proofId;
      await assert.rejects(
        runProductionMigrationExecutor(
          {
            input: bundlePath,
            manifest: manifestPath,
            expectedSha256: "",
            target: "local-sqlite",
            env: "",
            db: "local-wf-replay",
            mode: "execute",
            writeFreeze: noProofIdWf,
            sqliteFile: dbPath,
            artifactDir: restrictedDir,
            snapshotOut: "",
            ledgerOut: "",
            reportOut: "",
            wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
            allowDetachedManifest: false,
          },
          { driverOverride: driver2 }
        ),
        /WRITE_FREEZE_PROOF_ID_REQUIRED/
      );
      driver2.close();

      // A4. Write-freeze expiring mid-execution aborts before remaining steps & writes partial ledger
      const dbExpirePath = path.join(tmpDir, "wf-expire-mid.sqlite");
      initEmptySqliteDb(dbExpirePath);
      const driverExp = createLocalSqliteDriver(dbExpirePath);
      const shortWf = {
        ...createTestWriteFreeze("local-wf-mid"),
        expiresAt: new Date(Date.now() + 120).toISOString(),
      };
      let stepCalls = 0;
      await assert.rejects(
        runProductionMigrationExecutor(
          {
            input: bundlePath,
            manifest: manifestPath,
            expectedSha256: "",
            target: "local-sqlite",
            env: "",
            db: "local-wf-mid",
            mode: "execute",
            writeFreeze: shortWf,
            sqliteFile: dbExpirePath,
            artifactDir: path.join(tmpDir, "restricted-exp"),
            snapshotOut: "",
            ledgerOut: "",
            reportOut: "",
            wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
            allowDetachedManifest: false,
          },
          {
            driverOverride: {
              ...driverExp,
              execSqlStatement(sql) {
                stepCalls += 1;
                const r = driverExp.execSqlStatement(sql);
                if (stepCalls === 1) {
                  const until = Date.now() + 160;
                  while (Date.now() < until) {
                    // Wait out short window deterministically
                  }
                }
                return r;
              },
            },
          }
        ),
        /WRITE_FREEZE_EXPIRED_MID_EXECUTION/
      );
      driverExp.close();

      // A5. Pre-INSERT drift between snapshot and step 1 (even on non-atomic driver) aborts BEFORE step 1
      const dbDriftPath = path.join(tmpDir, "wf-pre-insert-drift.sqlite");
      initEmptySqliteDb(dbDriftPath);
      const driverDrift = createLocalSqliteDriver(dbDriftPath);
      let queryPhase = 0;
      let insertRan = false;
      await assert.rejects(
        runProductionMigrationExecutor(
          {
            input: bundlePath,
            manifest: manifestPath,
            expectedSha256: "",
            target: "local-sqlite",
            env: "",
            db: "local-wf-drift",
            mode: "execute",
            writeFreeze: createTestWriteFreeze("local-wf-drift", "worker-maintenance-mode"),
            sqliteFile: dbDriftPath,
            artifactDir: path.join(tmpDir, "restricted-drift"),
            snapshotOut: "",
            ledgerOut: "",
            reportOut: "",
            wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
            allowDetachedManifest: false,
          },
          {
            driverOverride: {
              kind: "non-atomic-drift-mock",
              supportsAtomicTransaction: false,
              snapshotExtension: ".json",
              verifyWriteFreeze: () => ({ verified: true }),
              exportSnapshot: (out) => driverDrift.exportSnapshot(out),
              queryJson(sql) {
                if (String(sql).includes("FROM admin_users ORDER BY")) {
                  queryPhase += 1;
                  if (queryPhase === 2) {
                    driverDrift.sqlite
                      .prepare(
                        `INSERT INTO feedback (id, name, email, category, message, status)
                         VALUES ('00000000-0000-4000-8000-000000000444', 'LateVisitor', 'late@v.id', 'bug', 'Concurrent write pre-insert', 'baru')`
                      )
                      .run();
                  }
                }
                return driverDrift.queryJson(sql);
              },
              execSqlStatement() {
                insertRan = true;
                return { changes: 0 };
              },
            },
          }
        ),
        /PRE_INSERT_CONCURRENT_MUTATION_DETECTED|BASELINE_SNAPSHOT_DIVERGENCE/
      );
      assert.equal(insertRan, false);
      driverDrift.close();
    }

    // === SECTION B #7: Real Child Process Abrupt Crash Mid-Migration + WAL Reconstruction + Safe Recovery ===
    {
      const dbPath = path.join(tmpDir, "abrupt-crash.sqlite");
      initEmptySqliteDb(dbPath);
      const seed = new DatabaseSync(dbPath);
      seed
        .prepare(
          `INSERT INTO feedback (id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at)
           VALUES ('00000000-0000-4000-8000-000000000777', 'LegacyKeep', 'keep@sch.id', 'saran', 'Data lama harus tetap utuh saat crash recovery', 'dibaca', NULL, 'UA/1', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
        )
        .run();
      seed.close();

      const preDriver = createLocalSqliteDriver(dbPath);
      const legacySnapshotBeforeCrash = captureAllTableRows(preDriver);
      preDriver.close();

      const { bundlePath, manifestPath } = writeBundleWithManifest(
        path.join(tmpDir, "pkg-crash"),
        createSampleValidBundle({ includeHistoryAndFeedback: true })
      );
      const restrictedDir = path.join(tmpDir, "restricted-crash");
      const ledgerPath = path.join(restrictedDir, "crash_ledger.json");
      const walPath = `${ledgerPath}.wal.jsonl`;
      const crashScriptPath = path.join(tmpDir, "crash_worker.mjs");
      fs.writeFileSync(
        crashScriptPath,
        `
import { pathToFileURL } from "node:url";
const mod = await import(${JSON.stringify(
          pathToFileURL(path.join(projectRoot, "scripts/migrate-production-d1.mjs")).href
        )});
const real = mod.createLocalSqliteDriver(${JSON.stringify(dbPath)});
let count = 0;
await mod.runProductionMigrationExecutor(
  {
    input: ${JSON.stringify(bundlePath)},
    manifest: ${JSON.stringify(manifestPath)},
    expectedSha256: "",
    target: "local-sqlite",
    env: "",
    db: "local-abrupt-crash",
    mode: "execute",
    writeFreeze: {
      enabled: true,
      ticketId: "CHG-CRASH-TEST",
      proofId: "proof-crash-001",
      mechanism: "sqlite-exclusive-lock",
      targetDb: "local-abrupt-crash",
      verifiedAt: new Date(Date.now() - 2000).toISOString(),
      expiresAt: new Date(Date.now() + 60000).toISOString(),
      domainProofs: {
        legacySource: {
          pausedOrReadOnly: true,
          proofMethod: "synthetic-crash-test",
          verifiedAt: new Date(Date.now() - 2000).toISOString(),
          lastWriteTimestampUtc: new Date(Date.now() - 60000).toISOString(),
        },
        publicFeedback: {
          targetScope: "legacy-source",
          returningMaintenance503: true,
          httpStatusObserved: 503,
          probeCheckedAt: new Date(Date.now() - 2000).toISOString(),
        },
        targetWorkerAvailability: {
          state: "UNROUTED_NO_PUBLIC_ACCESS",
          workersDevDisabledInConfig: true,
          zeroPublicRoutesVerified: true,
          liveHttpProbePossible: false,
        },
        cmsContentSettings: { frozen: true, activeEditorsBlocked: true },
        adminUserManagement: { frozen: true, setupEndpointRestricted: true },
        targetD1: { activeSessionsZeroRequired: true },
      },
    },
    sqliteFile: ${JSON.stringify(dbPath)},
    artifactDir: ${JSON.stringify(restrictedDir)},
    snapshotOut: ${JSON.stringify(path.join(restrictedDir, "pre_crash_snap.json"))},
    ledgerOut: ${JSON.stringify(ledgerPath)},
    reportOut: "",
    wranglerConfig: ${JSON.stringify(UNROUTED_TEST_WRANGLER_PATH)},
    allowDetachedManifest: false,
  },
  {
    driverOverride: {
      ...real,
      execSqlStatement(sql) {
        const res = real.execSqlStatement(sql);
        count += 1;
        if (count === 3) {
          // Simulate sudden SIGKILL / abrupt process termination right after step 3 (skipping catch & final ledger!)
          process.exit(137);
        }
        return res;
      },
    },
  }
);
`,
        "utf8"
      );

      const childRes = spawnSync(process.execPath, [crashScriptPath], {
        cwd: projectRoot,
        encoding: "utf8",
      });
      assert.equal(childRes.status, 137);
      assert.equal(fs.existsSync(ledgerPath), false, "Ledger final belum ditulis saat crash mendadak");
      assert.equal(fs.existsSync(walPath), true, "Jurnal WAL wajib bertahan setelah crash mendadak");

      // Simulate half-flushed trailing line from crash mid-write
      fs.appendFileSync(walPath, '{"phase":"STEP_INTENT","truncated":', "utf8");

      // 1. Inspect WAL without DB: 2 confirmed committed + step 3 flagged uncertain in-flight
      const rawWalLedger = reconstructRecoveryLedgerFromWal(walPath);
      assert.equal(rawWalLedger.status, "CRASH_MID_EXECUTION");
      assert.equal(rawWalLedger.truncatedTrailingLine, true);
      assert.equal(rawWalLedger.completedStepCount, 2);
      assert.equal(rawWalLedger.uncertainInFlightResolution, "UNRESOLVED");
      assert.equal(rawWalLedger.uncertainInFlightStep.stepIndex, 3);
      assert.equal(rawWalLedger.totalPlannedSteps > 3, true);

      // 2. Resolve WAL against live DB: detects that step 3 DID land before SIGKILL & recovers all 3 cleanly!
      const recoveryDriver = createLocalSqliteDriver(dbPath);
      const resolvedWalLedger = reconstructRecoveryLedgerFromWal(walPath, recoveryDriver);
      assert.equal(resolvedWalLedger.uncertainInFlightResolution, "APPLIED_BEFORE_CRASH");
      assert.equal(resolvedWalLedger.insertedStepRecords.length, 3);

      const recRes = executeConditionalRecovery(recoveryDriver, resolvedWalLedger);
      assert.equal(recRes.status, "RECOVERY_APPLIED");
      assert.equal(recRes.deletedCount, 3);
      assert.deepEqual(captureAllTableRows(recoveryDriver), legacySnapshotBeforeCrash);
      recoveryDriver.close();
    }

    // === SECTION C & D.8: Unsafe Deploy Artifact Location Blocking, Error Redaction, .gitignore, & Restore Guard ===
    {
      const dbPath = path.join(tmpDir, "sec-guards.sqlite");
      initEmptySqliteDb(dbPath);
      const { bundlePath, manifestPath } = writeBundleWithManifest(
        path.join(tmpDir, "pkg-sec"),
        createSampleValidBundle()
      );
      const driver = createLocalSqliteDriver(dbPath);

      // C1/C6. Placing recovery artifacts inside public/, .open-next/, .next/, or src/ MUST be refused
      for (const unsafeDir of ["public", ".open-next", ".next", "src"]) {
        await assert.rejects(
          runProductionMigrationExecutor(
            {
              input: bundlePath,
              manifest: manifestPath,
              expectedSha256: "",
              target: "local-sqlite",
              env: "",
              db: "local-unsafe-dir",
              mode: "execute",
              writeFreeze: createTestWriteFreeze("local-unsafe-dir"),
              sqliteFile: dbPath,
              artifactDir: path.join(projectRoot, unsafeDir, "leaked_recovery"),
              snapshotOut: "",
              ledgerOut: "",
              reportOut: "",
              wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
              allowDetachedManifest: false,
            },
            { driverOverride: driver }
          ),
          /UNSAFE_ARTIFACT_LOCATION/
        );
      }

      // C4. Verify .gitignore excludes restricted artifacts & WAL files
      const gitignoreText = fs.readFileSync(path.join(projectRoot, ".gitignore"), "utf8");
      assert.ok(gitignoreText.includes(".kronabel_restricted_recovery/"));
      assert.ok(gitignoreText.includes("pre_import_snapshot_*"));
      assert.ok(gitignoreText.includes("execution_ledger_*.json"));
      assert.ok(gitignoreText.includes("*.wal.jsonl"));

      // C3. Exception containing SQL VALUES / email / hash is redacted before reaching ledger.error or stderr
      const failSqlDriver = {
        ...driver,
        execSqlStatement() {
          throw new Error(
            "SQLITE_CONSTRAINT email='secret-admin@kronabel.my.id' hash='$pbkdf2$SECRET99' VALUES ('secret@a.id', 'PII Body')"
          );
        },
      };
      let redactedErr = null;
      try {
        await runProductionMigrationExecutor(
          {
            input: bundlePath,
            manifest: manifestPath,
            expectedSha256: "",
            target: "local-sqlite",
            env: "",
            db: "local-redact-err",
            mode: "execute",
            writeFreeze: createTestWriteFreeze("local-redact-err"),
            sqliteFile: dbPath,
            artifactDir: path.join(tmpDir, "restricted-redact"),
            snapshotOut: "",
            ledgerOut: "",
            reportOut: "",
            wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
            allowDetachedManifest: false,
          },
          { driverOverride: failSqlDriver }
        );
      } catch (err) {
        redactedErr = err;
      }
      assert.ok(redactedErr);
      assert.ok(!redactedErr.message.includes("secret-admin@kronabel.my.id"));
      assert.ok(!redactedErr.message.includes("SECRET99"));
      assert.ok(!redactedErr.message.includes("PII Body"));
      assert.ok(redactedErr.message.includes("[REDACTED_EMAIL]"));

      // D.8. Calling restoreLocalSqliteFromSnapshot without explicit confirm or on remote driver fails closed
      const snapPath = path.join(tmpDir, "confirm_guard_snap.json");
      const meta = driver.exportSnapshot(snapPath);
      const beforeRestoreCheck = captureAllTableRows(driver);
      assert.throws(
        () => restoreLocalSqliteFromSnapshot(driver, snapPath, meta),
        /RESTORE_CONFIRMATION_REQUIRED/
      );
      assert.throws(
        () =>
          restoreLocalSqliteFromSnapshot(
            { kind: "wrangler-remote-d1" },
            snapPath,
            meta,
            { confirm: REQUIRED_RESTORE_CONFIRMATION }
          ),
        /RESTORE_REMOTE_TARGET_BLOCKED/
      );
      assert.deepEqual(captureAllTableRows(driver), beforeRestoreCheck);
      driver.close();
    }
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore Windows NTFS lock
    }
  }
});


test("Phase 16E.4.9.1 F-01 & F-02 - Multi-domain write-freeze enforcement & 4-state SQLite restore hazard proof", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-p16e491-"));
  try {
    // === F-01: Write-freeze must reject missing, incomplete, or inconsistent domainProofs even if target admin_sessions=0 ===
    const { bundlePath, manifestPath } = writeBundleWithManifest(
      path.join(tmpDir, "pkg-f01"),
      createSampleValidBundle()
    );

    const f01Cases = [
      {
        name: "missing-domainProofs",
        mutate(wf) {
          delete wf.domainProofs;
        },
        expectErr: /WRITE_FREEZE_DOMAIN_PROOF_MISSING/,
      },
      {
        name: "missing-legacySource",
        mutate(wf) {
          delete wf.domainProofs.legacySource;
        },
        expectErr: /WRITE_FREEZE_DOMAIN_PROOF_MISSING/,
      },
      {
        name: "legacy-write-after-freeze",
        mutate(wf) {
          wf.domainProofs.legacySource.lastWriteTimestampUtc = new Date(
            Date.parse(wf.domainProofs.legacySource.verifiedAt) + 5_000
          ).toISOString();
        },
        expectErr: /WRITE_FREEZE_DOMAIN_PROOF_INCONSISTENT/,
      },
      {
        name: "feedback-returning-200",
        mutate(wf) {
          wf.domainProofs.publicFeedback.httpStatusObserved = 200;
        },
        expectErr: /WRITE_FREEZE_DOMAIN_PROOF_INCONSISTENT/,
      },
      {
        name: "cms-not-frozen",
        mutate(wf) {
          wf.domainProofs.cmsContentSettings.frozen = false;
        },
        expectErr: /WRITE_FREEZE_DOMAIN_PROOF_MISSING/,
      },
      {
        name: "admin-not-frozen",
        mutate(wf) {
          wf.domainProofs.adminUserManagement.setupEndpointRestricted = false;
        },
        expectErr: /WRITE_FREEZE_DOMAIN_PROOF_MISSING/,
      },
      {
        name: "targetD1-flag-missing",
        mutate(wf) {
          wf.domainProofs.targetD1.activeSessionsZeroRequired = false;
        },
        expectErr: /WRITE_FREEZE_DOMAIN_PROOF_MISSING/,
      },
    ];

    for (const tc of f01Cases) {
      const dbPath = path.join(tmpDir, `f01-${tc.name}.sqlite`);
      initEmptySqliteDb(dbPath);
      const driver = createLocalSqliteDriver(dbPath);
      // Confirm target DB literally has admin_sessions = 0, proving admin_sessions=0 alone is NOT accepted
      assert.equal(driver.sqlite.prepare("SELECT COUNT(*) AS c FROM admin_sessions").get().c, 0);

      const wf = createTestWriteFreeze(`local-f01-${tc.name}`);
      tc.mutate(wf);

      let snapCalled = false;
      await assert.rejects(
        runProductionMigrationExecutor(
          {
            input: bundlePath,
            manifest: manifestPath,
            expectedSha256: "",
            target: "local-sqlite",
            env: "",
            db: `local-f01-${tc.name}`,
            mode: "execute",
            writeFreeze: wf,
            sqliteFile: dbPath,
            artifactDir: path.join(tmpDir, `art-${tc.name}`),
            snapshotOut: "",
            ledgerOut: "",
            reportOut: "",
            wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
            allowDetachedManifest: false,
          },
          {
            driverOverride: {
              ...driver,
              exportSnapshot(out) {
                snapCalled = true;
                return driver.exportSnapshot(out);
              },
            },
          }
        ),
        tc.expectErr
      );
      assert.equal(snapCalled, false, `${tc.name} harus gagal sebelum snapshot & INSERT`);
      driver.close();
    }

    // === F-02: Empirically inspect & test raw SQLite dump restore across all 4 DB conditions ===
    const initSql = fs.readFileSync(
      path.join(projectRoot, "d1/migrations/0001_kronabel_d1_init.sql"),
      "utf8"
    );
    // Standard wrangler/sqlite dump emits bare CREATE TABLE + INSERT without DELETE reset
    const bareCreateSql = initSql.replace(/CREATE TABLE IF NOT EXISTS /gi, "CREATE TABLE ");
    const snapshotInsertSql = `
INSERT INTO admin_users (id, email, username, password_hash, password_salt, password_algo, role, is_active, must_reset_password, token_version, last_login_at, created_at, updated_at)
VALUES ('00000000-0000-4000-8000-000000000015', 'snap@kronabel.my.id', 'snap_admin', '!CF_ACCESS_MANAGED!', 'none', 'cloudflare-access-rs256', 'superadmin', 1, 0, 1, NULL, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
INSERT INTO feedback (id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at)
VALUES ('00000000-0000-4000-8000-000000000025', 'SnapUser', 'snap@sch.id', 'saran', 'Pesan snapshot resmi', 'dibaca', NULL, 'UA/1.0', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
`;
    const rawDumpSql = `${bareCreateSql}\n${snapshotInsertSql}`;

    // Condition 1: Empty DB (0 tables)
    {
      const dbEmptyPath = path.join(tmpDir, "f02-empty.sqlite");
      const drvEmpty = createLocalSqliteDriver(dbEmptyPath);
      const state = classifySqlRestoreTargetState(drvEmpty);
      assert.equal(state.state, "EMPTY_SCHEMA");

      const localSafety = inspectSqlRestoreSafety(drvEmpty, rawDumpSql);
      assert.equal(localSafety.status, "SAFE_EMPTY_ATOMIC");
      assert.equal(localSafety.risks.createTableConflictRisk, false);

      // Simulate non-atomic remote driver on empty schema: STILL flagged BLOCKED because CLI is non-atomic
      const remoteEmptySafety = inspectSqlRestoreSafety(
        { supportsAtomicTransaction: false, queryJson: (s) => drvEmpty.queryJson(s) },
        rawDumpSql
      );
      assert.equal(remoteEmptySafety.status, "BLOCKED");
      assert.equal(remoteEmptySafety.risks.nonAtomicRemoteCliRisk, true);
      drvEmpty.close();
    }

    // Condition 2: Partial schema (2 tables exist, 4 missing) -> naive raw SQL fails & BLOCKED
    {
      const dbPartialPath = path.join(tmpDir, "f02-partial-schema.sqlite");
      const s = new DatabaseSync(dbPartialPath);
      s.exec("CREATE TABLE admin_users (id TEXT PRIMARY KEY); CREATE TABLE site_settings (key TEXT PRIMARY KEY);");
      s.close();
      const drvPartial = createLocalSqliteDriver(dbPartialPath);
      const st = classifySqlRestoreTargetState(drvPartial);
      assert.equal(st.state, "PARTIAL_SCHEMA");
      assert.deepEqual(st.presentTables, ["admin_users", "site_settings"]);
      assert.equal(st.missingTables.length, 4);

      const safety = inspectSqlRestoreSafety(drvPartial, rawDumpSql);
      assert.equal(safety.status, "BLOCKED");
      assert.equal(safety.risks.createTableConflictRisk, true);
      assert.throws(() => drvPartial.sqlite.exec(rawDumpSql), /already exists/);
      drvPartial.close();
    }

    // Condition 3: Empty tables only (all 6 tables exist, 0 rows) -> naive raw SQL fails with CREATE TABLE conflict & BLOCKED
    {
      const dbEmptyTablesPath = path.join(tmpDir, "f02-empty-tables.sqlite");
      initEmptySqliteDb(dbEmptyTablesPath);
      const drvEmptyTables = createLocalSqliteDriver(dbEmptyTablesPath);
      const st = classifySqlRestoreTargetState(drvEmptyTables);
      assert.equal(st.state, "EMPTY_TABLES_ONLY");
      assert.equal(st.totalRows, 0);

      const safety = inspectSqlRestoreSafety(drvEmptyTables, rawDumpSql);
      assert.equal(safety.status, "BLOCKED");
      assert.equal(safety.risks.createTableConflictRisk, true);
      assert.throws(() => drvEmptyTables.sqlite.exec(rawDumpSql), /already exists/);
      drvEmptyTables.close();
    }

    // Condition 4: Partial/divergent migrated data -> naive SQL causes PK conflicts & leftover rows; JSON atomic restore removes divergent rows safely
    {
      const dbDivPath = path.join(tmpDir, "f02-divergent-data.sqlite");
      initEmptySqliteDb(dbDivPath);
      const drvDiv = createLocalSqliteDriver(dbDivPath);

      // Populate source snapshot rows first & export clean JSON snapshot
      drvDiv.sqlite.exec(snapshotInsertSql);
      const expectedRows = captureAllTableRows(drvDiv);
      const jsonSnapPath = path.join(tmpDir, "f02_source.json");
      const jsonMeta = drvDiv.exportSnapshot(jsonSnapPath);

      // Now simulate divergent partial migration data added AFTER snapshot (new row + mutated existing message)
      drvDiv.sqlite
        .prepare(
          `INSERT INTO feedback (id, name, email, category, message, status)
           VALUES ('00000000-0000-4000-8000-000000000999', 'PostSnap', 'post@sch.id', 'bug', 'Data baru setelah snapshot', 'baru')`
        )
        .run();
      drvDiv.sqlite
        .prepare(
          `UPDATE feedback SET message = 'Mutasi parsial' WHERE id = '00000000-0000-4000-8000-000000000025'`
        )
        .run();

      const st = classifySqlRestoreTargetState(drvDiv);
      assert.equal(st.state, "PARTIAL_OR_MIGRATED_DATA");
      assert.equal(st.tableCounts.feedback, 2);

      // Check SQL dump hazard assessment -> BLOCKED across CREATE TABLE, duplicate PK, & leftover data
      const safety = inspectSqlRestoreSafety(drvDiv, rawDumpSql);
      assert.equal(safety.status, "BLOCKED");
      assert.equal(safety.risks.createTableConflictRisk, true);
      assert.equal(safety.risks.duplicateInsertOrPkConflictRisk, true);
      assert.equal(safety.risks.leftoverDataRisk, true);
      assert.throws(() => drvDiv.sqlite.exec(snapshotInsertSql), /UNIQUE constraint failed/);

      // Atomic JSON local restore clears divergent rows, restores exact snapshot state, and verifies all columns
      const restoreRes = restoreLocalSqliteFromSnapshot(drvDiv, jsonSnapPath, jsonMeta, {
        confirm: REQUIRED_RESTORE_CONFIRMATION,
      });
      assert.equal(restoreRes.status, "SNAPSHOT_RESTORED");
      assert.deepEqual(captureAllTableRows(drvDiv), expectedRows);
      drvDiv.close();
    }
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore transient Windows NTFS lock
    }
  }
});

test("Phase 16E.4.9.2 R-01 & R-02 - Unrouted Production Worker write-freeze truth & all 5 synthetic D1 recovery scenarios", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-16e492-"));
  const realWranglerPath = UNROUTED_TEST_WRANGLER_PATH;
  try {
    // ===== PART R-01: Unrouted vs Routed Target Worker Availability Validation =====
    {
      // 1. Valid UNROUTED_NO_PUBLIC_ACCESS proof with real wrangler.jsonc (workers_dev=false, 0 routes) + remote driver queryJson mock (admin_sessions=0)
      const wfValidUnrouted = createTestWriteFreeze("kronabel-db", "worker-maintenance-mode");
      const mockRemoteDriver = createWranglerRemoteDriver("kronabel-db", "production");
      mockRemoteDriver.queryJson = (sql) => {
        if (/SELECT COUNT\(\*\).*admin_sessions/i.test(sql)) {
          return [{ results: [{ active_sessions: 0 }] }];
        }
        return [{ results: [] }];
      };

      const resOk = await validateWriteFreezeCondition(
        {
          target: "production",
          db: "kronabel-db",
          wranglerConfig: realWranglerPath,
          writeFreeze: wfValidUnrouted,
        },
        mockRemoteDriver
      );
      assert.equal(resOk.verified, true);
      assert.equal(resOk.targetWorkerAvailabilityState, "UNROUTED_NO_PUBLIC_ACCESS");
      assert.equal(resOk.liveTargetWorkerHttpProbeRequired, false);

      // 2. Reject impossible claim of target-worker HTTP 503 probe when Worker is unrouted
      const wfFakeTargetProbe = createTestWriteFreeze("kronabel-db", "worker-maintenance-mode");
      wfFakeTargetProbe.domainProofs.publicFeedback.targetScope = "target-worker";
      await assert.rejects(
        () =>
          validateWriteFreezeCondition(
            {
              target: "production",
              db: "kronabel-db",
              wranglerConfig: realWranglerPath,
              writeFreeze: wfFakeTargetProbe,
            },
            mockRemoteDriver
          ),
        /WRITE_FREEZE_IMPOSSIBLE_LIVE_PROBE_CLAIM/
      );

      // 3. Reject legacy-source probe claiming targetWorkerHttp503Claimed=true when unrouted
      const wfFakeFlag = createTestWriteFreeze("kronabel-db", "worker-maintenance-mode");
      wfFakeFlag.domainProofs.publicFeedback.targetWorkerHttp503Claimed = true;
      await assert.rejects(
        () =>
          validateWriteFreezeCondition(
            {
              target: "production",
              db: "kronabel-db",
              wranglerConfig: realWranglerPath,
              writeFreeze: wfFakeFlag,
            },
            mockRemoteDriver
          ),
        /WRITE_FREEZE_IMPOSSIBLE_LIVE_PROBE_CLAIM/
      );

      // 4. Reject *.workers.dev URL in write-freeze proof for Production
      const wfWorkersDevUrl = createTestWriteFreeze("kronabel-db", "worker-maintenance-mode");
      wfWorkersDevUrl.domainProofs.publicFeedback.probeUrl =
        "https://kronabel-website.example.workers.dev/api/feedback";
      await assert.rejects(
        () =>
          validateWriteFreezeCondition(
            {
              target: "production",
              db: "kronabel-db",
              wranglerConfig: realWranglerPath,
              writeFreeze: wfWorkersDevUrl,
            },
            mockRemoteDriver
          ),
        /WRITE_FREEZE_FORBIDDEN_WORKERS_DEV_URL/
      );

      // 5. Reject ROUTED_MAINTENANCE_503 when real wrangler.jsonc env.production has empty routes
      const wfRoutedClaimOnEmpty = createTestWriteFreeze("kronabel-db", "worker-maintenance-mode");
      wfRoutedClaimOnEmpty.domainProofs.targetWorkerAvailability = {
        state: "ROUTED_MAINTENANCE_503",
        liveHttpProbePossible: true,
        publicUrl: "https://kronabel.my.id/api/feedback",
      };
      wfRoutedClaimOnEmpty.domainProofs.publicFeedback.targetScope = "target-worker";
      await assert.rejects(
        () =>
          validateWriteFreezeCondition(
            {
              target: "production",
              db: "kronabel-db",
              wranglerConfig: realWranglerPath,
              writeFreeze: wfRoutedClaimOnEmpty,
            },
            mockRemoteDriver
          ),
        /WRITE_FREEZE_TARGET_ROUTING_CONFLICT/
      );

      // 6. Reject UNROUTED_NO_PUBLIC_ACCESS when mock wrangler.jsonc has live routes or workers_dev=true
      const mockRoutedWranglerPath = path.join(tmpDir, "wrangler.routed.mock.jsonc");
      fs.writeFileSync(
        mockRoutedWranglerPath,
        JSON.stringify({
          env: {
            production: {
              name: "kronabel-website",
              workers_dev: true,
              routes: [{ pattern: "kronabel.my.id/*", custom_domain: true }],
            },
          },
        }),
        "utf8"
      );
      await assert.rejects(
        () =>
          validateWriteFreezeCondition(
            {
              target: "production",
              db: "kronabel-db",
              wranglerConfig: mockRoutedWranglerPath,
              writeFreeze: createTestWriteFreeze("kronabel-db", "worker-maintenance-mode"),
            },
            mockRemoteDriver
          ),
        /WRITE_FREEZE_TARGET_ROUTING_CONFLICT/
      );
    }

    // ===== PART R-02: All 5 Synthetic D1 Recovery Scenarios =====
    const setupR02Scenario = (name, partialStepCount = null) => {
      const dbPath = path.join(tmpDir, `${name}.sqlite`);
      initEmptySqliteDb(dbPath);
      const seed = new DatabaseSync(dbPath);
      seed
        .prepare(
          `INSERT INTO admin_users (id, email, username, password_hash, password_salt, password_algo, role, is_active, must_reset_password, token_version, last_login_at, created_at, updated_at)
           VALUES ('99999999-9999-4999-8999-999999999999', 'legacy-r02@sch.id', 'legacy_r02', '!CF_ACCESS_MANAGED!', 'none', 'cloudflare-access-rs256', 'editor', 1, 0, 1, NULL, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
        )
        .run();
      seed
        .prepare(
          `INSERT INTO feedback (id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at)
           VALUES ('99999999-9999-4999-8999-999999999888', 'LegacySchool', 'legacy@sch.id', 'saran', 'Data lama R-02 harus tetap utuh', 'baru', NULL, 'UA/R02', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
        )
        .run();
      seed.close();

      const driver = createLocalSqliteDriver(dbPath);
      const beforeRows = captureAllTableRows(driver);
      const beforeCounts = {
        admin_users: beforeRows.adminUsers.length,
        site_settings: beforeRows.siteSettings.length,
        site_content: beforeRows.siteContent.length,
        content_history: beforeRows.contentHistory.length,
        feedback: beforeRows.feedback.length,
      };

      const snapPath = path.join(tmpDir, `${name}.pre-snap.json`);
      const snapMeta = driver.exportSnapshot(snapPath);
      const bundle = createSampleValidBundle({ includeHistoryAndFeedback: true });
      const validated = validateProductionMigrationBundle(bundle);
      const allSteps = buildOrderedExecutionSteps(validated);
      const stepsToRun =
        typeof partialStepCount === "number" ? allSteps.slice(0, partialStepCount) : allSteps;
      for (const st of stepsToRun) {
        driver.execSqlStatement(st.sql);
      }

      return {
        driver,
        beforeRows,
        beforeCounts,
        snapMeta,
        insertedStepRecords: stepsToRun,
      };
    };

    // Scenario 1: Partial migration DB -> recovery removes only partial migrated rows and leaves legacy exact
    {
      const sc1 = setupR02Scenario("r02-sc1-partial", 3);
      assert.equal(sc1.insertedStepRecords.length, 3);
      const rec = executeConditionalRecovery(sc1.driver, {
        beforeCounts: sc1.beforeCounts,
        beforeRows: sc1.beforeRows,
        preSnapshot: sc1.snapMeta,
        insertedStepRecords: sc1.insertedStepRecords,
      });
      assert.equal(rec.status, "RECOVERY_APPLIED");
      assert.equal(rec.deletedCount, 3);
      assert.equal(rec.alreadyAbsentCount, 0);
      assert.deepEqual(captureAllTableRows(sc1.driver), sc1.beforeRows);
      sc1.driver.close();
    }

    // Scenario 2: Database with extra concurrent row after migration -> abort with 0 deletions
    {
      const sc2 = setupR02Scenario("r02-sc2-extra-row");
      sc2.driver.sqlite
        .prepare(
          `INSERT INTO feedback (id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at)
           VALUES ('77777777-7777-4777-8777-777777777777', 'ExtraWrite', 'extra@sch.id', 'bug', 'Sisipan tak terduga sebelum recovery', 'baru', NULL, 'UA/Extra', '2026-02-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z')`
        )
        .run();
      const preAttemptState = captureAllTableRows(sc2.driver);

      await assert.rejects(
        async () =>
          executeConditionalRecovery(sc2.driver, {
            beforeCounts: sc2.beforeCounts,
            beforeRows: sc2.beforeRows,
            preSnapshot: sc2.snapMeta,
            insertedStepRecords: sc2.insertedStepRecords,
          }),
        /RECOVERY_CONFLICT_DETECTED.*expected=2, actual=3/
      );
      assert.deepEqual(captureAllTableRows(sc2.driver), preAttemptState);
      sc2.driver.close();
    }

    // Scenario 3: Mutated legacy data before recovery -> abort with 0 deletions
    {
      const sc3 = setupR02Scenario("r02-sc3-mutated-legacy");
      sc3.driver.sqlite
        .prepare(
          `UPDATE feedback SET status = 'selesai' WHERE id = '99999999-9999-4999-8999-999999999888'`
        )
        .run();
      const preAttemptState = captureAllTableRows(sc3.driver);

      await assert.rejects(
        async () =>
          executeConditionalRecovery(sc3.driver, {
            beforeCounts: sc3.beforeCounts,
            beforeRows: sc3.beforeRows,
            preSnapshot: sc3.snapMeta,
            insertedStepRecords: sc3.insertedStepRecords,
          }),
        /RECOVERY_CONFLICT_DETECTED.*status|RECOVERY_CONFLICT_DETECTED/
      );
      assert.deepEqual(captureAllTableRows(sc3.driver), preAttemptState);
      sc3.driver.close();
    }

    // Scenario 4: Mid-recovery SQL/IO failure -> atomic rollback preserves DB intact; subsequent retry succeeds
    {
      const sc4 = setupR02Scenario("r02-sc4-io-fail-then-retry");
      const stateBeforeIoFail = captureAllTableRows(sc4.driver);
      const origExec = sc4.driver.execSqlStatement.bind(sc4.driver);
      let deleteAttempt = 0;
      const flakyDriver = {
        ...sc4.driver,
        execSqlStatement(sql) {
          if (/^DELETE\s+FROM/i.test(sql)) {
            deleteAttempt += 1;
            if (deleteAttempt === 2) {
              throw new Error("SIMULATED_IO_ERROR: disk write failure mid-recovery");
            }
          }
          return origExec(sql);
        },
      };

      await assert.rejects(
        async () =>
          executeConditionalRecovery(flakyDriver, {
            beforeCounts: sc4.beforeCounts,
            beforeRows: sc4.beforeRows,
            preSnapshot: sc4.snapMeta,
            insertedStepRecords: sc4.insertedStepRecords,
          }),
        /SIMULATED_IO_ERROR/
      );
      // Rollback must restore ALL rows present before failed recovery attempt (none partially deleted)
      assert.deepEqual(captureAllTableRows(sc4.driver), stateBeforeIoFail);

      // Now retry cleanly without simulated IO fault -> full atomic recovery succeeds
      const retryRes = executeConditionalRecovery(sc4.driver, {
        beforeCounts: sc4.beforeCounts,
        beforeRows: sc4.beforeRows,
        preSnapshot: sc4.snapMeta,
        insertedStepRecords: sc4.insertedStepRecords,
      });
      assert.equal(retryRes.status, "RECOVERY_APPLIED");
      assert.equal(retryRes.deletedCount, sc4.insertedStepRecords.length);
      assert.deepEqual(captureAllTableRows(sc4.driver), sc4.beforeRows);
      sc4.driver.close();
    }

    // Scenario 5: Repeated/idempotent recovery after prior recovery already succeeded -> 0 deletions, no errors
    {
      const sc5 = setupR02Scenario("r02-sc5-repeated-idempotent");
      const firstRun = executeConditionalRecovery(sc5.driver, {
        beforeCounts: sc5.beforeCounts,
        beforeRows: sc5.beforeRows,
        preSnapshot: sc5.snapMeta,
        insertedStepRecords: sc5.insertedStepRecords,
      });
      assert.equal(firstRun.status, "RECOVERY_APPLIED");
      assert.equal(firstRun.deletedCount, sc5.insertedStepRecords.length);
      assert.deepEqual(captureAllTableRows(sc5.driver), sc5.beforeRows);

      const secondRun = executeConditionalRecovery(sc5.driver, {
        beforeCounts: sc5.beforeCounts,
        beforeRows: sc5.beforeRows,
        preSnapshot: sc5.snapMeta,
        insertedStepRecords: sc5.insertedStepRecords,
      });
      assert.equal(secondRun.status, "RECOVERY_APPLIED");
      assert.equal(secondRun.deletedCount, 0);
      assert.equal(secondRun.alreadyAbsentCount, sc5.insertedStepRecords.length);
      assert.deepEqual(captureAllTableRows(sc5.driver), sc5.beforeRows);
      sc5.driver.close();
    }
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore transient Windows NTFS lock
    }
  }
});

test("CHK-01D MED-01 & MED-02 - Conflict PII redaction at output boundary, feedback conflicts, & unrouted-to-routed stage guards", async () => {
  const { validateProductionDeploymentConfig, PREVIEW_ACCESS_POLICY_AUD } = await import(
    pathToFileURL(path.join(projectRoot, "scripts/validate-production-config.mjs")).href
  );
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-chk01d-"));
  try {
    // ===== MED-01: Output boundary PII redaction & feedback conflict audit on executeProductionBundleOnD1() =====
    {
      const sqlite = new DatabaseSync(":memory:");
      sqlite.exec(
        fs.readFileSync(path.join(projectRoot, "d1/migrations/0001_kronabel_d1_init.sql"), "utf8")
      );

      // Existing admin colliding on email & existing feedback rows (1 exact match + 1 differing)
      sqlite
        .prepare(
          `INSERT INTO admin_users (id, email, username, password_hash, password_salt, password_algo, role, is_active, must_reset_password, token_version, created_at, updated_at)
           VALUES ('aaaaaaaa-1111-4111-8111-111111111111', 'rahasia.admin@kronabel.my.id', 'admin_rahasia', '!CF_ACCESS_MANAGED!', 'none', 'cloudflare-access-rs256', 'superadmin', 1, 0, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
        )
        .run();
      sqlite
        .prepare(
          `INSERT INTO feedback (id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at)
           VALUES ('bbbbbbbb-2222-4222-8222-222222222221', 'Ibu Sari', 'ibusari@sch.id', 'saran', 'Pesan identik eksisting', 'baru', 'hash-exist-1', 'UA/1', '2026-01-02T00:00:00.000Z', '2026-01-02T00:00:00.000Z')`
        )
        .run();
      sqlite
        .prepare(
          `INSERT INTO feedback (id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at)
           VALUES ('bbbbbbbb-2222-4222-8222-222222222222', 'Pak Budi', 'pakbudi@sch.id', 'bug', 'Pesan lama rahasia', 'diproses', 'hash-exist-2', 'UA/2', '2026-01-03T00:00:00.000Z', '2026-01-03T00:00:00.000Z')`
        )
        .run();

      const bundle = createSampleValidBundle();
      bundle.admin_users = [
        {
          id: "aaaaaaaa-1111-4111-8111-999999999999",
          email: "rahasia.admin@kronabel.my.id",
          username: "admin_baru_beda",
          role: "admin",
          is_active: 1,
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
        },
      ];
      bundle.feedback = [
        {
          id: "bbbbbbbb-2222-4222-8222-222222222221",
          name: "Ibu Sari",
          email: "ibusari@sch.id",
          category: "saran",
          message: "Pesan identik eksisting",
          status: "baru",
          ip_hash: "hash-exist-1",
          user_agent: "UA/1",
          created_at: "2026-01-02T00:00:00.000Z",
          updated_at: "2026-01-02T00:00:00.000Z",
        },
        {
          id: "bbbbbbbb-2222-4222-8222-222222222222",
          name: "Pak Budi",
          email: "pakbudi@sch.id",
          category: "bug",
          message: "Pesan versi bundle berbeda",
          status: "baru",
          ip_hash: "hash-exist-2",
          user_agent: "UA/2",
          created_at: "2026-01-03T00:00:00.000Z",
          updated_at: "2026-01-03T00:00:00.000Z",
        },
      ];

      const wrap = (query) => {
        let boundArgs = [];
        return {
          bind(...args) {
            boundArgs = args;
            return this;
          },
          first: async () => sqlite.prepare(query).get(...boundArgs) ?? null,
          all: async () => ({ results: sqlite.prepare(query).all(...boundArgs) }),
          run: async () => ({
            results: [],
            success: true,
            meta: { changes: Number(sqlite.prepare(query).run(...boundArgs).changes ?? 0) },
          }),
        };
      };

      const validated = validateProductionMigrationBundle(bundle);
      const execOut = await executeProductionBundleOnD1(
        {
          prepare: (q) => wrap(q),
          batch: async (stmts) => Promise.all(stmts.map((s) => s.run())),
        },
        validated
      );

      // Zero PII may appear anywhere in skippedConflicts even for direct callers outside executor CLI
      const serialized = JSON.stringify(execOut.skippedConflicts);
      assert.doesNotMatch(serialized, /rahasia\.admin@kronabel\.my\.id/i);
      assert.doesNotMatch(serialized, /admin_rahasia/i);
      assert.doesNotMatch(serialized, /ibusari@sch\.id|pakbudi@sch\.id/i);
      assert.doesNotMatch(serialized, /Ibu Sari|Pak Budi/i);
      assert.doesNotMatch(serialized, /Pesan lama rahasia|Pesan versi bundle berbeda/i);
      assert.doesNotMatch(serialized, /@/);

      const fbMatch = execOut.skippedConflicts.find(
        (c) => c.table === "feedback" && c.identifier === "bbbbbbbb-2222-4222-8222-222222222221"
      );
      assert.ok(fbMatch);
      assert.equal(fbMatch.existingMatchesBundle, true);
      assert.deepEqual(fbMatch.differingColumns, []);

      const fbDiff = execOut.skippedConflicts.find(
        (c) => c.table === "feedback" && c.identifier === "bbbbbbbb-2222-4222-8222-222222222222"
      );
      assert.ok(fbDiff);
      assert.equal(fbDiff.existingMatchesBundle, false);
      assert.deepEqual(fbDiff.differingColumns, ["message", "status"]);
      assert.equal(
        sqlite
          .prepare("SELECT message FROM feedback WHERE id = 'bbbbbbbb-2222-4222-8222-222222222222'")
          .get().message,
        "Pesan lama rahasia"
      );
      sqlite.close();
    }

    // ===== MED-02: Technical proof of 5 operational ordering invariants =====
    {
      const realWranglerPath = path.join(projectRoot, "wrangler.jsonc");
      const { bundlePath, manifestPath } = writeBundleWithManifest(
        path.join(tmpDir, "med02-pkg"),
        createSampleValidBundle()
      );

      // (1) D1 migration preflight runs while Worker in real wrangler.jsonc is unrouted
      const preflightRes = await runProductionMigrationExecutor({
        input: bundlePath,
        manifest: manifestPath,
        expectedSha256: "",
        target: "production",
        env: "production",
        db: "kronabel-db",
        mode: "preflight",
        confirm: "",
        sqliteFile: "",
        artifactDir: "",
        snapshotOut: "",
        ledgerOut: "",
        reportOut: "",
        wranglerConfig: realWranglerPath,
        allowDetachedManifest: false,
      });
      assert.equal(preflightRes.status, "PREFLIGHT_PASS");

      // (2) During D1 migration (DB set, workers_dev=false, 0 routes), freeze requires unrouted state;
      //     if routes are added prematurely or workers_dev=true, migration freeze rejects!
      const preMigrationWranglerPath = path.join(tmpDir, "wrangler.pre-migration.jsonc");
      const preMigCfg = JSON.parse(fs.readFileSync(realWranglerPath, "utf8"));
      delete preMigCfg.env.production.routes;
      delete preMigCfg.env.production.route;
      preMigCfg.env.production.d1_databases = [
        {
          binding: "DB",
          database_name: "kronabel-db",
          database_id: "11111111-2222-4333-8444-555555555555",
          migrations_dir: "d1/migrations",
        },
      ];
      fs.writeFileSync(preMigrationWranglerPath, JSON.stringify(preMigCfg), "utf8");

      const mockRemoteDriver = createWranglerRemoteDriver("kronabel-db", "production");
      mockRemoteDriver.queryJson = () => [{ results: [{ active_sessions: 0 }] }];

      const wfOk = createTestWriteFreeze("kronabel-db", "worker-maintenance-mode");
      const wfRes = await validateWriteFreezeCondition(
        {
          target: "production",
          db: "kronabel-db",
          wranglerConfig: preMigrationWranglerPath,
          writeFreeze: wfOk,
        },
        mockRemoteDriver
      );
      assert.equal(wfRes.targetWorkerAvailabilityState, "UNROUTED_NO_PUBLIC_ACCESS");

      const prematureRoutedCfg = structuredClone(preMigCfg);
      prematureRoutedCfg.env.production.routes = [{ pattern: "kronabel.my.id", custom_domain: true }];
      const prematureRoutedPath = path.join(tmpDir, "wrangler.premature-routed.jsonc");
      fs.writeFileSync(prematureRoutedPath, JSON.stringify(prematureRoutedCfg), "utf8");
      await assert.rejects(
        () =>
          validateWriteFreezeCondition(
            {
              target: "production",
              db: "kronabel-db",
              wranglerConfig: prematureRoutedPath,
              writeFreeze: createTestWriteFreeze("kronabel-db", "worker-maintenance-mode"),
            },
            mockRemoteDriver
          ),
        /WRITE_FREEZE_TARGET_ROUTING_CONFLICT/
      );

      // (3) Deployment validator REJECTS unrouted pre-migration config (ROUTES_MISSING, ACCESS_*)
      const deployGuardBeforeRoutes = validateProductionDeploymentConfig({
        wranglerConfig: preMigCfg,
        confirmInput: "DEPLOY_PRODUCTION",
        requireRoutes: true,
      });
      assert.equal(deployGuardBeforeRoutes.ok, false);
      assert.ok(deployGuardBeforeRoutes.errors.some((e) => e.startsWith("ROUTES_MISSING:")));

      // (4) After D1 migration, adding routes + Access passes deployment validation while keeping workers_dev=false
      const postMigCfg = structuredClone(preMigCfg);
      postMigCfg.env.production.routes = [{ pattern: "kronabel.my.id", custom_domain: true }];
      postMigCfg.env.production.vars.ACCESS_TEAM_DOMAIN =
        "https://damp-butterfly-b44a.cloudflareaccess.com";
      postMigCfg.env.production.vars.ACCESS_POLICY_AUD =
        "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
      assert.notEqual(postMigCfg.env.production.vars.ACCESS_POLICY_AUD, PREVIEW_ACCESS_POLICY_AUD);
      const deployGuardPostMig = validateProductionDeploymentConfig({
        wranglerConfig: postMigCfg,
        confirmInput: "DEPLOY_PRODUCTION",
        requireRoutes: true,
        workflowSecrets: {
          CLOUDFLARE_API_TOKEN: "valid-token",
          CLOUDFLARE_ACCOUNT_ID: "3b47f62e561ccab8904fa6e9fc1e22e5",
        },
        runtimeSecrets: ["RATE_LIMIT_SALT", "ADMIN_SETUP_SECRET"],
      });
      assert.equal(
        deployGuardPostMig.ok,
        true,
        `Expected PASS post-migration, got: ${deployGuardPostMig.errors.join("; ")}`
      );

      // (5) No validator or executor forces deployment or opens workers_dev: true prematurely
      const prodWorkflow = fs.readFileSync(
        path.join(projectRoot, ".github/workflows/cloudflare-free-production.yml"),
        "utf8"
      );
      const execSource = fs.readFileSync(
        path.join(projectRoot, "scripts/migrate-production-d1.mjs"),
        "utf8"
      );
      assert.match(prodWorkflow, /on:\s*\r?\n\s*workflow_dispatch:/);
      assert.match(prodWorkflow, /validate-production-config\.mjs --stage=preflight/);
      assert.match(prodWorkflow, /validate-production-config\.mjs --stage=deploy/);
      assert.doesNotMatch(execSource, /\bwrangler\b.*\bdeploy\b/i);
    }
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore transient Windows NTFS lock
    }
  }
});

test("BLCK-D1-01 Remediation - local-sqlite enforces PRAGMA integrity_check while wrangler-remote-d1 skips disallowed PRAGMA without claiming integrityOk", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kronabel-blck-d1-01-"));
  const schemaSql = fs.readFileSync(
    path.join(projectRoot, "d1/migrations/0001_kronabel_d1_init.sql"),
    "utf8"
  );
  try {
    const { bundlePath, manifestPath } = writeBundleWithManifest(
      path.join(tmpDir, "pkg"),
      createSampleValidBundle({ includeHistoryAndFeedback: true })
    );

    // 1. local-sqlite: MUST execute PRAGMA integrity_check & pass with integrityOk === true
    {
      const dbPath = path.join(tmpDir, "local-ok.sqlite");
      initEmptySqliteDb(dbPath);
      const localDriver = createLocalSqliteDriver(dbPath);
      let integrityQuerySeen = false;
      const instrumentedLocal = {
        ...localDriver,
        queryJson(sql) {
          if (/PRAGMA\s+integrity_check/i.test(sql)) {
            integrityQuerySeen = true;
          }
          return localDriver.queryJson(sql);
        },
      };

      const res = await runProductionMigrationExecutor(
        {
          input: bundlePath,
          manifest: manifestPath,
          expectedSha256: "",
          target: "local-sqlite",
          env: "",
          db: "local-int-ok",
          mode: "execute",
          confirm: "",
          writeFreeze: createTestWriteFreeze("local-int-ok"),
          sqliteFile: dbPath,
          artifactDir: path.join(tmpDir, "art-local-ok"),
          snapshotOut: "",
          ledgerOut: "",
          reportOut: "",
          wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
          allowDetachedManifest: false,
        },
        { driverOverride: instrumentedLocal }
      );
      assert.equal(integrityQuerySeen, true);
      assert.equal(res.status, "EXECUTE_PASS");
      assert.equal(res.verification.isRemoteD1Driver, false);
      assert.equal(res.verification.integrityCheckExecuted, true);
      assert.equal(res.verification.integrityOk, true);
      assert.equal(res.verification.integrityCheckMode, "sqlite-pragma-integrity-check");
      localDriver.close();
    }

    // 2. local-sqlite: corrupt PRAGMA integrity_check result MUST fail closed -> status FAILED
    {
      const dbPath = path.join(tmpDir, "local-bad.sqlite");
      initEmptySqliteDb(dbPath);
      const localDriver = createLocalSqliteDriver(dbPath);
      const corruptDriver = {
        ...localDriver,
        queryJson(sql) {
          if (/PRAGMA\s+integrity_check/i.test(sql)) {
            return [{ results: [{ integrity_check: "*** in database main *** corruption" }], success: true }];
          }
          return localDriver.queryJson(sql);
        },
      };

      const resBad = await runProductionMigrationExecutor(
        {
          input: bundlePath,
          manifest: manifestPath,
          expectedSha256: "",
          target: "local-sqlite",
          env: "",
          db: "local-int-bad",
          mode: "execute",
          confirm: "",
          writeFreeze: createTestWriteFreeze("local-int-bad"),
          sqliteFile: dbPath,
          artifactDir: path.join(tmpDir, "art-local-bad"),
          snapshotOut: "",
          ledgerOut: "",
          reportOut: "",
          wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
          allowDetachedManifest: false,
        },
        { driverOverride: corruptDriver }
      );
      assert.equal(resBad.status, "FAILED");
      assert.equal(resBad.verification.integrityCheckExecuted, true);
      assert.equal(resBad.verification.integrityOk, false);
      assert.equal(resBad.verification.passed, false);
      localDriver.close();
    }

    // Helper to build a D1-faithful simulated remote driver that throws SQLITE_AUTH if PRAGMA integrity_check is ever run
    function createRemoteSimDriver({ fkOverrideResults = null } = {}) {
      const sqlite = new DatabaseSync(":memory:");
      sqlite.exec("PRAGMA foreign_keys = ON;");
      sqlite.exec(schemaSql);
      const seenSql = [];
      return {
        sqlite,
        seenSql,
        driver: {
          kind: "wrangler-remote-d1",
          atomicTransactionGuaranteed: false,
          supportsAtomicTransaction: false,
          snapshotExtension: ".sql",
          verifyWriteFreeze(proof, opts = {}) {
            return createWranglerRemoteDriver("kronabel-db").verifyWriteFreeze.call(this, proof, opts);
          },
          exportSnapshot(outputPath) {
            fs.mkdirSync(path.dirname(outputPath), { recursive: true });
            fs.writeFileSync(outputPath, schemaSql, "utf8");
            const buf = fs.readFileSync(outputPath);
            return { path: outputPath, sizeBytes: buf.byteLength, sha256: sha256Hex(buf) };
          },
          queryJson(sqlCommand) {
            seenSql.push(sqlCommand);
            if (/PRAGMA\s+integrity_check/i.test(sqlCommand)) {
              throw new Error("SQLITE_AUTH [code: 7500]: PRAGMA integrity_check tidak diizinkan pada D1 remote API");
            }
            if (/PRAGMA\s+foreign_key_check/i.test(sqlCommand) && fkOverrideResults !== null) {
              return fkOverrideResults;
            }
            const stmts = sqlCommand
              .split(";")
              .map((s) => s.trim())
              .filter(Boolean);
            return stmts.map((st) => ({
              results: sqlite.prepare(st).all(),
              success: true,
            }));
          },
          execSqlStatement(sqlCommand) {
            const info = sqlite.prepare(sqlCommand).run();
            return { changes: Number(info.changes ?? 0) };
          },
        },
      };
    }

    // 3. wrangler-remote-d1: MUST skip PRAGMA integrity_check, enforce PRAGMA foreign_key_check + full row/col checks, & set integrityOk=null
    {
      const remoteSim = createRemoteSimDriver();
      const resRemote = await runProductionMigrationExecutor(
        {
          input: bundlePath,
          manifest: manifestPath,
          expectedSha256: "",
          target: "production",
          env: "production",
          db: "kronabel-db",
          mode: "execute",
          confirm: REQUIRED_EXECUTE_CONFIRMATION,
          writeFreeze: createTestWriteFreeze("kronabel-db", "worker-maintenance-mode"),
          sqliteFile: "",
          artifactDir: path.join(tmpDir, "art-remote-ok"),
          snapshotOut: "",
          ledgerOut: "",
          reportOut: "",
          wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
          allowDetachedManifest: false,
        },
        { driverOverride: remoteSim.driver }
      );
      assert.equal(resRemote.status, "EXECUTE_PASS");
      assert.equal(resRemote.verification.isRemoteD1Driver, true);
      assert.equal(resRemote.verification.fkCheckOk, true);
      assert.equal(resRemote.verification.fkErrors, 0);
      assert.equal(resRemote.verification.integrityCheckExecuted, false);
      assert.equal(resRemote.verification.integrityOk, null);
      assert.notEqual(resRemote.verification.integrityOk, true);
      assert.equal(resRemote.verification.integrityCheckMode, "d1-remote-pragma-unsupported");
      assert.match(String(resRemote.verification.remoteIntegrityNote || ""), /SQLITE_AUTH/);
      assert.ok(remoteSim.seenSql.some((q) => /PRAGMA\s+foreign_key_check/i.test(q)));
      assert.ok(!remoteSim.seenSql.some((q) => /PRAGMA\s+integrity_check/i.test(q)));
      remoteSim.sqlite.close();
    }

    // 4. wrangler-remote-d1: fail-closed when PRAGMA foreign_key_check reports FK violation or invalid result
    {
      const fkFailSim = createRemoteSimDriver({
        fkOverrideResults: [
          {
            results: [{ table: "site_content", rowid: 1, parent: "admin_users", fkid: 0 }],
            success: true,
          },
        ],
      });
      const resFkFail = await runProductionMigrationExecutor(
        {
          input: bundlePath,
          manifest: manifestPath,
          expectedSha256: "",
          target: "production",
          env: "production",
          db: "kronabel-db",
          mode: "execute",
          confirm: REQUIRED_EXECUTE_CONFIRMATION,
          writeFreeze: createTestWriteFreeze("kronabel-db", "worker-maintenance-mode"),
          sqliteFile: "",
          artifactDir: path.join(tmpDir, "art-remote-fk"),
          snapshotOut: "",
          ledgerOut: "",
          reportOut: "",
          wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
          allowDetachedManifest: false,
        },
        { driverOverride: fkFailSim.driver }
      );
      assert.equal(resFkFail.status, "FAILED");
      assert.equal(resFkFail.verification.fkErrors, 1);
      assert.equal(resFkFail.verification.passed, false);
      fkFailSim.sqlite.close();
    }

    // 5. wrangler-remote-d1: fail-closed when PRAGMA foreign_key_check throws or feedback/setting row mismatches
    {
      const drvErrSim = createRemoteSimDriver({
        fkOverrideResults: [{ results: [], success: false }],
      });
      const resFkInvalid = await runProductionMigrationExecutor(
        {
          input: bundlePath,
          manifest: manifestPath,
          expectedSha256: "",
          target: "production",
          env: "production",
          db: "kronabel-db",
          mode: "execute",
          confirm: REQUIRED_EXECUTE_CONFIRMATION,
          writeFreeze: createTestWriteFreeze("kronabel-db", "worker-maintenance-mode"),
          sqliteFile: "",
          artifactDir: path.join(tmpDir, "art-remote-fkinv"),
          snapshotOut: "",
          ledgerOut: "",
          reportOut: "",
          wranglerConfig: UNROUTED_TEST_WRANGLER_PATH,
          allowDetachedManifest: false,
        },
        { driverOverride: drvErrSim.driver }
      );
      assert.equal(resFkInvalid.status, "FAILED");
      assert.equal(resFkInvalid.verification.fkCheckOk, false);
      assert.equal(resFkInvalid.verification.passed, false);
      drvErrSim.sqlite.close();
    }

    // 6. Direct verifyPostImportIntegrityViaDriver() checks setting/history/feedback row mismatches too
    {
      const rowMismatchSim = createRemoteSimDriver();
      const validated = validateProductionMigrationBundle(
        createSampleValidBundle({ includeHistoryAndFeedback: true })
      );
      for (const st of buildOrderedExecutionSteps(validated)) {
        rowMismatchSim.driver.execSqlStatement(st.sql);
      }
      rowMismatchSim.sqlite
        .prepare("UPDATE feedback SET message = 'Mutasi tidak cocok' WHERE id = ?")
        .run(validated.feedbackRows[0].id);
      rowMismatchSim.sqlite
        .prepare("UPDATE site_settings SET description = 'Desc berubah' WHERE key = 'donation'")
        .run();

      const emptyBefore = {
        adminUsers: [],
        siteSettings: [],
        siteContent: [],
        contentHistory: [],
        feedback: [],
      };
      const ver = verifyPostImportIntegrityViaDriver(rowMismatchSim.driver, validated, emptyBefore);
      assert.equal(ver.passed, false);
      assert.equal(ver.integrityOk, null);
      assert.ok(ver.canonicalBlockers.some((b) => b.reason === "NON_CANONICAL_SETTING_CONFLICT"));
      assert.ok(ver.canonicalBlockers.some((b) => b.reason === "FEEDBACK_ROW_MISMATCH"));
      rowMismatchSim.sqlite.close();
    }
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore transient Windows NTFS lock
    }
  }
});
