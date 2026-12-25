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
  clearAccessJwksCache,
  verifyCloudflareAccessJwt,
} = await import("../src/lib/auth/cloudflare-access.ts");

const {
  authenticateAccessAdmin,
  authorizeAccessPermission,
  hasAdminPermission,
} = await import("../src/lib/auth/d1-access-auth.ts");

const { createAdminUser, tryInsertFirstSuperadmin } = await import(
  "../src/lib/db/repositories/admin-users.ts"
);

const TEST_TEAM_DOMAIN = "https://damp-butterfly-b44a.cloudflareaccess.com";
const NEW_PREVIEW_AUD = "f368c36e2e3f57f695fbde526b9047767060c67170a480faf4c56110addc26e2";
const OLD_DISCARDED_AUD = "8bca39fe99a2fd9b9e62a1ef6be3bcabd2b35db72359e36f5933f545ec291157";

function toBase64Url(input) {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : Buffer.from(input);
  return buf.toString("base64url");
}

async function generateTestRsaKeypair(kid = "test-kid-1") {
  const kp = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"]
  );
  const pubJwk = await crypto.subtle.exportKey("jwk", kp.publicKey);
  return {
    privateKey: kp.privateKey,
    publicJwk: {
      kty: pubJwk.kty,
      kid,
      use: "sig",
      alg: "RS256",
      n: pubJwk.n,
      e: pubJwk.e,
    },
  };
}

async function signRs256Jwt({
  privateKey,
  header = { alg: "RS256", typ: "JWT", kid: "test-kid-1" },
  payload,
}) {
  const h = toBase64Url(JSON.stringify(header));
  const p = toBase64Url(JSON.stringify(payload));
  const signingInput = new TextEncoder().encode(`${h}.${p}`);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, signingInput);
  return `${h}.${p}.${toBase64Url(sig)}`;
}

function createJwksFetchMock(keys, status = 200) {
  return async (url) => {
    assert.equal(url, `${TEST_TEAM_DOMAIN}/cdn-cgi/access/certs`);
    return new Response(JSON.stringify({ keys }), {
      status,
      headers: { "content-type": "application/json" },
    });
  };
}

function createLocalD1Harness() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  const initSql = fs.readFileSync(
    path.join(projectRoot, "d1", "migrations", "0001_kronabel_d1_init.sql"),
    "utf8"
  );
  sqlite.exec(initSql);

  function wrapStatement(query, boundArgs = []) {
    return {
      bind(...values) {
        return wrapStatement(query, values);
      },
      async first(colName) {
        const row = sqlite.prepare(query).get(...boundArgs) ?? null;
        if (!row) return null;
        return colName ? (row[colName] ?? null) : row;
      },
      async all() {
        return { results: sqlite.prepare(query).all(...boundArgs), success: true, meta: {} };
      },
      async run() {
        const info = sqlite.prepare(query).run(...boundArgs);
        return { results: [], success: true, meta: { changes: Number(info.changes ?? 0) } };
      },
    };
  }

  return {
    prepare(query) {
      return wrapStatement(query);
    },
    async batch(statements) {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const results = [];
        for (const st of statements) results.push(await st.run());
        sqlite.exec("COMMIT");
        return results;
      } catch (err) {
        sqlite.exec("ROLLBACK");
        throw err;
      }
    },
    async exec(query) {
      sqlite.exec(query);
      return { count: 1, duration: 0 };
    },
  };
}

