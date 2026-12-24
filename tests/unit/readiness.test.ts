import { expect, it, vi } from "vitest";
import { GET as live } from "@/app/api/health/route";
import { GET as ready } from "@/app/api/ready/route";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/server/commerce/store", () => ({ rpc }));
it("keeps liveness separate from a missing admission function without disclosing details", async () => {
  expect(live().status).toBe(200);
  rpc.mockImplementation(async (name: string) => {
    if (name === "eval_import_ready") return true;
    throw Error("PGRST202 private configuration");
  });
  const r = await ready();
  expect(r.status).toBe(503);
  expect(await r.json()).toEqual({ status: "unavailable" });
  expect(r.headers.get("cache-control")).toContain("no-store");
});
it("requires a healthy schema and the expected non-mutating denial", async () => {
  rpc.mockImplementation(async (name: string) => name === "eval_import_ready");
  expect((await ready()).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith(
    "commerce_limit",
    { uid: null, kind: "read", lease: null },
    expect.any(AbortSignal),
  );
  for (const value of [true, null, "false"]) {
    rpc.mockImplementation(async (name: string) =>
      name === "eval_import_ready" ? true : value,
    );
    expect((await ready()).status).toBe(503);
  }
  rpc.mockResolvedValue(false);
  expect((await ready()).status).toBe(503);
});
