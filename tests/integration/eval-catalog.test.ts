import { describe, it, expect, vi } from "vitest";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { target, runImport } from "../../scripts/eval-catalog";
import { root } from "../../scripts/official";
import { setup } from "../support/commerce";

vi.mock("server-only", () => ({}));
vi.mock("@/server/deployment", () => ({ evaluationProject: "z".repeat(20) }));
vi.mock("@/server/config", () => ({ privileged: null }));
const ref = "z".repeat(20),
  dev = "bmpvdpypivtzwndzoqxc";
const file = resolve("synthetic-only");
const args = ["--config", file, "--ref", ref];
const url = "https://" + ref + ".supabase.co";
const content = [
  "TWIGGY_EVAL_PROJECT_REF=" + ref,
  "NEXT_PUBLIC_SUPABASE_URL=" + url,
  "SUPABASE_SECRET_KEY=sb_secret_" + "x".repeat(32),
].join("\n");
const dry = [...args, "--dry-run"];
it("requires the independent pin, file, CLI ref and a canonical host", () => {
  expect(target(dry, content, ref)).toMatchObject({ url, mode: "--dry-run" });
  for (const pin of ["", "q".repeat(20)])
    expect(() => target(dry, content, pin)).toThrow();
  expect(() =>
    target(
      dry.map((x) => (x === ref ? dev : x)),
      content.replaceAll(ref, dev),
      dev,
    ),
  ).toThrow();
  for (const u of [
    "http://" + ref + ".supabase.co",
    url + "/",
    url + "?test",
    url + ".example.org",
    url + ":443",
    url + "@example.org",
    url.replace(ref, dev),
  ])
    expect(() => target(dry, content.replace(url, u), ref)).toThrow();
  for (const value of [
    content.replace(ref, dev),
    content.split("\n").slice(0, 2).join("\n"),
    content.replace("sb_secret_", "sb_publishable_"),
    content + "\nX=1",
    content + "\n" + content,
    "",
  ])
    expect(() => target(dry, value, ref)).toThrow();
  for (const flags of [
    [],
    ["--seed"],
    ["--apply"],
    ["--check", "--apply"],
    ["--apply", "--confirm-ref", dev],
    ["--apply", "--confirm-ref", ref, "--apply"],
  ])
    expect(() => target([...args, ...flags], content, ref)).toThrow();
});

describe.skipIf(!existsSync(root))(
  "evaluation importer with real local SQL and mocked provider transport",
  () => {
    const db = setup(false);
    it("checks offline, reads without writes, commits once, verifies every field and refuses drift", async () => {
      const methods: string[] = [];
      const send = vi.fn(
        async (input: RequestInfo | URL, init?: RequestInit) => {
          const u = new URL(String(input)),
            method = init?.method ?? "GET";
          if (u.origin !== url || init?.redirect !== "error")
            throw Error("network boundary");
          methods.push(method);
          if (
            method === "GET" &&
            u.pathname === "/rest/v1/rpc/eval_import_ready"
          ) {
            const result = await db.query<{ v: boolean }>(
              "select eval_import_ready() v",
            );
            return Response.json(result.rows[0].v);
          }
          if (
            method === "POST" &&
            u.pathname === "/rest/v1/rpc/import_eval_catalog"
          ) {
            const p = JSON.parse(String(init?.body));
            const result = await db.query<{ v: unknown }>(
              "select import_eval_catalog($1,$2) v",
              [JSON.stringify(p.p_restaurants), JSON.stringify(p.p_dishes)],
            );
            return Response.json(result.rows[0].v);
          }
          const table = u.pathname.split("/").at(-1);
          if (table !== "restaurants" && table !== "menu_items")
            throw Error("unexpected endpoint");
          const count = Number(
            (
              await db.query<{ n: number }>(
                "select count(*) as n from " + table,
              )
            ).rows[0].n,
          );
          const headers = { "Content-Range": "*/" + count };
          if (method === "HEAD") return new Response(null, { headers });
          if (method !== "GET") throw Error("unexpected method");
          const fields = u.searchParams.get("select")!;
          if (!/^[a-z_,]+$/.test(fields)) throw Error("unexpected fields");
          // PostgREST encodes PostgreSQL numerics as JSON numbers. Use the database encoder.
          const rows = await db.query<{ v: unknown }>(
            "select row_to_json(page) v from (select " +
              fields +
              " from " +
              table +
              " order by id limit 500 offset $1) page",
            [Number(u.searchParams.get("offset") ?? 0)],
          );
          return Response.json(
            rows.rows.map((r) => r.v),
            { headers },
          );
        },
      );
      vi.stubGlobal("fetch", send);
      const check = [...args, "--check"];
      const apply = [...args, "--apply", "--confirm-ref", ref];
      await expect(runImport(dry, content)).resolves.toContain("local");
      expect(send).not.toHaveBeenCalled();
      await expect(runImport(check, content)).resolves.toContain("empty");
      expect(methods).toEqual(["GET", "HEAD", "HEAD"]);
      await db.exec(
        "reset role; alter table public.carts disable row level security; set role service_role",
      );
      await expect(runImport(apply, content)).rejects.toThrow();
      expect(methods).not.toContain("POST");
      await db.exec(
        "reset role; alter table public.carts enable row level security; set role service_role",
      );
      await expect(runImport(apply, content)).resolves.toContain("Committed");
      await expect(runImport(apply, content)).resolves.toContain("No write");
      const post = send.mock.calls.find(
        ([, init]) => init?.method === "POST",
      )![1]!;
      const body = JSON.parse(String(post.body));
      await expect(
        db.query("select import_eval_catalog($1,$2)", [
          JSON.stringify(body.p_restaurants),
          JSON.stringify(body.p_dishes),
        ]),
      ).rejects.toThrow(/no longer empty/);
      await db.exec(
        "update restaurants set name='drift' where id=(select min(id) from restaurants)",
      );
      await expect(runImport(apply, content)).rejects.toThrow(/mismatch/);
      await db.exec(
        "reset role;delete from menu_items where id=(select min(id) from menu_items);set role service_role",
      );
      await expect(runImport(apply, content)).rejects.toThrow();
      expect(methods.filter((m) => m === "POST")).toHaveLength(1);
    });
  },
);
