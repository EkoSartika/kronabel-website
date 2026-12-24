import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const target = path.join(projectRoot, "src", specifier.slice(2));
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
    }
    return nextResolve(specifier, context);
  },
});

const {
  buildFeedbackDryRunPlan,
  buildFeedbackInsertSql,
  buildTargetedRollbackSql,
  parseFeedbackExportContent,
  validateAndNormalizeFeedbackExport,
} = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/db/feedback-migration.ts")).href
);

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

function readEmptySnapshot() {
  return {
    total: 0,
    byStatus: { baru: 0, dibaca: 0, diproses: 0, selesai: 0 },
    byCategory: { saran: 0, kritik: 0, bug: 0, fitur: 0, lainnya: 0 },
    unreadCount: 0,
    ids: new Set(),
  };
}

function readPreviewSnapshotViaWrangler() {
  const query = [
    "SELECT COUNT(*) AS total FROM feedback;",
    "SELECT status, COUNT(*) AS count FROM feedback GROUP BY status;",
    "SELECT category, COUNT(*) AS count FROM feedback GROUP BY category;",
    "SELECT id FROM feedback;",
  ].join(" ");

  const wranglerBin = path.join(projectRoot, "node_modules/wrangler/bin/wrangler.js");
  const raw = execFileSync(
    process.execPath,
    [
      wranglerBin,
      "d1",
      "execute",
      "kronabel-db-preview",
      "--env",
      "preview",
      "--remote",
      "--json",
      "--command",
      query,
    ],
    {
      cwd: projectRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  const parsed = JSON.parse(raw);
  const byStatus = { baru: 0, dibaca: 0, diproses: 0, selesai: 0 };
  const byCategory = { saran: 0, kritik: 0, bug: 0, fitur: 0, lainnya: 0 };
  const ids = new Set();

  const total = Number(parsed?.[0]?.results?.[0]?.total ?? 0);
  for (const row of parsed?.[1]?.results || []) {
    if (row.status in byStatus) byStatus[row.status] = Number(row.count ?? 0);
  }
  for (const row of parsed?.[2]?.results || []) {
    if (row.category in byCategory) byCategory[row.category] = Number(row.count ?? 0);
  }
  for (const row of parsed?.[3]?.results || []) {
    if (row.id) ids.add(String(row.id).toLowerCase());
  }

  return {
    total,
    byStatus,
    byCategory,
    unreadCount: byStatus.baru,
    ids,
  };
}

function run() {
  const args = parseCliArgs(process.argv.slice(2));
  const inputPath = typeof args.input === "string" ? path.resolve(args.input) : null;
  if (!inputPath || !fs.existsSync(inputPath)) {
    console.error("ERROR: Parameter --input wajib menunjuk file export JSON/CSV yang ada.");
    process.exit(1);
  }

  let expectedSha256 = typeof args["expected-sha256"] === "string" ? args["expected-sha256"] : null;
  if (!expectedSha256 && typeof args.manifest === "string" && fs.existsSync(args.manifest)) {
    const manifestData = JSON.parse(fs.readFileSync(args.manifest, "utf8"));
    expectedSha256 = manifestData?.sha256 || manifestData?.file_sha256 || null;
  }

  const rawText = fs.readFileSync(inputPath, "utf8");
  const formatHint = inputPath.toLowerCase().endsWith(".csv") ? "csv" : "json";
  const parsed = parseFeedbackExportContent(rawText, { formatHint, expectedSha256 });
  const validated = validateAndNormalizeFeedbackExport(parsed);

  const target = typeof args.target === "string" ? args.target : "empty-baseline";
  const targetSnapshot =
    target === "preview" ? readPreviewSnapshotViaWrangler() : readEmptySnapshot();

  const plan = buildFeedbackDryRunPlan(validated, targetSnapshot);
  const dryRunSummary = {
    mode: args.execute ? "execute-sql-generation" : "dry-run",
    target,
    format: validated.format,
    sha256: validated.sha256,
    checksumMismatch: validated.checksumMismatch,
    rowCountMismatch: validated.rowCountMismatch,
    canExecute: plan.canExecute,
    blockingReasons: plan.blockingReasons,
    targetBeforeTotal: plan.targetBeforeTotal,
    sourceTotalRows: plan.sourceTotalRows,
    validSourceCount: plan.validSourceCount,
    invalidRowCount: plan.invalidRowCount,
    invalidIssues: validated.invalidIssues,
    duplicateSourceIds: validated.duplicateSourceIds,
    contentDuplicateWarningCount: validated.contentDuplicateWarnings.length,
    timestampOrderWarningCount: validated.timestampOrderWarnings.length,
    wouldInsertCount: plan.wouldInsertRows.length,
    wouldSkipExistingCount: plan.wouldSkipExistingIds.length,
    projectedAfterTotal: plan.projectedAfterTotal,
    sourceSummary: validated.sourceSummary,
    projectedByStatus: plan.projectedByStatus,
    projectedByCategory: plan.projectedByCategory,
    wouldInsertIds: plan.wouldInsertIds,
    wouldSkipExistingIds: plan.wouldSkipExistingIds,
  };

  if (typeof args["report-out"] === "string") {
    fs.mkdirSync(path.dirname(path.resolve(args["report-out"])), { recursive: true });
    fs.writeFileSync(path.resolve(args["report-out"]), JSON.stringify(dryRunSummary, null, 2), "utf8");
  }

  if (args.execute && !plan.canExecute) {
    console.error(JSON.stringify(dryRunSummary, null, 2));
    process.exit(2);
  }

  if (args.execute && typeof args["sql-out"] === "string") {
    fs.mkdirSync(path.dirname(path.resolve(args["sql-out"])), { recursive: true });
    fs.writeFileSync(
      path.resolve(args["sql-out"]),
      buildFeedbackInsertSql(plan.wouldInsertRows),
      "utf8"
    );
  }

  if (args.execute && typeof args["rollback-sql-out"] === "string") {
    fs.mkdirSync(path.dirname(path.resolve(args["rollback-sql-out"])), { recursive: true });
    fs.writeFileSync(
      path.resolve(args["rollback-sql-out"]),
      buildTargetedRollbackSql(plan.wouldInsertIds),
      "utf8"
    );
  }

  console.log(JSON.stringify(dryRunSummary, null, 2));
}

run();
