import { it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import type { CookieMethodsServer } from "@supabase/ssr";
import { proxy } from "@/proxy";
import { createClient } from "@/utils/supabase/client";

const { claims, browser } = vi.hoisted(() => ({
  claims: vi.fn(),
  browser: vi.fn(),
}));
vi.mock("@/server/config", () => ({
  browserAuth: {
    url: "https://example.invalid",
    key: "sb_publishable_example",
  },
}));
vi.mock("@supabase/ssr", () => ({
  createBrowserClient: browser,
  createServerClient: (
    _url: string,
    _key: string,
    { cookies }: { cookies: CookieMethodsServer },
  ) => ({
    auth: {
      getClaims: async () => {
        claims(await cookies.getAll());
        await cookies.setAll?.(
          [
            {
              name: "session",
              value: "renewed",
              options: { httpOnly: true, path: "/" },
            },
          ],
          { "Cache-Control": "no-store", Pragma: "no-cache", Expires: "0" },
        );
      },
    },
  }),
}));
it("refreshes both copies of cookies and preserves the SSR cache headers", async () => {
  const request = new NextRequest("http://localhost/profile", {
    headers: { cookie: "session=old" },
  });
  const response = await proxy(request);
  expect(claims).toHaveBeenCalledWith([{ name: "session", value: "old" }]);
  expect(request.cookies.get("session")?.value).toBe("renewed");
  expect(response.cookies.get("session")).toMatchObject({
    value: "renewed",
    httpOnly: true,
    path: "/",
  });
  expect(response.headers.get("cache-control")).toMatch(/private, no-store/);
  expect(response.headers.get("pragma")).toBe("no-cache");
  expect(response.headers.get("expires")).toBe("0");
});
it("uses the publishable key in the browser and rejects missing configuration", () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_example");
  try {
    createClient();
    expect(browser).toHaveBeenCalledWith(
      "https://example.invalid",
      "sb_publishable_example",
    );
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    expect(() => createClient()).toThrow("configuration");
    expect(browser).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllEnvs();
  }
});
