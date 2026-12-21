import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, afterEach, it, expect, vi } from "vitest";
import { POST } from "@/app/api/eval/token/route";
import { evaluationPrincipal } from "@/server/auth/evaluation";
import { resolvePrincipal } from "@/server/auth/principal";
import { smoke } from "../../scripts/smoke-eval.mjs";

vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "in-process-only" },
}));
const db = new PGlite();
const one = "10000000-0000-4000-8000-000000000001",
  two = "10000000-0000-4000-8000-000000000002";
const prefs = {
  diet: "veg",
  allergens: ["peanuts"],
  budget: 500,
  city: "Bengaluru",
};
const send = (body: unknown) =>
  POST(
    new Request("http://localhost/api/eval/token", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
async function count(table: string) {
  return (
    await db.query<{ n: number }>(`select count(*)::int n from public.${table}`)
  ).rows[0].n;
}
beforeAll(async () => {
  // Emulate Supabase's pre-existing roles, auth.uid() and auth.users only.
  await db.exec(`
 create role anon;
 create role authenticated;
 create role service_role bypassrls;
 create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as
 $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;
 grant usage on schema auth to authenticated;
 `);
  for (const file of readdirSync("supabase/migrations").sort())
    await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
  // Substitute the network boundary only. The real Supabase JS client builds requests.
  vi.stubGlobal("fetch", async (target: string, init: RequestInit) => {
    const url = new URL(target);
    if (url.pathname === "/rest/v1/rpc/issue_eval") {
      const p = JSON.parse(String(init.body));
      const row = await db.query<{ id: string }>(
        "select public.issue_eval($1,$2,$3,$4,$5) as id",
        [p.p_city, p.p_diet, p.p_allergens, p.p_budget, p.p_digest],
      );
      return Response.json(row.rows[0].id);
    }
    if (url.pathname === "/rest/v1/eval_tokens") {
      const q = url.searchParams;
      if (
        q.get("revoked_at") !== "is.null" ||
        !q.get("expires_at")?.startsWith("gt.")
      )
        return new Response(null, { status: 400 });
      const row = await db.query(
        "select user_id from eval_tokens where digest=$1 and revoked_at is null and expires_at>$2",
        [q.get("digest")?.slice(3), q.get("expires_at")?.slice(3)],
      );
      return Response.json(row.rows);
    }
    return new Response(null, { status: 404 });
  });
});
afterEach(async () => {
  await db.exec("reset role");
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await db.close();
});
it("exercises the complete smoke sequence with an embedded transaction and fake transport", async () => {
  await db.exec("set role service_role");
  await smoke(send);
  expect(await count("eval_identities")).toBe(5);
  expect(await count("profiles")).toBe(5);
  const rows = await db.query(
    "select diet,budget_paise,address from profiles where diet='veg'",
  );
  expect(rows.rows).toEqual(
    Array(2).fill({ diet: "veg", budget_paise: 50000, address: null }),
  );
});
it("binds bearer tokens to distinct unprivileged principals, denies expiry and revocation", async () => {
  await db.exec("set role service_role");
  const a = (await (await send(prefs)).json()).token;
  const b = (await (await send(prefs)).json()).token;
  const first = await resolvePrincipal({
    via: "bearer",
    authorization: "Bearer " + a,
  });
  const second = await evaluationPrincipal("Bearer " + b);
  expect(first?.kind).toBe("eval");
  expect(second?.kind).toBe("eval");
  expect(first?.userId).not.toBe(second?.userId);
  expect(
    await resolvePrincipal({ via: "bearer", authorization: null }),
  ).toBeNull();
  const profile = await db.query(
    "select diet,city,allergens,address,budget_paise from profiles where user_id=$1",
    [first?.userId],
  );
  expect(profile.rows).toEqual([
    {
      diet: "veg",
      city: "Bengaluru",
      allergens: ["peanuts"],
      address: null,
      budget_paise: 50000,
    },
  ]);
  for (const invalid of [
    null,
    "",
    "Basic irrelevant",
    "Bearer tg_" + "x".repeat(43),
  ])
    expect(await evaluationPrincipal(invalid)).toBeNull();
  await db.query("update eval_tokens set revoked_at=now() where user_id=$1", [
    first?.userId,
  ]);
  await db.query(
    "update eval_tokens set expires_at=now()-interval '1 second' where user_id=$1",
    [second?.userId],
  );
  expect(await evaluationPrincipal("Bearer " + a)).toBeNull();
  expect(await evaluationPrincipal("Bearer " + b)).toBeNull();
});
it("rejects bad input with no writes and rolls back a failed last insert", async () => {
  const before = await count("app_users");
  for (const body of [
    "{",
    { ...prefs, diet: "admin" },
    { ...prefs, budget: -1 },
    { ...prefs, budget: 0 },
    { ...prefs, user_id: one },
    { ...prefs, role: "admin" },
    {},
  ]) {
    const result = await send(body);
    expect(result.status).toBe(400);
    expect((await result.json()).error.code).toBeTruthy();
  }
  expect((await send("x".repeat(16500))).status).toBe(413);
  await expect(
    db.exec("select issue_eval('City','veg','{}',500,'bad')"),
  ).rejects.toThrow();
  expect(await count("app_users")).toBe(before);
});
it("enforces customer profile ownership on insert, read and update", async () => {
  await db.exec(`insert into auth.users values ('${one}'),('${two}');
 set role authenticated;set request.jwt.claim.sub='${one}';
 insert into profiles(user_id,city,address,diet,budget_paise) values ('${one}','Pune','Road 5','jain',500);
 update profiles set budget_paise=30000 where user_id='${one}';`);
  expect(await count("profiles")).toBe(1);
  await db.exec(`set request.jwt.claim.sub='${two}'`);
  expect(await count("profiles")).toBe(0);
  expect(
    (await db.query("update profiles set diet='veg' returning user_id")).rows,
  ).toHaveLength(0);
  await expect(
    db.exec(
      `insert into profiles(user_id,city,address,diet,budget_paise) values ('${one}','Pune','Road 5','jain',100)`,
    ),
  ).rejects.toThrow(/row-level security/);
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    await expect(db.exec("select * from eval_tokens")).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      db.exec("select issue_eval('Pune','veg','{}',100,repeat('a',64))"),
    ).rejects.toThrow(/permission denied/);
  }
});
it("restricts cart and order children to their owner and checks high-value approval", async () => {
  await db.exec(`
 insert into restaurants values ('r','Example','Pune','Example',null,18,73,null,'08:00','22:00');
 insert into menu_items values ('m','r','Example',200001,'veg',false,null,20);
 insert into carts(user_id) values('${one}');
 insert into cart_items select id,'m',1 from carts;
 insert into order_confirmations(user_id,cart_id,cart_revision,total_paise,expires_at)
 select user_id,id,0,200001,now()+interval '5 minutes' from carts;`);
  await expect(
    db.exec("update order_confirmations set consumed_at=now()"),
  ).rejects.toThrow(/check constraint/);
  await db.exec(`update order_confirmations set extra_approved_at=now(),consumed_at=now();
 insert into orders(user_id,confirmation_id,total_paise) select user_id,id,total_paise from order_confirmations;
 insert into order_items select id,'m','Example',200001,1 from orders;
 insert into order_status_history(order_id,status) select id,status from orders;
 set role authenticated;set request.jwt.claim.sub='${one}';`);
  const tables = [
    "carts",
    "cart_items",
    "orders",
    "order_items",
    "order_status_history",
  ];
  for (const table of tables) expect(await count(table)).toBe(1);
  await db.exec(`set request.jwt.claim.sub='${two}'`);
  for (const table of tables) expect(await count(table)).toBe(0);
  await expect(db.exec("update cart_items set quantity=2")).rejects.toThrow(
    /permission denied/,
  );
  await db.exec("reset role");
  await expect(
    db.exec("update order_confirmations set consumed_at=null"),
  ).rejects.toThrow(/cannot be changed/);
});
it("upserts a catalog twice and rolls back a broken reference", async () => {
  await db.exec("set role service_role");
  const r = {
    id: "test-seed",
    name: "Test",
    city: "Test",
    cuisine: "Test",
    latitude: 0,
    longitude: 0,
    opens: "08:00",
    closes: "20:00",
  };
  const d = {
    id: "test-dish",
    restaurant_id: r.id,
    name: "Test",
    price_paise: 200,
    prep_minutes: 5,
  };
  const write = (restaurant: typeof r, item: typeof d) =>
    db.query("select seed_catalog($1,$2)", [
      JSON.stringify([restaurant]),
      JSON.stringify([item]),
    ]);
  await write(r, d);
  await write(r, d);
  await expect(
    write({ ...r, name: "Rollback" }, { ...d, restaurant_id: "unknown" }),
  ).rejects.toThrow();
  expect(
    (await db.query("select name from restaurants where id='test-seed'")).rows,
  ).toEqual([{ name: "Test" }]);
});
it("checks grants, RLS and timestamps across all 12 tables", async () => {
  const { rows } = await db.query(`select count(*)::int as total,
 count(*) filter (where c.relrowsecurity and not has_table_privilege('anon',c.oid,'select')
 and exists (select 1 from pg_index where indrelid=c.oid and indisprimary)
 and 2=(select count(*) from pg_attribute where attrelid=c.oid and attname in ('created_at','updated_at')))::int as protected
 from pg_class c where relnamespace='public'::regnamespace and relkind='r'`);
  expect(rows).toEqual([{ total: 12, protected: 12 }]);
});
it("rejects malformed and negative requests with distinct error codes", async () => {
  const malformed = await send("{");
  expect(await malformed.json()).toEqual({ error: { code: "invalid_json" } });
  const rejected = await send({ ...prefs, budget: -20 });
  expect(await rejected.json()).toEqual({
    error: { code: "invalid_profile", fields: ["budget"] },
  });
});
it("preserves creation time on profile edits and blocks sensitive reads", async () => {
  await db.exec(`insert into auth.users values ('20000000-0000-4000-8000-000000000003');
 set role authenticated;set request.jwt.claim.sub='20000000-0000-4000-8000-000000000003';
 insert into profiles(user_id,diet,city,address,budget_paise) values(auth.uid(),'veg','Pune','Test Road',30000);`);
  const before = await db.query<{ created_at: Date }>(
    "select created_at from profiles",
  );
  const after = await db.query(
    "update profiles set budget_paise=45000,created_at='2000-01-01' returning created_at, updated_at>=created_at as valid",
  );
  expect(after.rows).toEqual([{ ...before.rows[0], valid: true }]);
  for (const t of [
    "eval_identities",
    "eval_tokens",
    "app_users",
    "order_confirmations",
  ])
    await expect(db.exec("select * from " + t)).rejects.toThrow(
      /permission denied/,
    );
});
