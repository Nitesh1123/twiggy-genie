import { it, expect, vi, afterEach } from "vitest";
import { allowedOrigin } from "@/server/commerce/http";
vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());
it("preserves port and host for normalized loopback URLs and pins deployment origin", () => {
  const check = (origin: string) =>
    allowedOrigin(
      new Request("http://localhost:3192/api/chat", {
        headers: { host: "127.0.0.1:3192", origin },
      }),
    );
  expect(check("http://127.0.0.1:3192")).toBe(true);
  expect(check("http://localhost:3192")).toBe(false);
  expect(check("http://127.0.0.1:3000")).toBe(false);
  expect(check("null")).toBe(false);
  vi.stubEnv("TWIGGY_PUBLIC_ORIGIN", "https://twiggy.example");
  expect(check("https://twiggy.example")).toBe(true);
  expect(check("https://twiggy.example.evil")).toBe(false);
});
