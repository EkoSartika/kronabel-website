import { createHash } from "node:crypto";
import type { D1Database } from "@/types/cloudflare-bindings";
import type {
  FeedbackCategory,
  FeedbackRecord,
  FeedbackStatus,
} from "@/types/cms";
import { isValidEmailFormat } from "@/lib/db/sql-helpers";

const VALID_CATEGORIES = new Set<FeedbackCategory>([
  "saran",
  "kritik",
  "bug",
  "fitur",
  "lainnya",
]);
const VALID_STATUSES = new Set<FeedbackStatus>([
  "baru",
  "dibaca",
  "diproses",
  "selesai",
]);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RawFeedbackExportRow {
  id?: unknown;
  name?: unknown;
  email?: unknown;
  category?: unknown;
  message?: unknown;
  status?: unknown;
  ip_hash?: unknown;
  user_agent?: unknown;
  created_at?: unknown;
  updated_at?: unknown;
}

export interface FeedbackValidationIssue {
  rowIndex: number;
  id: string | null;
  field: string;
  reason: string;
}

export interface FeedbackBreakdownSummary {
  total: number;
  byStatus: Record<FeedbackStatus, number>;
  byCategory: Record<FeedbackCategory, number>;
  minCreatedAt: string | null;
  maxCreatedAt: string | null;
}

export interface ParsedFeedbackExport {
  format: "json-envelope" | "json-array" | "csv";
  sha256: string;
  declaredRowCount: number | null;
  rowCountMismatch: boolean;
  checksumMismatch: boolean;
  rawRows: RawFeedbackExportRow[];
}

export interface ValidatedFeedbackExport {
  format: "json-envelope" | "json-array" | "csv";
  sha256: string;
  declaredRowCount: number | null;
  rowCountMismatch: boolean;
  checksumMismatch: boolean;
  totalSourceRows: number;
  validRows: FeedbackRecord[];
  invalidIssues: FeedbackValidationIssue[];
  duplicateSourceIds: string[];
  contentDuplicateWarnings: Array<{
    duplicateOfRowIndex: number;
    rowIndex: number;
    id: string;
    category: FeedbackCategory;
  }>;
  timestampOrderWarnings: Array<{
    rowIndex: number;
    id: string;
  }>;
  sourceSummary: FeedbackBreakdownSummary;
}

export interface D1FeedbackSnapshot {
  total: number;
  byStatus: Record<FeedbackStatus, number>;
  byCategory: Record<FeedbackCategory, number>;
  unreadCount: number;
  ids: Set<string>;
}

export interface FeedbackDryRunPlan {
  canExecute: boolean;
  blockingReasons: string[];
  targetBeforeTotal: number;
  sourceTotalRows: number;
  validSourceCount: number;
  invalidRowCount: number;
  duplicateSourceIdCount: number;
  wouldInsertRows: FeedbackRecord[];
  wouldInsertIds: string[];
  wouldSkipExistingIds: string[];
  projectedAfterTotal: number;
  projectedByStatus: Record<FeedbackStatus, number>;
  projectedByCategory: Record<FeedbackCategory, number>;
}

export interface FeedbackExecutionResult {
  executed: boolean;
  insertedIds: string[];
  skippedExistingIds: string[];
  batchCount: number;
}

export interface FeedbackReconciliationResult {
  passed: boolean;
  mismatches: string[];
  expectedTotal: number;
  actualTotal: number;
  expectedUnreadCount: number;
  actualUnreadCount: number;
}

function emptyStatusCounts(): Record<FeedbackStatus, number> {
  return { baru: 0, dibaca: 0, diproses: 0, selesai: 0 };
}

function emptyCategoryCounts(): Record<FeedbackCategory, number> {
  return { saran: 0, kritik: 0, bug: 0, fitur: 0, lainnya: 0 };
}

export function computeSha256Hex(rawContent: string | Uint8Array): string {
  return createHash("sha256").update(rawContent).digest("hex");
}