async function seedD1Admins(db) {
  await tryInsertFirstSuperadmin(db, {
    id: "super-1",
    email: "super@kronabel.id",
    username: "superadmin",
    passwordHash: "!CF_ACCESS_MANAGED!",
    passwordSalt: "",
    passwordAlgo: "cloudflare-access:rs256",
  });
  await createAdminUser(db, "superadmin", {
    id: "admin-1",
    email: "admin@kronabel.id",
    username: "admin_kronabel",
    passwordHash: "!CF_ACCESS_MANAGED!",
    passwordSalt: "",
    passwordAlgo: "cloudflare-access:rs256",
    role: "admin",
  });
  await createAdminUser(db, "superadmin", {
    id: "editor-1",
    email: "editor@kronabel.id",
    username: "editor_kronabel",
    passwordHash: "!CF_ACCESS_MANAGED!",
    passwordSalt: "",
    passwordAlgo: "cloudflare-access:rs256",
    role: "editor",
  });
  // Inactive user
  await createAdminUser(db, "superadmin", {
    id: "inactive-1",
    email: "inactive@kronabel.id",
    username: "inactive_user",
    passwordHash: "!CF_ACCESS_MANAGED!",
    passwordSalt: "",
    passwordAlgo: "cloudflare-access:rs256",
    role: "admin",
  });
  await db.prepare("UPDATE admin_users SET is_active = 0 WHERE id = ?").bind("inactive-1").run();
}

const FIXED_NOW_MS = 1_800_000_000_000;
const FIXED_NOW_SEC = Math.floor(FIXED_NOW_MS / 1000);

