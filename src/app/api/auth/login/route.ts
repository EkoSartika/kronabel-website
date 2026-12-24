import { NextResponse } from "next/server";

const LEGACY_LOGIN_DISABLED_PAYLOAD = {
  error:
    "Endpoint login berbasis kata sandi telah dinonaktifkan. Silakan autentikasi melalui Cloudflare Access.",
  code: "LEGACY_AUTH_DISABLED",
};

export async function POST() {
  return NextResponse.json(LEGACY_LOGIN_DISABLED_PAYLOAD, { status: 410 });
}

export async function GET() {
  return NextResponse.json(LEGACY_LOGIN_DISABLED_PAYLOAD, { status: 410 });
}