function normalizeOptionalText(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeTimestampIsoUtc(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  // Tangani format Postgres "YYYY-MM-DD HH:mm:ss(.ffffff)+00" yang memakai spasi sebagai pemisah.
  let normalizedInput = trimmed;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(normalizedInput)) {
    normalizedInput = normalizedInput.replace(" ", "T");
  }
  if (/[+-]\d{2}$/.test(normalizedInput)) {
    normalizedInput = `${normalizedInput}:00`;
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(normalizedInput)) {
    normalizedInput = `${normalizedInput}Z`;
  }

  const parsed = new Date(normalizedInput);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString();
}

/**
 * Parser CSV sesuai RFC-4180 yang mendukung UTF-8 BOM, field dikutip tanda petik,
 * koma di dalam petik, escape petik ganda `""`, dan newline di dalam field pesan.
 */
export function parseCsvToFeedbackRows(rawCsv: string): RawFeedbackExportRow[] {
  const cleanCsv = rawCsv.replace(/^\uFEFF/, "");
  const matrix: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < cleanCsv.length; i += 1) {
    const ch = cleanCsv[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleanCsv[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      if (cleanCsv[i + 1] === "\n") {
        i += 1;
      }
      row.push(field);
      matrix.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      matrix.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new Error("CSV_PARSE_ERROR: Ditemukan tanda petik yang tidak ditutup.");
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    matrix.push(row);
  }

  const nonEmptyRows = matrix.filter(
    (cells) => cells.length > 1 || (cells.length === 1 && cells[0].trim() !== "")
  );
  if (nonEmptyRows.length === 0) {
    return [];
  }

  const headers = nonEmptyRows[0].map((h) => h.trim());
  return nonEmptyRows.slice(1).map((cells) => {
    const record: Record<string, string | null> = {};
    for (let idx = 0; idx < headers.length; idx += 1) {
      const colName = headers[idx];
      if (!colName) continue;
      const cell = cells[idx] ?? "";
      record[colName] = cell === "" || cell.toUpperCase() === "NULL" ? null : cell;
    }
    return record as RawFeedbackExportRow;
  });
}

export function parseFeedbackExportContent(
  rawText: string,
  options: {
    formatHint?: "json" | "csv";
    expectedSha256?: string | null;
  } = {}
): ParsedFeedbackExport {
  const sha256 = computeSha256Hex(rawText);
  const checksumMismatch = Boolean(
    options.expectedSha256 &&
      options.expectedSha256.trim().toLowerCase() !== sha256.toLowerCase()
  );

  const trimmed = rawText.replace(/^\uFEFF/, "").trim();
  const looksJson =
    options.formatHint === "json" ||
    (options.formatHint !== "csv" &&
      (trimmed.startsWith("{") || trimmed.startsWith("[")));

  if (looksJson) {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) {
      return {
        format: "json-array",
        sha256,
        declaredRowCount: null,
        rowCountMismatch: false,
        checksumMismatch,
        rawRows: parsed as RawFeedbackExportRow[],
      };
    }
    if (parsed && typeof parsed === "object" && Array.isArray((parsed as { rows?: unknown }).rows)) {
      const envelope = parsed as { row_count?: unknown; rows: RawFeedbackExportRow[] };
      const declared =
        typeof envelope.row_count === "number" ? envelope.row_count : null;
      return {
        format: "json-envelope",
        sha256,
        declaredRowCount: declared,
        rowCountMismatch: declared !== null && declared !== envelope.rows.length,
        checksumMismatch,
        rawRows: envelope.rows,
      };
    }
    throw new Error("INVALID_EXPORT_FORMAT: JSON harus berupa array atau objek dengan properti rows.");
  }

  const csvRows = parseCsvToFeedbackRows(rawText);
  return {
    format: "csv",
    sha256,
    declaredRowCount: null,
    rowCountMismatch: false,
    checksumMismatch,
    rawRows: csvRows,
  };
}

