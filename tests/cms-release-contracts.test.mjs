import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { SITE_CONFIG } from '../src/config/site.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

function readRepoFile(relativePath) {
  return fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');
}

test('Phase 3A Contracts - Admin setup GET does not leak diagnostics & POST enforces setup secret', () => {
  const setupRoute = readRepoFile('src/app/api/admin/setup/route.ts');
  const getHandlerMatch = setupRoute.match(/export async function GET\([^)]*\)[\s\S]*?^export async function POST/m);
  assert.ok(getHandlerMatch, 'GET handler must exist in setup/route.ts');
  const getHandlerJsonBodies = [...getHandlerMatch[0].matchAll(/NextResponse\.json\(\s*\{([\s\S]*?)\}/g)]
    .map((m) => m[1])
    .join('\n');

  for (const leakedField of [
    'rawErrorProps',
    'projectHost',
    'hasSetupSecret',
    'adminCount',
    'hasUrl',
    'hasServiceKey',
    'hasAnonKey',
  ]) {
    assert.ok(
      !getHandlerJsonBodies.includes(leakedField),
      `setup GET NextResponse.json must NOT expose diagnostic field: ${leakedField}`
    );
  }
  assert.ok(!setupRoute.includes('rawErrorProps'), 'rawErrorProps must not exist anywhere in setup/route.ts');
  assert.ok(!setupRoute.includes('projectHost'), 'projectHost must not exist anywhere in setup/route.ts');
  assert.ok(!setupRoute.includes('hasSetupSecret'), 'hasSetupSecret must not exist anywhere in setup/route.ts');
  assert.ok(!setupRoute.includes('adminCount'), 'adminCount must not exist anywhere in setup/route.ts');

  assert.match(setupRoute, /verifySetupSecret/);
  assert.match(setupRoute, /verifyCloudflareAccessJwt/);
  assert.match(setupRoute, /tryInsertFirstSuperadmin/);
  assert.match(setupRoute, /checkRateLimit/);
  assert.match(setupRoute, /status:\s*503/);
});

test('Phase 3A Contracts - All admin API routes enforce authentication and media DELETE blocks editor role', () => {
  const adminApiDir = path.join(projectRoot, 'src', 'app', 'api', 'admin');
  const entries = fs.readdirSync(adminApiDir, { withFileTypes: true }).filter((d) => d.isDirectory());

  for (const dir of entries) {
    const routeCode = readRepoFile(`src/app/api/admin/${dir.name}/route.ts`);
    if (dir.name === 'setup') {
      assert.match(routeCode, /verifySetupSecret/, 'setup route must validate ADMIN_SETUP_SECRET');
      assert.match(routeCode, /verifyCloudflareAccessJwt/, 'setup route must verify Cloudflare Access JWT');
    } else {
      assert.match(routeCode, /requireAdminPermission/, `${dir.name} route must call requireAdminPermission`);
    }
  }

  const mediaRoute = readRepoFile('src/app/api/admin/media/route.ts');
  const mediaGetBlock = mediaRoute.match(/export async function GET\([^)]*\)[\s\S]*?^export async function POST/m)?.[0] || '';
  const mediaPostBlock = mediaRoute.match(/export async function POST\([^)]*\)[\s\S]*?^export async function DELETE/m)?.[0] || '';
  const mediaDeleteBlock = mediaRoute.match(/export async function DELETE\([^)]*\)[\s\S]*$/m)?.[0] || '';
  assert.match(mediaGetBlock, /"media:list"/, 'GET media must check media:list permission');
  assert.match(mediaPostBlock, /"media:upload"/, 'POST media upload must check media:upload permission');
  assert.match(mediaPostBlock, /uploadR2Media/);
  assert.match(mediaDeleteBlock, /"media:delete"/, 'DELETE media must enforce media:delete (blocks editor 403)');
  assert.match(mediaRoute, /STORAGE_UNAVAILABLE/);
  assert.match(mediaRoute, /status:\s*503/);

  const feedbackPublicRoute = readRepoFile('src/app/api/feedback/route.ts');
  assert.ok(!feedbackPublicRoute.includes('kronabel-salt'), 'Static kronabel-salt fallback must be removed');
  assert.match(feedbackPublicRoute, /hashClientIdentifier/);

  const loginRoute = readRepoFile('src/app/api/auth/login/route.ts');
  assert.match(loginRoute, /status:\s*410/);
  assert.match(loginRoute, /LEGACY_AUTH_DISABLED/);

  const meRoute = readRepoFile('src/app/api/auth/me/route.ts');
  assert.match(meRoute, /requireAdminUser/);

  const middlewareCode = readRepoFile('src/middleware.ts');
  const loginPageCode = readRepoFile('src/app/admin/login/page.tsx');
  assert.match(middlewareCode, /sanitizeAdminNextPath/);
  assert.match(loginPageCode, /sanitizeAdminNextPath/);
});

