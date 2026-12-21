import "server-only";
import type { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { browserAuth } from "@/server/config";

export function createClient(
  jar: Awaited<ReturnType<typeof cookies>>,
  writable = false,
) {
  if (!browserAuth) return null;
  // Only Server Actions write here. Proxy refreshes cookies for Server Components.
  return createServerClient(browserAuth.url, browserAuth.key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(items) {
        if (writable)
          for (const { name, value, options } of items)
            jar.set(name, value, options);
      },
    },
  });
}