export function summarizeFeedbackRows(rows: readonly FeedbackRecord[]): FeedbackBreakdownSummary {
  const byStatus = emptyStatusCounts();
  const byCategory = emptyCategoryCounts();
  let minCreatedAt: string | null = null;
  let maxCreatedAt: string | null = null;

  for (const row of rows) {
    byStatus[row.status] += 1;
    byCategory[row.category] += 1;
    if (minCreatedAt === null || row.created_at < minCreatedAt) {
      minCreatedAt = row.created_at;
    }
    if (maxCreatedAt === null || row.created_at > maxCreatedAt) {
      maxCreatedAt = row.created_at;
    }
  }

  return {
    total: rows.length,
    byStatus,
    byCategory,
    minCreatedAt,
    maxCreatedAt,
  };
}

function validateSingleRawRow(
  raw: RawFeedbackExportRow,
  rowIndex: number
): { record: FeedbackRecord | null; issues: FeedbackValidationIssue[] } {
  const issues: FeedbackValidationIssue[] = [];
  const rawId = typeof raw?.id === "string" ? raw.id.trim().toLowerCase() : "";
  const safeId = UUID_REGEX.test(rawId) ? rawId : null;

  if (!safeId) {
    issues.push({
      rowIndex,
      id: rawId || null,
      field: "id",
      reason: "ID tidak valid atau bukan format UUID.",
    });
  }

  const name = normalizeOptionalText(raw?.name);
  if (raw?.name !== null && raw?.name !== undefined && typeof raw.name !== "string") {
    issues.push({ rowIndex, id: safeId, field: "name", reason: "Tipe kolom name harus string atau null." });
  } else if (name && name.length > 100) {
    issues.push({ rowIndex, id: safeId, field: "name", reason: "Panjang name melebihi 100 karakter." });
  }

  const email = normalizeOptionalText(raw?.email);
  if (raw?.email !== null && raw?.email !== undefined && typeof raw.email !== "string") {
    issues.push({ rowIndex, id: safeId, field: "email", reason: "Tipe kolom email harus string atau null." });
  } else if (email && !isValidEmailFormat(email)) {
    issues.push({ rowIndex, id: safeId, field: "email", reason: "Format atau panjang email tidak valid (maks 100 karakter)." });
  }

  const category = typeof raw?.category === "string" ? raw.category.trim().toLowerCase() : "";
  if (!VALID_CATEGORIES.has(category as FeedbackCategory)) {
    issues.push({ rowIndex, id: safeId, field: "category", reason: "Kategori di luar whitelist yang diizinkan." });
  }

  const message = typeof raw?.message === "string" ? raw.message.trim() : "";
  if (typeof raw?.message !== "string") {
    issues.push({ rowIndex, id: safeId, field: "message", reason: "Pesan masukan wajib bertipe string." });
  } else if (message.length < 5 || message.length > 3000) {
    issues.push({ rowIndex, id: safeId, field: "message", reason: "Panjang pesan harus antara 5 hingga 3000 karakter." });
  }

  const status = typeof raw?.status === "string" ? raw.status.trim().toLowerCase() : "";
  if (!VALID_STATUSES.has(status as FeedbackStatus)) {
    issues.push({ rowIndex, id: safeId, field: "status", reason: "Status di luar nilai ('baru','dibaca','diproses','selesai')." });
  }

  const ipHash = normalizeOptionalText(raw?.ip_hash);
  if (raw?.ip_hash !== null && raw?.ip_hash !== undefined && typeof raw.ip_hash !== "string") {
    issues.push({ rowIndex, id: safeId, field: "ip_hash", reason: "Tipe kolom ip_hash harus string atau null." });
  } else if (ipHash && ipHash.length > 64) {
    issues.push({ rowIndex, id: safeId, field: "ip_hash", reason: "Panjang ip_hash melebihi 64 karakter." });
  }

  const userAgent = normalizeOptionalText(raw?.user_agent);
  if (raw?.user_agent !== null && raw?.user_agent !== undefined && typeof raw.user_agent !== "string") {
    issues.push({ rowIndex, id: safeId, field: "user_agent", reason: "Tipe kolom user_agent harus string atau null." });
  } else if (userAgent && userAgent.length > 200) {
    issues.push({ rowIndex, id: safeId, field: "user_agent", reason: "Panjang user_agent melebihi 200 karakter." });
  }

  const createdAt = normalizeTimestampIsoUtc(raw?.created_at);
  if (!createdAt) {
    issues.push({ rowIndex, id: safeId, field: "created_at", reason: "Timestamp created_at tidak valid." });
  }

  const updatedAt = normalizeTimestampIsoUtc(raw?.updated_at);
  if (!updatedAt) {
    issues.push({ rowIndex, id: safeId, field: "updated_at", reason: "Timestamp updated_at tidak valid." });
  }

  if (issues.length > 0 || !safeId || !createdAt || !updatedAt) {
    return { record: null, issues };
  }

  return {
    record: {
      id: safeId,
      name,
      email,
      category: category as FeedbackCategory,
      message,
      status: status as FeedbackStatus,
      ip_hash: ipHash,
      user_agent: userAgent,
      created_at: createdAt,
      updated_at: updatedAt,
    },
    issues: [],
  };
}

