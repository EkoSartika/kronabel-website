import { NextResponse, type NextRequest } from "next/server";
import { requireAdminUser } from "@/lib/auth/admin-api";

export async function GET(request: NextRequest) {
  const auth = await requireAdminUser(request.headers);
  if (!auth.ok) {
    return auth.response;
  }

  return NextResponse.json({
    user: {
      id: auth.user.id,
      email: auth.user.email,
      username: auth.user.username,
      role: auth.user.role,
    },
  });
}
