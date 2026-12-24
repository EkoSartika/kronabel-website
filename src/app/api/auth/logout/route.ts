import { NextResponse } from "next/server";
import { ACCESS_LOGOUT_PATH } from "@/lib/auth/admin-api";

export async function POST() {
  return NextResponse.json({
    success: true,
    logoutUrl: ACCESS_LOGOUT_PATH,
  });
}