export function validateAndNormalizeFeedbackExport(
  parsed: ParsedFeedbackExport
): ValidatedFeedbackExport {
  const validRows: FeedbackRecord[] = [];
  const invalidIssues: FeedbackValidationIssue[] = [];
  const seenIds = new Set<string>();
  const duplicateSourceIdSet = new Set<string>();
  const seenContentMap = new Map<string, number>();
  const contentDuplicateWarnings: ValidatedFeedbackExport["contentDuplicateWarnings"] = [];
  const timestampOrderWarnings: ValidatedFeedbackExport["timestampOrderWarnings"] = [];

  for (let i = 0; i < parsed.rawRows.length; i += 1) {
    const { record, issues } = validateSingleRawRow(parsed.rawRows[i], i);
    if (!record) {
      invalidIssues.push(...issues);
      continue;
    }

    if (seenIds.has(record.id)) {
      duplicateSourceIdSet.add(record.id);
      continue;
    }
    seenIds.add(record.id);

    if (record.updated_at < record.created_at) {
      timestampOrderWarnings.push({ rowIndex: i, id: record.id });
    }

    const contentKey = `${record.category}|${(record.email || "").toLowerCase()}|${record.message}`;
    const existingRowIndex = seenContentMap.get(contentKey);
    if (existingRowIndex !== undefined) {
      contentDuplicateWarnings.push({
        duplicateOfRowIndex: existingRowIndex,
        rowIndex: i,
        id: record.id,
        category: record.category,
      });
    } else {
      seenContentMap.set(contentKey, i);
    }

    validRows.push(record);
  }

  return {
    format: parsed.format,
    sha256: parsed.sha256,
    declaredRowCount: parsed.declaredRowCount,
    rowCountMismatch: parsed.rowCountMismatch,
    checksumMismatch: parsed.checksumMismatch,
    totalSourceRows: parsed.rawRows.length,
    validRows,
    invalidIssues,
    duplicateSourceIds: Array.from(duplicateSourceIdSet),
    contentDuplicateWarnings,
    timestampOrderWarnings,
    sourceSummary: summarizeFeedbackRows(validRows),
  };
}