test("Phase 14C.1 - Valid RS256 JWT (Header & Cookie) passes verification and resolves claims", async () => {
  clearAccessJwksCache();
  const { privateKey, publicJwk } = await generateTestRsaKeypair("kid-valid");
  const jwt = await signRs256Jwt({
    privateKey,
    header: { alg: "RS256", typ: "JWT", kid: "kid-valid" },
    payload: {
      iss: TEST_TEAM_DOMAIN,
      aud: [NEW_PREVIEW_AUD],
      sub: "cf-sub-1",
      email: "  Super@Kronabel.id ",
      iat: FIXED_NOW_SEC - 60,
      nbf: FIXED_NOW_SEC - 30,
      exp: FIXED_NOW_SEC + 3600,
    },
  });

  const envOverride = { ACCESS_TEAM_DOMAIN: TEST_TEAM_DOMAIN, ACCESS_POLICY_AUD: NEW_PREVIEW_AUD };
  const fetchFn = createJwksFetchMock([publicJwk]);

  const headerRes = await verifyCloudflareAccessJwt({
    headers: new Headers({ "cf-access-jwt-assertion": jwt }),
    envOverride,
    fetchFn,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(headerRes.ok, true);
  assert.equal(headerRes.tokenSource, "header");
  assert.equal(headerRes.claims.email, "super@kronabel.id");
  assert.equal(headerRes.claims.iss, TEST_TEAM_DOMAIN);

  const cookieRes = await verifyCloudflareAccessJwt({
    headers: new Headers({ cookie: `other=1; CF_Authorization=${jwt}; theme=dark` }),
    envOverride,
    fetchFn,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(cookieRes.ok, true);
  assert.equal(cookieRes.tokenSource, "cookie");
  assert.equal(cookieRes.claims.email, "super@kronabel.id");
});

test("Phase 14C.1 - Invalid signature, key mismatch, and algorithm confusion attacks fail closed (401)", async () => {
  clearAccessJwksCache();
  const { privateKey, publicJwk } = await generateTestRsaKeypair("kid-1");
  const attackerKey = await generateTestRsaKeypair("kid-1");
  const envOverride = { ACCESS_TEAM_DOMAIN: TEST_TEAM_DOMAIN, ACCESS_POLICY_AUD: NEW_PREVIEW_AUD };
  const fetchFn = createJwksFetchMock([publicJwk]);

  // 1) Signed with wrong RSA key
  const wrongKeyJwt = await signRs256Jwt({
    privateKey: attackerKey.privateKey,
    header: { alg: "RS256", typ: "JWT", kid: "kid-1" },
    payload: { iss: TEST_TEAM_DOMAIN, aud: NEW_PREVIEW_AUD, email: "super@kronabel.id", exp: FIXED_NOW_SEC + 300 },
  });
  const res1 = await verifyCloudflareAccessJwt({
    headers: new Headers({ "cf-access-jwt-assertion": wrongKeyJwt }),
    envOverride,
    fetchFn,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(res1.ok, false);
  assert.equal(res1.status, 401);
  assert.equal(res1.code, "INVALID_TOKEN");

  // 2) Tampered payload with valid signature bytes
  const validJwt = await signRs256Jwt({
    privateKey,
    header: { alg: "RS256", typ: "JWT", kid: "kid-1" },
    payload: { iss: TEST_TEAM_DOMAIN, aud: NEW_PREVIEW_AUD, email: "editor@kronabel.id", exp: FIXED_NOW_SEC + 300 },
  });
  const [hSeg, , sigSeg] = validJwt.split(".");
  const tamperedPayloadSeg = toBase64Url(
    JSON.stringify({ iss: TEST_TEAM_DOMAIN, aud: NEW_PREVIEW_AUD, email: "super@kronabel.id", exp: FIXED_NOW_SEC + 300 })
  );
  const res2 = await verifyCloudflareAccessJwt({
    headers: new Headers({ "cf-access-jwt-assertion": `${hSeg}.${tamperedPayloadSeg}.${sigSeg}` }),
    envOverride,
    fetchFn,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(res2.ok, false);
  assert.equal(res2.status, 401);

  // 3) alg=none & alg=HS256 rejected before signature acceptance
  for (const badAlg of ["none", "HS256", "RS384"]) {
    const algNoneToken = `${toBase64Url(JSON.stringify({ alg: badAlg, typ: "JWT", kid: "kid-1" }))}.${tamperedPayloadSeg}.sig`;
    const resAlg = await verifyCloudflareAccessJwt({
      headers: new Headers({ "cf-access-jwt-assertion": algNoneToken }),
      envOverride,
      fetchFn,
      nowMs: FIXED_NOW_MS,
    });
    assert.equal(resAlg.ok, false);
    assert.equal(resAlg.status, 401);
    assert.equal(resAlg.code, "INVALID_TOKEN");
  }
});

test("Phase 14C.1 - AUD mismatch (including discarded old AUD) and Issuer mismatch fail closed (403)", async () => {
  clearAccessJwksCache();
  const { privateKey, publicJwk } = await generateTestRsaKeypair("kid-claims");
  const envOverride = { ACCESS_TEAM_DOMAIN: TEST_TEAM_DOMAIN, ACCESS_POLICY_AUD: NEW_PREVIEW_AUD };
  const fetchFn = createJwksFetchMock([publicJwk]);

  // Reject old AUD tag even with valid RSA signature
  const oldAudJwt = await signRs256Jwt({
    privateKey,
    header: { alg: "RS256", typ: "JWT", kid: "kid-claims" },
    payload: { iss: TEST_TEAM_DOMAIN, aud: [OLD_DISCARDED_AUD], email: "super@kronabel.id", exp: FIXED_NOW_SEC + 600 },
  });
  const audRes = await verifyCloudflareAccessJwt({
    headers: new Headers({ "cf-access-jwt-assertion": oldAudJwt }),
    envOverride,
    fetchFn,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(audRes.ok, false);
  assert.equal(audRes.status, 403);
  assert.equal(audRes.code, "AUDIENCE_MISMATCH");

  // Reject mismatched issuer
  const wrongIssJwt = await signRs256Jwt({
    privateKey,
    header: { alg: "RS256", typ: "JWT", kid: "kid-claims" },
    payload: {
      iss: "https://evil-team.cloudflareaccess.com",
      aud: NEW_PREVIEW_AUD,
      email: "super@kronabel.id",
      exp: FIXED_NOW_SEC + 600,
    },
  });
  const issRes = await verifyCloudflareAccessJwt({
    headers: new Headers({ "cf-access-jwt-assertion": wrongIssJwt }),
    envOverride,
    fetchFn,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(issRes.ok, false);
  assert.equal(issRes.status, 403);
  assert.equal(issRes.code, "ISSUER_MISMATCH");
});

test("Phase 14C.1 - Expired token, future nbf, missing token, email-header spoofing, and missing config fail closed", async () => {
  clearAccessJwksCache();
  const { privateKey, publicJwk } = await generateTestRsaKeypair("kid-time");
  const envOverride = { ACCESS_TEAM_DOMAIN: TEST_TEAM_DOMAIN, ACCESS_POLICY_AUD: NEW_PREVIEW_AUD };
  const fetchFn = createJwksFetchMock([publicJwk]);

  // 1) Expired token
  const expiredJwt = await signRs256Jwt({
    privateKey,
    header: { alg: "RS256", typ: "JWT", kid: "kid-time" },
    payload: { iss: TEST_TEAM_DOMAIN, aud: NEW_PREVIEW_AUD, email: "super@kronabel.id", exp: FIXED_NOW_SEC },
  });
  const expRes = await verifyCloudflareAccessJwt({
    headers: new Headers({ "cf-access-jwt-assertion": expiredJwt }),
    envOverride,
    fetchFn,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(expRes.ok, false);
  assert.equal(expRes.status, 401);
  assert.equal(expRes.code, "TOKEN_EXPIRED");

  // 2) nbf in the future
  const futureJwt = await signRs256Jwt({
    privateKey,
    header: { alg: "RS256", typ: "JWT", kid: "kid-time" },
    payload: {
      iss: TEST_TEAM_DOMAIN,
      aud: NEW_PREVIEW_AUD,
      email: "super@kronabel.id",
      nbf: FIXED_NOW_SEC + 120,
      exp: FIXED_NOW_SEC + 600,
    },
  });
  const nbfRes = await verifyCloudflareAccessJwt({
    headers: new Headers({ "cf-access-jwt-assertion": futureJwt }),
    envOverride,
    fetchFn,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(nbfRes.ok, false);
  assert.equal(nbfRes.status, 401);
  assert.equal(nbfRes.code, "TOKEN_NOT_ACTIVE");

  // 3) Missing token + header spoofing attempt via plain Cf-Access-Authenticated-User-Email
  const spoofRes = await verifyCloudflareAccessJwt({
    headers: new Headers({ "cf-access-authenticated-user-email": "super@kronabel.id" }),
    envOverride,
    fetchFn,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(spoofRes.ok, false);
  assert.equal(spoofRes.status, 401);
  assert.equal(spoofRes.code, "MISSING_TOKEN");

  // 4) Unconfigured ACCESS_TEAM_DOMAIN / ACCESS_POLICY_AUD
  const cfgRes = await verifyCloudflareAccessJwt({
    headers: new Headers({ "cf-access-jwt-assertion": expiredJwt }),
    config: null,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(cfgRes.ok, false);
  assert.equal(cfgRes.status, 503);
  assert.equal(cfgRes.code, "ACCESS_NOT_CONFIGURED");
});

test("Phase 14C.1 - JWKS unavailable/invalid fails closed (503) & key rotation refreshes safely", async () => {
  clearAccessJwksCache();
  const keyOld = await generateTestRsaKeypair("kid-old");
  const keyNew = await generateTestRsaKeypair("kid-new");
  const envOverride = { ACCESS_TEAM_DOMAIN: TEST_TEAM_DOMAIN, ACCESS_POLICY_AUD: NEW_PREVIEW_AUD };

  const newJwt = await signRs256Jwt({
    privateKey: keyNew.privateKey,
    header: { alg: "RS256", typ: "JWT", kid: "kid-new" },
    payload: { iss: TEST_TEAM_DOMAIN, aud: NEW_PREVIEW_AUD, email: "super@kronabel.id", exp: FIXED_NOW_SEC + 600 },
  });

  // 1) Network error / HTTP 500 JWKS -> 503 JWKS_UNAVAILABLE
  const netErrRes = await verifyCloudflareAccessJwt({
    headers: new Headers({ "cf-access-jwt-assertion": newJwt }),
    envOverride,
    fetchFn: async () => {
      throw new Error("network unreachable");
    },
    nowMs: FIXED_NOW_MS,
    useCache: false,
  });
  assert.equal(netErrRes.ok, false);
  assert.equal(netErrRes.status, 503);
  assert.equal(netErrRes.code, "JWKS_UNAVAILABLE");

  const http500Res = await verifyCloudflareAccessJwt({
    headers: new Headers({ "cf-access-jwt-assertion": newJwt }),
    envOverride,
    fetchFn: createJwksFetchMock([], 500),
    nowMs: FIXED_NOW_MS,
    useCache: false,
  });
  assert.equal(http500Res.ok, false);
  assert.equal(http500Res.status, 503);
  assert.equal(http500Res.code, "JWKS_UNAVAILABLE");

  // 2) Rotation: initial JWKS only has kid-old; 35s later unknown kid-new triggers refresh
  let rotated = false;
  const rotatingFetch = async () =>
    new Response(JSON.stringify({ keys: rotated ? [keyOld.publicJwk, keyNew.publicJwk] : [keyOld.publicJwk] }), {
      status: 200,
    });

  const oldJwt = await signRs256Jwt({
    privateKey: keyOld.privateKey,
    header: { alg: "RS256", typ: "JWT", kid: "kid-old" },
    payload: { iss: TEST_TEAM_DOMAIN, aud: NEW_PREVIEW_AUD, email: "super@kronabel.id", exp: FIXED_NOW_SEC + 600 },
  });
  const warmRes = await verifyCloudflareAccessJwt({
    headers: new Headers({ "cf-access-jwt-assertion": oldJwt }),
    envOverride,
    fetchFn: rotatingFetch,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(warmRes.ok, true);

  rotated = true;
  const rotatedRes = await verifyCloudflareAccessJwt({
    headers: new Headers({ "cf-access-jwt-assertion": newJwt }),
    envOverride,
    fetchFn: rotatingFetch,
    nowMs: FIXED_NOW_MS + 35_000,
  });
  assert.equal(rotatedRes.ok, true);
  assert.equal(rotatedRes.claims.email, "super@kronabel.id");
});

test("Phase 14C.1 - D1 admin_users integration rejects unknown/inactive users (403) and enforces RBAC", async () => {
  clearAccessJwksCache();
  const db = createLocalD1Harness();
  await seedD1Admins(db);

  const { privateKey, publicJwk } = await generateTestRsaKeypair("kid-rbac");
  const envOverride = { ACCESS_TEAM_DOMAIN: TEST_TEAM_DOMAIN, ACCESS_POLICY_AUD: NEW_PREVIEW_AUD };
  const fetchFn = createJwksFetchMock([publicJwk]);

  async function makeTokenFor(email) {
    return signRs256Jwt({
      privateKey,
      header: { alg: "RS256", typ: "JWT", kid: "kid-rbac" },
      payload: { iss: TEST_TEAM_DOMAIN, aud: NEW_PREVIEW_AUD, email, exp: FIXED_NOW_SEC + 600 },
    });
  }

  // 1) Unknown email -> 403 ADMIN_NOT_FOUND
  const unknownToken = await makeTokenFor("stranger@gmail.com");
  const unknownRes = await authenticateAccessAdmin({
    headers: new Headers({ "cf-access-jwt-assertion": unknownToken }),
    db,
    envOverride,
    fetchFn,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(unknownRes.ok, false);
  assert.equal(unknownRes.status, 403);
  assert.equal(unknownRes.code, "ADMIN_NOT_FOUND");

  // 2) Inactive admin -> 403 ADMIN_INACTIVE
  const inactiveToken = await makeTokenFor("inactive@kronabel.id");
  const inactiveRes = await authenticateAccessAdmin({
    headers: new Headers({ "cf-access-jwt-assertion": inactiveToken }),
    db,
    envOverride,
    fetchFn,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(inactiveRes.ok, false);
  assert.equal(inactiveRes.status, 403);
  assert.equal(inactiveRes.code, "ADMIN_INACTIVE");

  // 3) Editor allowed content:write & media:upload, blocked on media:delete / feedback:delete / settings:write / users:manage
  const editorToken = await makeTokenFor("editor@kronabel.id");
  const edWrite = await authorizeAccessPermission({
    headers: new Headers({ "cf-access-jwt-assertion": editorToken }),
    permission: "content:write",
    db,
    envOverride,
    fetchFn,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(edWrite.ok, true);
  assert.equal(edWrite.user.role, "editor");

  for (const forbiddenPerm of ["media:delete", "feedback:update", "feedback:delete", "settings:write", "users:manage"]) {
    const denied = await authorizeAccessPermission({
      headers: new Headers({ "cf-access-jwt-assertion": editorToken }),
      permission: forbiddenPerm,
      db,
      envOverride,
      fetchFn,
      nowMs: FIXED_NOW_MS,
    });
    assert.equal(denied.ok, false);
    assert.equal(denied.status, 403);
    assert.equal(denied.code, "FORBIDDEN_ROLE");
  }

  // 4) Admin allowed settings:write & media:delete, blocked on users:manage
  const adminToken = await makeTokenFor("admin@kronabel.id");
  const admSettings = await authorizeAccessPermission({
    headers: new Headers({ "cf-access-jwt-assertion": adminToken }),
    permission: "settings:write",
    db,
    envOverride,
    fetchFn,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(admSettings.ok, true);

  const admUsers = await authorizeAccessPermission({
    headers: new Headers({ "cf-access-jwt-assertion": adminToken }),
    permission: "users:manage",
    db,
    envOverride,
    fetchFn,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(admUsers.ok, false);
  assert.equal(admUsers.status, 403);
  assert.equal(admUsers.code, "FORBIDDEN_ROLE");

  // 5) Superadmin allowed everything including users:manage
  const superToken = await makeTokenFor("super@kronabel.id");
  const supUsers = await authorizeAccessPermission({
    headers: new Headers({ "cf-access-jwt-assertion": superToken }),
    permission: "users:manage",
    db,
    envOverride,
    fetchFn,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(supUsers.ok, true);
  assert.equal(supUsers.user.role, "superadmin");
  assert.equal(hasAdminPermission("editor", "media:upload"), true);
});

test("Phase 14C.1 Contract - wrangler.jsonc env.preview uses new AUD tag and remains isolated from env.production", () => {
  const wranglerConfig = JSON.parse(
    fs.readFileSync(path.join(projectRoot, "wrangler.jsonc"), "utf8")
  );
  assert.equal(wranglerConfig.env.preview.vars.ACCESS_TEAM_DOMAIN, TEST_TEAM_DOMAIN);
  assert.equal(wranglerConfig.env.preview.vars.ACCESS_POLICY_AUD, NEW_PREVIEW_AUD);
  assert.ok(!JSON.stringify(wranglerConfig).includes(OLD_DISCARDED_AUD), "Old AUD tag must never appear in wrangler.jsonc");
  assert.equal(wranglerConfig.env.production.vars.ACCESS_TEAM_DOMAIN, TEST_TEAM_DOMAIN);
  assert.ok(
    typeof wranglerConfig.env.production.vars.ACCESS_POLICY_AUD === "string" &&
      /^[a-zA-Z0-9_-]{16,128}$/.test(wranglerConfig.env.production.vars.ACCESS_POLICY_AUD)
  );
  assert.notEqual(wranglerConfig.env.production.vars.ACCESS_POLICY_AUD, NEW_PREVIEW_AUD);
});