test('Phase 3B Contracts - Masukan pagination/response & Pengaturan JSONB structure aligned', () => {
  const adminFeedbackApi = readRepoFile('src/app/api/admin/feedback/route.ts');
  const feedbackRepo = readRepoFile('src/lib/db/repositories/feedback.ts');
  const adminFeedbackPage = readRepoFile('src/app/admin/masukan/page.tsx');

  // API supports both page & offset, sanitizes LIKE search in D1 repo, and returns feedbacks + feedback
  assert.match(adminFeedbackApi, /queryFeedbackForAdmin/);
  assert.match(feedbackRepo, /buildSqlLikePattern/);
  assert.match(adminFeedbackApi, /searchParams\.get\("page"\)/);
  assert.match(adminFeedbackApi, /feedbacks:\s*items/);
  assert.match(adminFeedbackApi, /feedback:\s*items/);
  assert.match(adminFeedbackPage, /params\.set\("page",\s*page\.toString\(\)\)/);
  assert.match(adminFeedbackPage, /params\.set\("limit",\s*pageSize\.toString\(\)\)/);
  assert.match(adminFeedbackPage, /data\.feedbacks\s*\|\|\s*data\.feedback/);

  // Settings API maintains legacy DB schema (general, donation, release + is_public),
  // while /admin/pengaturan displays read-only fixed domain config & redirects daily edits to /admin/konten
  const settingsApi = readRepoFile('src/app/api/admin/settings/route.ts');
  const settingsPage = readRepoFile('src/app/admin/pengaturan/page.tsx');
  for (const key of ['"general"', '"donation"', '"release"']) {
    assert.match(settingsApi, new RegExp(key));
  }
  assert.match(settingsApi, /is_public/);
  assert.match(settingsPage, /readOnly/);
  assert.match(settingsPage, /\/admin\/konten/);
});

test('Phase 3B Sync - Website synchronized to KRONABEL v1.2.5 official Installer-only release', () => {
  assert.equal(SITE_CONFIG.brandName, 'KRONABEL');
  assert.equal(SITE_CONFIG.appName, 'Kronabel');
  assert.equal(SITE_CONFIG.release.latestVersion, '1.2.5');
  assert.equal(SITE_CONFIG.release.releaseDate, '23 Desember 2026');
  assert.equal(SITE_CONFIG.release.installer.filename, 'KRONABEL_Setup_v1.2.5.exe');
  assert.equal(SITE_CONFIG.release.installer.size, '45.67 MB');
  assert.equal(
    SITE_CONFIG.release.installer.sha256,
    'cf4660ffbd1db58c0ac29df751d21601e44f9bcc207bf8c68bcc09e4efd0060d'
  );
  assert.equal(
    SITE_CONFIG.release.installer.downloadUrl,
    'https://github.com/EkoSartika/kronabel/releases/download/v1.2.5/KRONABEL_Setup_v1.2.5.exe'
  );
  assert.equal(
    'portable' in SITE_CONFIG.release,
    false,
    'Portable ZIP distribution was discontinued starting v1.2.5'
  );

  const downloadPage = readRepoFile('src/app/unduh/page.tsx');
  const structuredCms = readRepoFile('src/lib/cms/structured-content.ts');
  assert.ok(!downloadPage.includes('release.portable'), 'unduh/page.tsx must not render v1.2.5 Portable card');
  assert.match(structuredCms, /installerTitle:\s*"Windows Setup Installer"/);
  assert.match(downloadPage, /DEFAULT_DOWNLOAD_CONTENT/);

  const changelogPage = readRepoFile('src/app/riwayat-versi/page.tsx');
  assert.match(changelogPage, /DEFAULT_CHANGELOG_CONTENT/);
  assert.match(structuredCms, /version:\s*"1\.2\.5"/);
  assert.match(structuredCms, /115776e7f45b9fb9dff54117bd5db622e07590cefdd4c15aa806ece8f4c58122/);

  const guidePage = readRepoFile('src/app/panduan/page.tsx');
  assert.match(guidePage, /DEFAULT_GUIDE_CONTENT/);
  const guideDefaultsBlock = structuredCms.slice(structuredCms.indexOf('export const DEFAULT_GUIDE_CONTENT'));
  assert.match(guideDefaultsBlock, /KRONABEL_Setup_v1\.2\.5\.exe/);
  assert.ok(!guideDefaultsBlock.includes('KRONABEL_Setup_v1.2.4.exe'));
  assert.ok(!guideDefaultsBlock.includes('KRONABEL_Portable_v1.2.4.zip'));

  const jsonLd = readRepoFile('src/components/JsonLd.tsx');
  assert.match(jsonLd, /"datePublished":\s*"2026-12-23"/);
});

