import type { NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/middleware";
export async function proxy(request: NextRequest) {
  return createClient(request);
}
export const config = {
  matcher: [
    "/",
    "/preferences",
    "/profile/:path*",
    "/order/:path*",
    "/login",
    "/auth/confirm",
  ],
};
