import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/server") {
      return {
        url: pathToFileURL(path.join(projectRoot, "node_modules/next/server.js")).href,
        shortCircuit: true,
      };
    }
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

const { clearAccessJwksCache } = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/auth/cloudflare-access.ts")).href
);
const { authenticateAccessAdmin, authorizeAccessPermission } = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/auth/d1-access-auth.ts")).href
);
const {
  createAdminUser,
  listPublicAdminUsers,
  tryInsertFirstSuperadmin,
  updateAdminUserRoleOrActive,
} = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/db/repositories/admin-users.ts")).href
);
const { saveSiteContentWithHistory, listSiteContentsForAdmin } = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/db/repositories/content.ts")).href
);
const {
  insertPublicFeedback,
  queryFeedbackForAdmin,
  updateFeedbackStatus,
  deleteFeedbackById,
} = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/db/repositories/feedback.ts")).href
);
const { upsertSiteSetting, getAllSiteSettingsForAdmin } = await import(
  pathToFileURL(path.join(projectRoot, "src/lib/db/repositories/settings.ts")).href
);

function readRepoFile(relativePath) {
  return fs.readFileSync(path.join(projectRoot, relativePath), "utf8");
}

function createSqliteD1Adapter() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");

  const migrationInit = readRepoFile("d1/migrations/0001_kronabel_d1_init.sql");
  const migrationSeed = readRepoFile("d1/migrations/0002_kronabel_d1_seed_v125.sql");
  sqlite.exec(migrationInit);
  sqlite.exec(migrationSeed);

  class BoundStmt {
    constructor(sql, values = []) {
      this.sql = sql;
      this.values = values;
    }
    bind(...args) {
      return new BoundStmt(this.sql, args);
    }
    async first() {
      const stmt = sqlite.prepare(this.sql);
      const row = stmt.get(...this.values);
      return row ?? null;
    }
    async all() {
      const stmt = sqlite.prepare(this.sql);
      const results = stmt.all(...this.values);
      return { results, success: true, meta: {} };
    }
    async run() {
      const stmt = sqlite.prepare(this.sql);
      const info = stmt.run(...this.values);
      return {
        results: [],
        success: true,
        meta: {
          changes: Number(info.changes ?? 0),
          last_row_id: Number(info.lastInsertRowid ?? 0),
        },
      };
    }
  }

  return {
    sqlite,
    d1: {
      prepare(sql) {
        return new BoundStmt(sql);
      },
      async batch(statements) {
        const out = [];
        sqlite.exec("BEGIN");
        try {
          for (const st of statements) {
            out.push(await st.run());
          }
          sqlite.exec("COMMIT");
          return out;
        } catch (err) {
          sqlite.exec("ROLLBACK");
          throw err;
        }
      },
      async exec(sql) {
        sqlite.exec(sql);
        return { count: 1, duration: 0 };
      },
    },
  };
}

const TEST_TEAM_DOMAIN = "https://damp-butterfly-b44a.cloudflareaccess.com";
const TEST_AUD = "f368c36e2e3f57f695fbde526b9047767060c67170a480faf4c56110addc26e2";
const NOW_MS = Date.UTC(2026, 11, 24, 15, 0, 0);
const NOW_SEC = Math.floor(NOW_MS / 1000);