export async function readD1FeedbackSnapshot(db: D1Database): Promise<D1FeedbackSnapshot> {
  const [totalRow, statusRows, categoryRows, idRows] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS total FROM feedback").first<{ total: number }>(),
    db.prepare("SELECT status, COUNT(*) AS count FROM feedback GROUP BY status").all<{
      status: FeedbackStatus;
      count: number;
    }>(),
    db.prepare("SELECT category, COUNT(*) AS count FROM feedback GROUP BY category").all<{
      category: FeedbackCategory;
      count: number;
    }>(),
    db.prepare("SELECT id FROM feedback").all<{ id: string }>(),
  ]);

  const byStatus = emptyStatusCounts();
  for (const row of statusRows.results || []) {
    if (VALID_STATUSES.has(row.status)) {
      byStatus[row.status] = Number(row.count ?? 0);
    }
  }

  const byCategory = emptyCategoryCounts();
  for (const row of categoryRows.results || []) {
    if (VALID_CATEGORIES.has(row.category)) {
      byCategory[row.category] = Number(row.count ?? 0);
    }
  }

  const ids = new Set<string>();
  for (const row of idRows.results || []) {
    if (row.id) {
      ids.add(row.id.toLowerCase());
    }
  }

  return {
    total: Number(totalRow?.total ?? 0),
    byStatus,
    byCategory,
    unreadCount: byStatus.baru,
    ids,
  };
}

export function buildFeedbackDryRunPlan(
  validated: ValidatedFeedbackExport,
  targetBefore: D1FeedbackSnapshot
): FeedbackDryRunPlan {
  const blockingReasons: string[] = [];
  if (validated.checksumMismatch) {
    blockingReasons.push("SHA-256 export tidak cocok dengan manifest.");
  }
  if (validated.rowCountMismatch) {
    blockingReasons.push("Jumlah rows tidak cocok dengan row_count pada metadata export.");
  }
  if (validated.invalidIssues.length > 0) {
    blockingReasons.push(`Ditemukan ${validated.invalidIssues.length} pelanggaran validasi field.`);
  }
  if (validated.duplicateSourceIds.length > 0) {
    blockingReasons.push(`Ditemukan ${validated.duplicateSourceIds.length} duplikasi ID di dalam file sumber.`);
  }

  const wouldInsertRows: FeedbackRecord[] = [];
  const wouldSkipExistingIds: string[] = [];
  const projectedByStatus = { ...targetBefore.byStatus };
  const projectedByCategory = { ...targetBefore.byCategory };

  for (const row of validated.validRows) {
    if (targetBefore.ids.has(row.id)) {
      wouldSkipExistingIds.push(row.id);
    } else {
      wouldInsertRows.push(row);
      projectedByStatus[row.status] += 1;
      projectedByCategory[row.category] += 1;
    }
  }

  return {
    canExecute: blockingReasons.length === 0,
    blockingReasons,
    targetBeforeTotal: targetBefore.total,
    sourceTotalRows: validated.totalSourceRows,
    validSourceCount: validated.validRows.length,
    invalidRowCount: validated.invalidIssues.length,
    duplicateSourceIdCount: validated.duplicateSourceIds.length,
    wouldInsertRows,
    wouldInsertIds: wouldInsertRows.map((row) => row.id),
    wouldSkipExistingIds,
    projectedAfterTotal: targetBefore.total + wouldInsertRows.length,
    projectedByStatus,
    projectedByCategory,
  };
}

