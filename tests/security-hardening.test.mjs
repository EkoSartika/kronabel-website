import test from 'node:test';
import assert from 'node:assert/strict';

import { sanitizeAdminNextPath } from '../src/lib/security/redirect.ts';
import { verifySetupSecret } from '../src/lib/security/setup-secret.ts';
import {
  extractClientIdentifier,
  hashClientIdentifier,
  checkRateLimit,
  resetRateLimitStoreForTests,
} from '../src/lib/security/rate-limit.ts';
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

test('Phase 3A - Rate limiter & reverse-proxy client IP extraction without static salt', () => {
  // Right-most proxy hop wins on X-Forwarded-For to prevent client header spoofing
  const spoofedHeaders = new Headers({
    'x-forwarded-for': '1.2.3.4, 203.0.113.44',
  });
  assert.equal(extractClientIdentifier(spoofedHeaders), '203.0.113.44');

  // Trusted Vercel proxy header takes priority
  const vercelHeaders = new Headers({
    'x-forwarded-for': '1.2.3.4',
    'x-vercel-forwarded-for': '198.51.100.22',
  });
  assert.equal(extractClientIdentifier(vercelHeaders), '198.51.100.22');

  // Hashing must produce 32-char hex HMAC and avoid plaintext exposure
  const hash1 = hashClientIdentifier('198.51.100.22');
  const hash2 = hashClientIdentifier('198.51.100.22');
  const hashDiff = hashClientIdentifier('198.51.100.23');
  assert.match(hash1, /^[a-f0-9]{32}$/);
  assert.equal(hash1, hash2);
  assert.notEqual(hash1, hashDiff);

  // Sliding window rate limit enforcement
  resetRateLimitStoreForTests();
  const baseNow = 1_700_000_000_000;
  for (let i = 1; i <= 5; i += 1) {
    const attempt = checkRateLimit('login:test-bucket', 5, 60_000, baseNow + i * 100);
    assert.equal(attempt.allowed, true, `Attempt ${i} should be allowed`);
  }

  const blocked = checkRateLimit('login:test-bucket', 5, 60_000, baseNow + 1000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSeconds >= 1);

  // Resets after window expiry
  const afterWindow = checkRateLimit('login:test-bucket', 5, 60_000, baseNow + 65_000);
  assert.equal(afterWindow.allowed, true);
  assert.equal(afterWindow.remaining, 4);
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