async function makeKeyAndJwks(kid = "phase14c2-kid") {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"]
  );
  const publicJwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
  const jwksFetch = async () =>
    new Response(
      JSON.stringify({
        keys: [{ ...publicJwk, kid, use: "sig", alg: "RS256" }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  return { keyPair, kid, jwksFetch };
}

async function signJwt(privateKey, kid, payload) {
  const headerB64 = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT", kid })).toString("base64url");
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signingInput = `${headerB64}.${payloadB64}`;
  const sig = await crypto.subtle.sign(
    { name: "RSASSA-PKCS1-v1_5" },
    privateKey,
    new TextEncoder().encode(signingInput)
  );
  return `${signingInput}.${Buffer.from(sig).toString("base64url")}`;
}

test("Phase 14C.2 - End-to-end RS256 Access + D1 RBAC across superadmin, admin, and editor", async () => {
  clearAccessJwksCache();
  const { d1 } = createSqliteD1Adapter();
  const { keyPair, kid, jwksFetch } = await makeKeyAndJwks();
  const envOverride = { ACCESS_TEAM_DOMAIN: TEST_TEAM_DOMAIN, ACCESS_POLICY_AUD: TEST_AUD };

  // Seed 3 non-login users: superadmin, admin, editor
  const bootstrap = await tryInsertFirstSuperadmin(d1, {
    email: "sartikamuhammadeko@gmail.com",
    username: "superadmin",
    passwordHash: "!CF_ACCESS_MANAGED!",
    passwordSalt: "none",
    passwordAlgo: "cloudflare-access-rs256",
    nowMs: NOW_MS,
  });
  assert.equal(bootstrap.created, true);

  await createAdminUser(d1, "superadmin", {
    email: "operator.admin@kronabel.sch.id",
    username: "operator_admin",
    passwordHash: "!CF_ACCESS_MANAGED!",
    passwordSalt: "none",
    passwordAlgo: "cloudflare-access-rs256",
    role: "admin",
    nowMs: NOW_MS,
  });
  await createAdminUser(d1, "superadmin", {
    email: "konten.editor@kronabel.sch.id",
    username: "editor_konten",
    passwordHash: "!CF_ACCESS_MANAGED!",
    passwordSalt: "none",
    passwordAlgo: "cloudflare-access-rs256",
    role: "editor",
    nowMs: NOW_MS,
  });

  const makeAuthHeaders = async (email, expOffset = 3600) => {
    const token = await signJwt(keyPair.privateKey, kid, {
      iss: TEST_TEAM_DOMAIN,
      aud: TEST_AUD,
      email,
      sub: email,
      iat: NOW_SEC - 30,
      exp: NOW_SEC + expOffset,
    });
    return new Headers({ "Cf-Access-Jwt-Assertion": token });
  };

  // 1) Superadmin: full access including users:read & users:manage + content/feedback/settings
  const superHeaders = await makeAuthHeaders("sartikamuhammadeko@gmail.com");
  const superAuth = await authorizeAccessPermission({
    headers: superHeaders,
    permission: "users:manage",
    db: d1,
    envOverride,
    fetchFn: jwksFetch,
    nowMs: NOW_MS,
    useCache: false,
  });
  assert.equal(superAuth.ok, true);
  const usersList = await listPublicAdminUsers(d1, superAuth.user.role);
  assert.equal(usersList.length, 3);

  // 2) Admin: can manage feedback & settings, blocked from users:read / users:manage (403)
  const adminHeaders = await makeAuthHeaders("operator.admin@kronabel.sch.id");
  const adminSettingsPerm = await authorizeAccessPermission({
    headers: adminHeaders,
    permission: "settings:write",
    db: d1,
    envOverride,
    fetchFn: jwksFetch,
    nowMs: NOW_MS,
    useCache: false,
  });
  assert.equal(adminSettingsPerm.ok, true);
  const adminUsersPerm = await authorizeAccessPermission({
    headers: adminHeaders,
    permission: "users:read",
    db: d1,
    envOverride,
    fetchFn: jwksFetch,
    nowMs: NOW_MS,
    useCache: false,
  });
  assert.equal(adminUsersPerm.ok, false);
  assert.equal(adminUsersPerm.status, 403);
  assert.equal(adminUsersPerm.code, "FORBIDDEN_ROLE");

  // 3) Editor: allowed content:write & feedback:read, blocked (403) on settings:write, feedback:update/delete, media:delete, users:*
  const editorHeaders = await makeAuthHeaders("konten.editor@kronabel.sch.id");
  const editorContentPerm = await authorizeAccessPermission({
    headers: editorHeaders,
    permission: "content:write",
    db: d1,
    envOverride,
    fetchFn: jwksFetch,
    nowMs: NOW_MS,
    useCache: false,
  });
  assert.equal(editorContentPerm.ok, true);
  await saveSiteContentWithHistory(d1, editorContentPerm.user.id, editorContentPerm.user.role, {
    key: "home.hero",
    page: "beranda",
    section: "hero",
    title: "Hero Updated",
    content: { heading: "KRONABEL Updated" },
    status: "published",
    nowMs: NOW_MS,
  });
  const savedContents = await listSiteContentsForAdmin(d1, editorContentPerm.user.role, "beranda");
  const updatedHero = savedContents.find((item) => item.key === "home.hero");
  assert.equal(updatedHero?.content.heading, "KRONABEL Updated");

  for (const deniedPerm of ["feedback:update", "feedback:delete", "media:delete", "settings:write", "users:read"]) {
    const deniedRes = await authorizeAccessPermission({
      headers: editorHeaders,
      permission: deniedPerm,
      db: d1,
      envOverride,
      fetchFn: jwksFetch,
      nowMs: NOW_MS,
      useCache: false,
    });
    assert.equal(deniedRes.ok, false, `Editor must be denied ${deniedPerm}`);
    assert.equal(deniedRes.status, 403);
    assert.equal(deniedRes.code, "FORBIDDEN_ROLE");
  }

  // Admin feedback & settings workflow
  const fb = await insertPublicFeedback(d1, {
    name: "Operator Sekolah",
    category: "saran",
    message: "Uji alur masukan admin di D1.",
    nowMs: NOW_MS,
  });
  const fbQuery = await queryFeedbackForAdmin(d1, adminSettingsPerm.user.role, { limit: 10, offset: 0 });
  assert.equal(fbQuery.total, 1);
  assert.equal(fbQuery.unreadCount, 1);
  const patched = await updateFeedbackStatus(d1, adminSettingsPerm.user.role, fb.id, "dibaca", NOW_MS);
  assert.equal(patched?.status, "dibaca");
  const deleted = await deleteFeedbackById(d1, adminSettingsPerm.user.role, fb.id);
  assert.equal(deleted, true);

  await upsertSiteSetting(d1, adminSettingsPerm.user.id, adminSettingsPerm.user.role, {
    key: "general",
    value: { brandName: "KRONABEL", siteUrl: "https://kronabel.vercel.app" },
    nowMs: NOW_MS,
  });
  const allSettings = await getAllSiteSettingsForAdmin(d1, adminSettingsPerm.user.role);
  assert.equal(allSettings.settingsMap.general.brandName, "KRONABEL");

  // 4) Expired session & Deactivated user fail closed immediately
  const expiredHeaders = await makeAuthHeaders("sartikamuhammadeko@gmail.com", -60);
  const expiredAuth = await authenticateAccessAdmin({
    headers: expiredHeaders,
    db: d1,
    envOverride,
    fetchFn: jwksFetch,
    nowMs: NOW_MS,
    useCache: false,
  });
  assert.equal(expiredAuth.ok, false);
  assert.equal(expiredAuth.status, 401);
  assert.equal(expiredAuth.code, "TOKEN_EXPIRED");

  await updateAdminUserRoleOrActive(
    d1,
    bootstrap.user.id,
    "superadmin",
    editorContentPerm.user.id,
    { is_active: false },
    NOW_MS
  );
  const deactivatedAuth = await authenticateAccessAdmin({
    headers: editorHeaders,
    db: d1,
    envOverride,
    fetchFn: jwksFetch,
    nowMs: NOW_MS,
    useCache: false,
  });
  assert.equal(deactivatedAuth.ok, false);
  assert.equal(deactivatedAuth.status, 403);
  assert.equal(deactivatedAuth.code, "ADMIN_INACTIVE");
});

test("Phase 14C.2 Contracts - Legacy login 410, /api/auth/me, /api/admin/users, media 503 fail-closed & AdminShell UX", async () => {
  // 1) Legacy login route returns 410 Gone
  const loginRouteMod = await import(
    pathToFileURL(path.join(projectRoot, "src/app/api/auth/login/route.ts")).href
  );
  const postLoginRes = await loginRouteMod.POST();
  assert.equal(postLoginRes.status, 410);
  const postLoginJson = await postLoginRes.json();
  assert.equal(postLoginJson.code, "LEGACY_AUTH_DISABLED");

  const getLoginRes = await loginRouteMod.GET();
  assert.equal(getLoginRes.status, 410);

  // 2) /api/auth/me contract
  const meCode = readRepoFile("src/app/api/auth/me/route.ts");
  assert.match(meCode, /requireAdminUser\(request\.headers\)/);
  assert.ok(!meCode.includes("password_hash"), "/api/auth/me must never expose password fields");

  // 3) /api/admin/users strict superadmin RBAC
  const usersRouteCode = readRepoFile("src/app/api/admin/users/route.ts");
  assert.match(usersRouteCode, /requireAdminPermission\(request\.headers,\s*"users:read"\)/);
  assert.match(usersRouteCode, /requireAdminPermission\(request\.headers,\s*"users:manage"\)/);
  assert.match(usersRouteCode, /!CF_ACCESS_MANAGED!/);
  assert.match(usersRouteCode, /cloudflare-access-rs256/);

  // 4) /api/admin/media fail-closed 503 STORAGE_UNAVAILABLE after auth check
  const mediaCode = readRepoFile("src/app/api/admin/media/route.ts");
  assert.match(mediaCode, /code:\s*"STORAGE_UNAVAILABLE"/);
  assert.match(mediaCode, /status:\s*503/);
  // Ensure auth comes before storage check in GET, POST, DELETE
  assert.match(mediaCode, /GET[\s\S]*?requireAdminPermission[\s\S]*?resolveStorageOrUnavailable/);
  assert.match(mediaCode, /POST[\s\S]*?requireAdminPermission[\s\S]*?resolveStorageOrUnavailable/);
  assert.match(mediaCode, /DELETE[\s\S]*?requireAdminPermission[\s\S]*?resolveStorageOrUnavailable/);

  // 5) Middleware anti-loop, Access logout & public routes intact
  const middlewareCode = readRepoFile("src/middleware.ts");
  assert.match(middlewareCode, /matcher:\s*\[\s*["']\/admin\/:path\*["']\s*\]/);
  assert.match(middlewareCode, /if\s*\(pathname\s*===\s*["']\/admin\/login["']\)/);
  assert.match(middlewareCode, /!errorParam/);
  assert.match(middlewareCode, /countAdminUsers/);

  const adminShellCode = readRepoFile("src/components/admin/AdminShell.tsx");
  assert.match(adminShellCode, /ACCESS_LOGOUT_PATH/);
  assert.match(adminShellCode, /\/api\/auth\/me/);
  assert.match(adminShellCode, /adminFetch/);

  const adminFetchCode = readRepoFile("src/lib/auth/admin-fetch.ts");
  assert.match(adminFetchCode, /\/cdn-cgi\/access\/logout/);
  assert.match(adminFetchCode, /redirect:\s*["']manual["']/);
  assert.match(adminFetchCode, /opaqueredirect/);
  assert.match(adminFetchCode, /\/admin\/login\?error=unauthorized/);

  const adminLoginPage = readRepoFile("src/app/admin/login/page.tsx");
  assert.match(adminLoginPage, /ACCESS_LOGOUT_PATH/);
  assert.ok(!adminLoginPage.includes("/api/auth/login"), "Admin login page must not call disabled password login");
  assert.ok(!adminLoginPage.includes('type="password"'), "Admin login page must not render password input");

  // 6) Verify wrangler.jsonc isolates DB & Access strictly between env.preview and env.production
  const wranglerConfig = JSON.parse(readRepoFile("wrangler.jsonc"));
  assert.equal(wranglerConfig.env.preview.d1_databases?.[0]?.binding, "DB");
  assert.equal(wranglerConfig.env.preview.d1_databases?.[0]?.database_name, "kronabel-db-preview");
  if (wranglerConfig.env.production.d1_databases) {
    assert.equal(wranglerConfig.env.production.d1_databases[0]?.binding, "DB");
    assert.equal(wranglerConfig.env.production.d1_databases[0]?.database_name, "kronabel-db");
    assert.notEqual(
      wranglerConfig.env.production.d1_databases[0]?.database_id,
      wranglerConfig.env.preview.d1_databases?.[0]?.database_id
    );
  }
  assert.equal(wranglerConfig.env.production.r2_buckets, undefined);
  assert.equal(
    wranglerConfig.env.production.vars.ACCESS_TEAM_DOMAIN,
    "https://damp-butterfly-b44a.cloudflareaccess.com"
  );
  assert.notEqual(
    wranglerConfig.env.production.vars.ACCESS_POLICY_AUD,
    wranglerConfig.env.preview.vars.ACCESS_POLICY_AUD
  );
});
