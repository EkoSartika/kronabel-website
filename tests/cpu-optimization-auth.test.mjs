import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createServerClient } from "@supabase/ssr";
import { createPublicClient } from "../src/lib/supabase/public.ts";

function readRepoFile(relPath) {
  return fs.readFileSync(path.resolve(relPath), "utf8");
}

function makeJwt(expSecondsFromNow) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: "admin-user-1",
      aud: "authenticated",
      role: "authenticated",
      exp: Math.floor(Date.now() / 1000) + expSecondsFromNow,
    })
  ).toString("base64url");
  return `${header}.${payload}.sig`;
}

test("Opt-1: Middleware matcher dibatasi ke /admin/:path* (Varian A) tanpa catch-all rute publik", () => {
  const mw = readRepoFile("src/middleware.ts");
  assert.match(mw, /matcher:\s*\[\s*["']\/admin\/:path\*["']\s*\]/);
  assert.doesNotMatch(mw, /\(\?!/, "Catch-all regex matcher publik harus dihapus");
  assert.match(mw, /pathname\s*===\s*["']\/admin\/login["']/);
  assert.match(mw, /pathname\s*===\s*["']\/admin\/setup["']/);
  assert.match(mw, /authenticateAccessAdmin/);
  assert.match(mw, /verifyCloudflareAccessJwt/);
});

test("Opt-2: createPublicClient dan getPageContent bebas cookies() dan short-circuit pada env kosong/.invalid", async () => {
  const publicCode = readRepoFile("src/lib/supabase/public.ts");
  const contentCode = readRepoFile("src/lib/supabase/content.ts");

  assert.doesNotMatch(publicCode, /from\s+["']next\/headers["']|await\s+cookies\(|from\s+["']\.\/server["']/);
  assert.doesNotMatch(contentCode, /getPageContent[\s\S]*from\s+["']next\/headers["']/);
  assert.match(contentCode, /getSiteSetting[\s\S]*createPublicClient\(\)/);
  assert.match(contentCode, /eq\(["']is_public["'],\s*true\)/);
  assert.match(contentCode, /getPageContent[\s\S]*createPublicClient\(\)/);
  assert.match(contentCode, /eq\(["']status["'],\s*["']published["']\)/);
  assert.match(contentCode, /getAllPageContents[\s\S]*await createClient\(\)/);

  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  try {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    assert.equal(createPublicClient(), null);

    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://preview-isolated.invalid";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "preview-isolated-anon-key-not-active";
    assert.equal(createPublicClient(), null);
  } finally {
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevKey;
  }
});

test("Opt-2B: Halaman publik CMS memakai Dynamic SSR (force-dynamic), tidak dikompilasi Static, pre-serialize JsonLd, dan tidak bocorkan data admin", () => {
  for (const pagePath of [
    "src/app/page.tsx",
    "src/app/dukungan/page.tsx",
    "src/app/tentang/page.tsx",
    "src/app/unduh/page.tsx",
    "src/app/panduan/page.tsx",
    "src/app/riwayat-versi/page.tsx",
    "src/app/masukan/page.tsx",
  ]) {
    const code = readRepoFile(pagePath);
    assert.match(
      code,
      /export const dynamic\s*=\s*["']force-dynamic["'];/,
      `${pagePath} harus mengekspor dynamic = "force-dynamic"`
    );
    assert.doesNotMatch(
      code,
      /export const revalidate\s*=/,
      `${pagePath} tidak boleh mengekspor revalidate statis/ISR`
    );
    assert.doesNotMatch(code, /admin_users|createAdminClient|from\(["']feedback["']\)|cookies\(/);
  }

  const prerenderManifestPath = path.resolve(".next/prerender-manifest.json");
  if (fs.existsSync(prerenderManifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(prerenderManifestPath, "utf8"));
    const prerenderedRoutes = Object.keys(manifest.routes || {});
    for (const dynamicRoute of ["/", "/dukungan", "/tentang", "/unduh", "/panduan", "/riwayat-versi", "/masukan"]) {
      assert.equal(
        prerenderedRoutes.includes(dynamicRoute),
        false,
        `Rute ${dynamicRoute} tidak boleh dikompilasi sebagai Static/ISR di prerender-manifest.json`
      );
    }
  }

  const jsonLdCode = readRepoFile("src/components/JsonLd.tsx");
  assert.match(jsonLdCode, /const SERIALIZED_STRUCTURED_DATA\s*=\s*JSON\.stringify\(/);
});

test("Phase 18: Static Assets Cache hanya melayani halaman statis non-CMS, CMS & admin tetap force-dynamic", () => {
  const openNextConfig = readRepoFile("open-next.config.ts");
  assert.match(openNextConfig, /static-assets-incremental-cache/);
  assert.match(openNextConfig, /incrementalCache:\s*staticAssetsIncrementalCache/);
  assert.match(openNextConfig, /enableCacheInterception:\s*true/);
  assert.doesNotMatch(openNextConfig, /r2IncrementalCache|regionalCache|kvIncrementalCache/);

  const adminLayout = readRepoFile("src/app/admin/layout.tsx");
  assert.match(
    adminLayout,
    /export const dynamic\s*=\s*["']force-dynamic["'];/,
    "admin/layout.tsx wajib mengekspor force-dynamic agar rute admin tidak masuk staticAssetsIncrementalCache"
  );

  const privacyPage = readRepoFile("src/app/privasi/page.tsx");
  assert.match(
    privacyPage,
    /export const dynamic\s*=\s*["']force-dynamic["'];/,
    "src/app/privasi/page.tsx wajib force-dynamic setelah dipindahkan ke CMS"
  );

  for (const staticRouteFile of [
    "src/app/robots.ts",
    "src/app/sitemap.ts",
  ]) {
    const code = readRepoFile(staticRouteFile);
    assert.doesNotMatch(
      code,
      /getPageContent|getPublicPageContent|getSiteSetting|getPublicSiteSettingValue|createClient|createAdminClient|resolveD1Database|cookies\(|export const revalidate\s*=/,
      `${staticRouteFile} harus tetap statis murni bebas CMS/D1/revalidate TTL`
    );
  }

  const prerenderManifestPath = path.resolve(".next/prerender-manifest.json");
  if (fs.existsSync(prerenderManifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(prerenderManifestPath, "utf8"));
    const routes = manifest.routes || {};
    for (const key of Object.keys(routes)) {
      assert.equal(key.startsWith("/admin"), false, `Rute admin ${key} tidak boleh masuk prerender-manifest`);
    }
    assert.equal(Object.hasOwn(routes, "/privasi"), false, "/privasi harus dynamic SSR setelah dikelola CMS");
    for (const staticRoute of ["/robots.txt", "/sitemap.xml"]) {
      assert.ok(Object.hasOwn(routes, staticRoute), `${staticRoute} harus masuk prerender-manifest`);
      assert.equal(routes[staticRoute].initialRevalidateSeconds, false, `${staticRoute} harus SSG murni`);
    }
  }
});

test("Tahap A: @supabase/ssr getUser() memicu refresh token dan setAll() saat access token kedaluwarsa", async () => {
  const expiredJwt = makeJwt(-120);
  const freshJwt = makeJwt(3600);
  const initialSession = {
    access_token: expiredJwt,
    refresh_token: "old-refresh-token",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) - 120,
    token_type: "bearer",
    user: { id: "admin-user-1", email: "admin@example.com" },
  };

  const cookieJar = new Map([
    ["sb-mock-auth-token", `base64-${Buffer.from(JSON.stringify(initialSession)).toString("base64url")}`],
  ]);
  const setCalls = [];
  let refreshCalled = 0;

  const mockFetch = async (input, init) => {
    const url = String(input);
    if (url.includes("/auth/v1/token?grant_type=refresh_token")) {
      refreshCalled += 1;
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      assert.equal(body.refresh_token, "old-refresh-token");
      return new Response(
        JSON.stringify({
          access_token: freshJwt,
          refresh_token: "new-rotated-refresh-token",
          expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          token_type: "bearer",
          user: { id: "admin-user-1", email: "admin@example.com" },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (url.includes("/auth/v1/user")) {
      const authHeader = new Headers(init?.headers).get("authorization");
      assert.equal(authHeader, `Bearer ${freshJwt}`);
      return new Response(
        JSON.stringify({ id: "admin-user-1", email: "admin@example.com" }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    return new Response("Not Found", { status: 404 });
  };

  const supabase = createServerClient("https://mock.supabase.co", "anon-key", {
    global: { fetch: mockFetch },
    cookies: {
      getAll() {
        return [...cookieJar.entries()].map(([name, value]) => ({ name, value }));
      },
      setAll(cookiesToSet) {
        for (const c of cookiesToSet) {
          setCalls.push(c);
          cookieJar.set(c.name, c.value);
        }
      },
    },
  });

  const { data, error } = await supabase.auth.getUser();
  assert.equal(error, null);
  assert.equal(data.user?.id, "admin-user-1");
  assert.equal(refreshCalled, 1);
  assert.ok(setCalls.length >= 1, "setAll() wajib dipanggil untuk meneruskan Set-Cookie ke browser");
  const updatedCookie = cookieJar.get("sb-mock-auth-token") || "";
  assert.ok(updatedCookie.startsWith("base64-"));
  const decoded = JSON.parse(Buffer.from(updatedCookie.slice("base64-".length), "base64url").toString("utf8"));
  assert.equal(decoded.refresh_token, "new-rotated-refresh-token");
  assert.equal(decoded.access_token, freshJwt);
});

test("Tahap A: Refresh token kedaluwarsa menolak sesi dan API CMS tetap menegakkan RBAC serta revalidatePath", async () => {
  const expiredJwt = makeJwt(-120);
  const expiredSession = {
    access_token: expiredJwt,
    refresh_token: "expired-refresh-token",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) - 120,
    token_type: "bearer",
    user: { id: "admin-user-1", email: "admin@example.com" },
  };
  const cookieJar = new Map([
    ["sb-mock-auth-token", `base64-${Buffer.from(JSON.stringify(expiredSession)).toString("base64url")}`],
  ]);

  const supabase = createServerClient("https://mock.supabase.co", "anon-key", {
    global: {
      fetch: async () =>
        new Response(
          JSON.stringify({ error: "invalid_grant", error_description: "Invalid Refresh Token: Already Used" }),
          { status: 400, headers: { "content-type": "application/json" } }
        ),
    },
    cookies: {
      getAll() {
        return [...cookieJar.entries()].map(([name, value]) => ({ name, value }));
      },
      setAll() {},
    },
  });

  const { data, error } = await supabase.auth.getUser();
  assert.equal(data.user, null);
  assert.ok(error);

  for (const route of [
    "src/app/api/admin/content/route.ts",
    "src/app/api/admin/feedback/route.ts",
    "src/app/api/admin/media/route.ts",
    "src/app/api/admin/settings/route.ts",
  ]) {
    const code = readRepoFile(route);
    assert.match(code, /requireAdminPermission\(/);
    assert.match(code, /if\s*\(!auth\.ok\)/);
  }

  const contentRoute = readRepoFile("src/app/api/admin/content/route.ts");
  const settingsRoute = readRepoFile("src/app/api/admin/settings/route.ts");
  assert.match(contentRoute, /revalidatePath\(["']\/["'],\s*["']layout["']\)/);
  assert.match(settingsRoute, /revalidatePath\(["']\/["'],\s*["']layout["']\)/);
  assert.match(settingsRoute, /"settings:write"/);
});
