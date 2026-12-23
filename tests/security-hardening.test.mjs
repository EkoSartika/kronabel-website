import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { sanitizeAdminNextPath } from '../src/lib/security/redirect.ts';
import { verifySetupSecret } from '../src/lib/security/setup-secret.ts';
import {
  extractClientIdentifier,
  hashClientIdentifier,
  checkRateLimit,
} from '../src/lib/security/rate-limit.ts';
import {
  ensureRateLimitSchema,
  consumeRateLimitSql,
  purgeExpiredRateLimits,
} from '../src/lib/security/rate-limit-sqlite.ts';

function createMockSqliteNamespace() {
  const dbs = new Map();
  return {
    getDb(name) {
      if (!dbs.has(name)) {
        const db = new DatabaseSync(':memory:');
        const sqlAdapter = {
          exec(query, ...bindings) {
            const stmt = db.prepare(query);
            if (/^\s*SELECT/i.test(query)) {
              const rows = stmt.all(...bindings);
              return { toArray: () => rows };
            }
            stmt.run(...bindings);
            return { toArray: () => [] };
          },
        };
        ensureRateLimitSchema(sqlAdapter);
        dbs.set(name, sqlAdapter);
      }
      return dbs.get(name);
    },
    idFromName(name) {
      return name;
    },
    get(id) {
      const sqlAdapter = this.getDb(id);
      return {
        async fetch(_url, init) {
          const body = JSON.parse(String(init?.body || '{}'));
          const decision = consumeRateLimitSql(
            sqlAdapter,
            body.bucketKey,
            body.limit,
            body.windowMs,
            body.now ?? Date.now()
          );
          return new Response(JSON.stringify(decision), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        },
      };
    },
  };
}
import {
  detectImageMagicFormat,
  validateMediaUpload,
  MAX_MEDIA_FILE_SIZE_BYTES,
} from '../src/lib/security/media-validation.ts';
import { sanitizePostgrestSearch } from '../src/lib/security/postgrest.ts';

function makePngBytes(size = 32) {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return bytes;
}

function makeJpegBytes(size = 32) {
  const bytes = new Uint8Array(size);
  bytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
  return bytes;
}

function makeWebpBytes(size = 32) {
  const bytes = new Uint8Array(size);
  bytes.set([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
  return bytes;
}

test('Phase 3A - ADMIN_SETUP_SECRET fail-closed and constant-time validation', () => {
  // Fail-closed when secret is missing or blank
  const missingEnv = verifySetupSecret('anything', undefined);
  assert.equal(missingEnv.configured, false);
  assert.equal(missingEnv.valid, false);

  const blankEnv = verifySetupSecret('anything', '   ');
  assert.equal(blankEnv.configured, false);
  assert.equal(blankEnv.valid, false);

  // Reject missing/empty/wrong provided token
  const missingProvided = verifySetupSecret('', 'super-secret-token-2026');
  assert.equal(missingProvided.configured, true);
  assert.equal(missingProvided.valid, false);

  const wrongProvided = verifySetupSecret('super-secret-token-2025', 'super-secret-token-2026');
  assert.equal(wrongProvided.configured, true);
  assert.equal(wrongProvided.valid, false);

  // Accept exact secret match (trimmed)
  const validProvided = verifySetupSecret('  super-secret-token-2026  ', 'super-secret-token-2026');
  assert.equal(validProvided.configured, true);
  assert.equal(validProvided.valid, true);
});

test('Phase 3A - Open redirect sanitation on admin next parameter', () => {
  assert.equal(sanitizeAdminNextPath('/admin'), '/admin');
  assert.equal(sanitizeAdminNextPath('/admin/masukan'), '/admin/masukan');
  assert.equal(sanitizeAdminNextPath('/admin/pengaturan?tab=release'), '/admin/pengaturan?tab=release');

  // Dangerous external / bypass variants must fall back to /admin
  const maliciousInputs = [
    undefined,
    null,
    '',
    'https://evil.example/phish',
    'http://evil.example/admin',
    '//evil.example/admin',
    '/\\evil.example',
    '/%2f/evil.example',
    '%2f%2fevil.example',
    '%252f%252fevil.example',
    'javascript:alert(1)',
    '/admin@evil.example',
    '/admin/..%2f..%2fetc/passwd',
    '/admin\x00/masukan',
    '/admin/login',
    '/admin/setup',
    '/unduh',
    'masukan',
  ];

  for (const input of maliciousInputs) {
    assert.equal(sanitizeAdminNextPath(input), '/admin', `Expected fallback for ${String(input)}`);
  }
});

test('Phase 11 - Rate limiter Durable Object SQLite, fail-closed, anti-spoofing & race safety', async () => {
  // Cloudflare trusted IP header takes highest priority over attacker-spoofed x-vercel-forwarded-for / x-forwarded-for
  const cfOverSpoof = new Headers({
    'cf-connecting-ip': '203.0.113.99',
    'x-vercel-forwarded-for': '198.51.100.1',
    'x-forwarded-for': '1.2.3.4, 2.3.4.5',
  });
  assert.equal(extractClientIdentifier(cfOverSpoof), '203.0.113.99');

  // Right-most proxy hop wins on X-Forwarded-For when CF header is absent
  const spoofedHeaders = new Headers({
    'x-forwarded-for': '1.2.3.4, 203.0.113.44',
  });
  assert.equal(extractClientIdentifier(spoofedHeaders), '203.0.113.44');

  // In strict Cloudflare trusted-proxy mode, all non-CF headers and User-Agent fallback are ignored
  const prevProxyPlatform = process.env.TRUSTED_PROXY_PLATFORM;
  process.env.TRUSTED_PROXY_PLATFORM = 'cloudflare';
  assert.equal(
    extractClientIdentifier(
      new Headers({
        'x-vercel-forwarded-for': '198.51.100.1',
        'x-real-ip': '198.51.100.2',
        'x-forwarded-for': '1.2.3.4',
        'user-agent': 'SpoofedUA/1.0',
      })
    ),
    'cf-edge-unidentified'
  );
  assert.equal(
    extractClientIdentifier(
      new Headers({
        'cf-connecting-ip': '203.0.113.99',
        'x-vercel-forwarded-for': '198.51.100.1',
      })
    ),
    '203.0.113.99'
  );
  if (prevProxyPlatform === undefined) delete process.env.TRUSTED_PROXY_PLATFORM;
  else process.env.TRUSTED_PROXY_PLATFORM = prevProxyPlatform;

  // Missing salt must fail closed (null) rather than using static or per-isolate random salt
  const savedVars = [
    process.env.RATE_LIMIT_SALT,
    process.env.ADMIN_SETUP_SECRET,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  ];
  delete process.env.RATE_LIMIT_SALT;
  delete process.env.ADMIN_SETUP_SECRET;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  assert.equal(hashClientIdentifier('198.51.100.22'), null);
  process.env.RATE_LIMIT_SALT = savedVars[0] ?? '';
  process.env.ADMIN_SETUP_SECRET = savedVars[1] ?? '';
  process.env.SUPABASE_SERVICE_ROLE_KEY = savedVars[2] ?? '';

  // Hashing with consistent server salt produces stable 32-char hex HMAC
  const hash1 = hashClientIdentifier('198.51.100.22', 'test-consistent-salt-2026');
  const hash2 = hashClientIdentifier('198.51.100.22', 'test-consistent-salt-2026');
  const hashDiff = hashClientIdentifier('198.51.100.23', 'test-consistent-salt-2026');
  assert.match(hash1 || '', /^[a-f0-9]{32}$/);
  assert.equal(hash1, hash2);
  assert.notEqual(hash1, hashDiff);

  // Fail-closed when RATE_LIMITER binding is unavailable (no silent Map fallback)
  const noBinding = await checkRateLimit('auth-login:missing-binding', 5, 60_000);
  assert.equal(noBinding.allowed, false);
  assert.equal(noBinding.unavailable, true);

  // Fail-closed when Durable Object throws or returns HTTP 500
  const failingNs = {
    idFromName: (n) => n,
    get: () => ({
      async fetch() {
        return new Response('DO Error', { status: 500 });
      },
    }),
  };
  const failedDo = await checkRateLimit('auth-login:failing-do', 5, 60_000, {
    namespace: failingNs,
  });
  assert.equal(failedDo.allowed, false);
  assert.equal(failedDo.unavailable, true);

  // SQLite DO sliding-window enforcement, cross-isolate sharing & window expiry cleanup
  const ns = createMockSqliteNamespace();
  const baseNow = 1_700_000_000_000;

  // Simulate Isolate A consuming 3 attempts and Isolate B consuming 2 more (shared counter = 5)
  for (let i = 1; i <= 5; i += 1) {
    const attempt = await checkRateLimit('auth-login:shared-ip', 5, 60_000, {
      namespace: ns,
      now: baseNow + i * 100,
    });
    assert.equal(attempt.allowed, true, `Attempt ${i} should be allowed`);
    assert.equal(attempt.remaining, 5 - i);
  }

  // 6th attempt rejected with accurate Retry-After
  const blocked = await checkRateLimit('auth-login:shared-ip', 5, 60_000, {
    namespace: ns,
    now: baseNow + 1000,
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSeconds >= 58 && blocked.retryAfterSeconds <= 60);

  // Resets and purges cleanly after window expiry
  const afterWindow = await checkRateLimit('auth-login:shared-ip', 5, 60_000, {
    namespace: ns,
    now: baseNow + 65_000,
  });
  assert.equal(afterWindow.allowed, true);
  assert.equal(afterWindow.remaining, 4);

  // Direct purge helper removes all expired entries from SQLite storage
  const dbAdapter = ns.getDb('auth-login:shared-ip');
  purgeExpiredRateLimits(dbAdapter, baseNow + 200_000);
  const rowsLeft = dbAdapter.exec('SELECT COUNT(*) AS c FROM rate_limits').toArray();
  assert.equal(rowsLeft[0].c, 0);

  // Parallel concurrency test (20 simultaneous requests) — exact atomic 5 allowed, 15 blocked
  const concurrentResults = await Promise.all(
    Array.from({ length: 20 }, () =>
      checkRateLimit('admin-setup:concurrent-ip', 5, 900_000, {
        namespace: ns,
        now: baseNow + 500,
      })
    )
  );
  const allowedCount = concurrentResults.filter((r) => r.allowed).length;
  const rejectedCount = concurrentResults.filter((r) => !r.allowed && !r.unavailable).length;
  assert.equal(allowedCount, 5, 'Concurrent burst must allow strictly 5 requests');
  assert.equal(rejectedCount, 15, 'Concurrent burst must block strictly 15 excess requests');
});

test('Phase 3A - Media upload magic bytes, SVG/ICO block, spoofing & size validation', () => {
  // Valid formats
  assert.equal(detectImageMagicFormat(makePngBytes()), 'png');
  assert.equal(detectImageMagicFormat(makeJpegBytes()), 'jpeg');
  assert.equal(detectImageMagicFormat(makeWebpBytes()), 'webp');

  const validPng = validateMediaUpload({
    bytes: makePngBytes(),
    mimeType: 'image/png',
    fileName: 'School Banner (2026).png',
    nowMs: 1234567890,
  });
  assert.equal(validPng.valid, true);
  assert.equal(validPng.extension, 'png');
  assert.ok(validPng.safeFilename?.endsWith('.png'));

  // Disguised SVG uploaded as .png
  const svgBytes = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  const spoofedSvg = validateMediaUpload({
    bytes: svgBytes,
    mimeType: 'image/png',
    fileName: 'evil.png',
  });
  assert.equal(spoofedSvg.valid, false);

  // Disguised EXE / MZ binary uploaded as .jpg
  const mzBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00, 0xff]);
  const spoofedExe = validateMediaUpload({
    bytes: mzBytes,
    mimeType: 'image/jpeg',
    fileName: 'payload.jpg',
  });
  assert.equal(spoofedExe.valid, false);

  // Blocked explicit SVG & ICO MIME types
  const svgMime = validateMediaUpload({
    bytes: makePngBytes(),
    mimeType: 'image/svg+xml',
    fileName: 'logo.svg',
  });
  assert.equal(svgMime.valid, false);

  const icoMime = validateMediaUpload({
    bytes: makePngBytes(),
    mimeType: 'image/x-icon',
    fileName: 'favicon.ico',
  });
  assert.equal(icoMime.valid, false);

  // Mismatch between MIME type (jpeg) and magic bytes (png)
  const mismatchedMime = validateMediaUpload({
    bytes: makePngBytes(),
    mimeType: 'image/jpeg',
    fileName: 'photo.jpg',
  });
  assert.equal(mismatchedMime.valid, false);

  // Exceeding 5 MB size cap
  const oversized = validateMediaUpload({
    bytes: makePngBytes(),
    mimeType: 'image/png',
    fileName: 'huge.png',
    sizeBytes: MAX_MEDIA_FILE_SIZE_BYTES + 1,
  });
  assert.equal(oversized.valid, false);
});

test('Phase 3A - PostgREST search query sanitization prevents filter operator injection', () => {
  assert.equal(sanitizePostgrestSearch('SDN 01 Pagi-Sore'), 'SDN 01 Pagi-Sore');
  assert.equal(
    sanitizePostgrestSearch('test),id.eq.1,email.ilike.*admin*%'),
    'test id eq 1 email ilike admin'
  );
  assert.equal(sanitizePostgrestSearch('   '), '');
  assert.equal(sanitizePostgrestSearch('a'.repeat(150)).length, 80);
});