test('Phase 8.2 Isolation - Preview workflow uses only Cloudflare secrets and isolated .invalid Supabase target', () => {
  const workflow = readRepoFile('.github/workflows/cloudflare-free-preview.yml');
  assert.match(workflow, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(workflow, /secrets\.CLOUDFLARE_ACCOUNT_ID/);
  assert.match(workflow, /--env preview/);
  assert.ok(!workflow.includes('--env production'), 'Preview workflow must never target production');

  for (const forbiddenSecretRef of [
    'secrets.NEXT_PUBLIC_SUPABASE_URL',
    'secrets.NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'secrets.SUPABASE_SERVICE_ROLE_KEY',
    'secrets.ADMIN_SETUP_SECRET',
    'secrets.RATE_LIMIT_SALT',
  ]) {
    assert.ok(
      !workflow.includes(forbiddenSecretRef),
      `Preview workflow must NOT reference ${forbiddenSecretRef}`
    );
  }

  const wranglerConfig = readRepoFile('wrangler.jsonc');
  assert.match(wranglerConfig, /https:\/\/preview-isolated\.invalid/);
  assert.ok(!wranglerConfig.includes('SUPABASE_SERVICE_ROLE_KEY'));
  assert.ok(!wranglerConfig.includes('ADMIN_SETUP_SECRET'));
});

test('Phase 11 Contracts - Durable Objects SQLite rate limiter replaces globalThis Map & fails closed', () => {
  const rateLimitCode = readRepoFile('src/lib/security/rate-limit.ts');
  assert.ok(!rateLimitCode.includes('__kronabelRateLimitStore'), 'globalThis Map store must be completely removed');
  assert.ok(!rateLimitCode.includes('new Map'), 'In-memory Map must not exist in rate-limit.ts');
  assert.match(rateLimitCode, /RATE_LIMITER/);
  assert.match(rateLimitCode, /unavailable:\s*true/);

  for (const caller of [
    'src/app/api/admin/setup/route.ts',
    'src/app/api/feedback/route.ts',
  ]) {
    const code = readRepoFile(caller);
    assert.match(code, /await checkRateLimit\(/, `${caller} must await distributed checkRateLimit`);
    assert.match(code, /\.unavailable/, `${caller} must handle unavailable fail-closed 503`);
    assert.match(code, /Retry-After/, `${caller} must preserve Retry-After header`);
  }

  const loginCode = readRepoFile('src/app/api/auth/login/route.ts');
  assert.match(loginCode, /status:\s*410/, 'Legacy login endpoint must stay disabled with 410');

  const wranglerConfig = readRepoFile('wrangler.jsonc');
  assert.match(wranglerConfig, /"main":\s*"\.\/worker\.ts"/);
  assert.match(wranglerConfig, /"name":\s*"RATE_LIMITER"/);
  assert.match(wranglerConfig, /"class_name":\s*"RateLimiterDO"/);
  assert.match(wranglerConfig, /"new_sqlite_classes":\s*\[\s*"RateLimiterDO"\s*\]/);

  const customWorker = readRepoFile('worker.ts');
  assert.match(customWorker, /export\s*\{\s*RateLimiterDO\s*\}/);
});