function escapeSqlLiteral(value: string | null): string {
  if (value === null) {
    return "NULL";
  }
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * Menghasilkan SQL impor deterministik dan idempotent memakai `ON CONFLICT(id) DO NOTHING`
 * sehingga data eksisting tidak pernah ditimpa dan kesalahan CHECK tetap ditolak keras.
 */
export function buildFeedbackInsertSql(rows: readonly FeedbackRecord[]): string {
  if (rows.length === 0) {
    return "-- Tidak ada baris feedback baru untuk disisipkan.\n";
  }

  const statements = rows.map(
    (row) =>
      `INSERT INTO feedback (id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at) VALUES (${escapeSqlLiteral(row.id)}, ${escapeSqlLiteral(row.name)}, ${escapeSqlLiteral(row.email)}, ${escapeSqlLiteral(row.category)}, ${escapeSqlLiteral(row.message)}, ${escapeSqlLiteral(row.status)}, ${escapeSqlLiteral(row.ip_hash)}, ${escapeSqlLiteral(row.user_agent)}, ${escapeSqlLiteral(row.created_at)}, ${escapeSqlLiteral(row.updated_at)}) ON CONFLICT(id) DO NOTHING;`
  );
  return `${statements.join("\n")}\n`;
}

export function buildTargetedRollbackSql(insertedIds: readonly string[]): string {
  if (insertedIds.length === 0) {
    return "-- Tidak ada ID hasil impor yang perlu di-rollback.\n";
  }
  const chunks: string[] = [];
  const chunkSize = 50;
  for (let i = 0; i < insertedIds.length; i += chunkSize) {
    const slice = insertedIds.slice(i, i + chunkSize).map((id) => escapeSqlLiteral(id));
    chunks.push(`DELETE FROM feedback WHERE id IN (${slice.join(", ")});`);
  }
  return `${chunks.join("\n")}\n`;
}

export async function executeFeedbackImportOnD1(
  db: D1Database,
  plan: FeedbackDryRunPlan,
  batchSize = 25
): Promise<FeedbackExecutionResult> {
  if (!plan.canExecute) {
    throw new Error(`DRY_RUN_BLOCKED: ${plan.blockingReasons.join("; ")}`);
  }

  const safeBatchSize = Math.max(1, Math.min(100, Math.floor(batchSize)));
  const insertedIds: string[] = [];
  const skippedExistingIds = [...plan.wouldSkipExistingIds];
  let batchCount = 0;

  const sql = `INSERT INTO feedback (
    id, name, email, category, message, status, ip_hash, user_agent, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO NOTHING`;

  for (let i = 0; i < plan.wouldInsertRows.length; i += safeBatchSize) {
    const chunk = plan.wouldInsertRows.slice(i, i + safeBatchSize);
    const statements = chunk.map((row) =>
      db
        .prepare(sql)
        .bind(
          row.id,
          row.name,
          row.email,
          row.category,
          row.message,
          row.status,
          row.ip_hash,
          row.user_agent,
          row.created_at,
          row.updated_at
        )
    );
    const results = await db.batch(statements);
    batchCount += 1;

    for (let j = 0; j < results.length; j += 1) {
      const changes = Number(results[j]?.meta?.changes ?? 0);
      if (changes > 0) {
        insertedIds.push(chunk[j].id);
      } else {
        skippedExistingIds.push(chunk[j].id);
      }
    }
  }

  return {
    executed: true,
    insertedIds,
    skippedExistingIds,
    batchCount,
  };
}

export function reconcileFeedbackMigration(
  plan: FeedbackDryRunPlan,
  afterSnapshot: D1FeedbackSnapshot
): FeedbackReconciliationResult {
  const mismatches: string[] = [];

  if (afterSnapshot.total !== plan.projectedAfterTotal) {
    mismatches.push(
      `Total akhir tidak cocok: diharapkan ${plan.projectedAfterTotal}, aktual ${afterSnapshot.total}.`
    );
  }

  for (const status of VALID_STATUSES) {
    const expected = plan.projectedByStatus[status];
    const actual = afterSnapshot.byStatus[status];
    if (expected !== actual) {
      mismatches.push(
        `Jumlah status '${status}' tidak cocok: diharapkan ${expected}, aktual ${actual}.`
      );
    }
  }

  for (const category of VALID_CATEGORIES) {
    const expected = plan.projectedByCategory[category];
    const actual = afterSnapshot.byCategory[category];
    if (expected !== actual) {
      mismatches.push(
        `Jumlah kategori '${category}' tidak cocok: diharapkan ${expected}, aktual ${actual}.`
      );
    }
  }

  const expectedUnread = plan.projectedByStatus.baru;
  if (afterSnapshot.unreadCount !== expectedUnread) {
    mismatches.push(
      `unreadCount tidak cocok: diharapkan ${expectedUnread}, aktual ${afterSnapshot.unreadCount}.`
    );
  }

  return {
    passed: mismatches.length === 0,
    mismatches,
    expectedTotal: plan.projectedAfterTotal,
    actualTotal: afterSnapshot.total,
    expectedUnreadCount: expectedUnread,
    actualUnreadCount: afterSnapshot.unreadCount,
  };
}
