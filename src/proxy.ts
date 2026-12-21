import type { NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/middleware";
export async function proxy(request: NextRequest) {
  return createClient(request);
}
export const config = {
  matcher: ["/", "/profile/:path*", "/login", "/auth/confirm"],
};
