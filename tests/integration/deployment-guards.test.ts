import { expect, it, vi, afterEach } from "vitest";
import { setup, identity } from "../support/commerce";
import { execute } from "@/server/commerce/service";
import { POST as issue } from "@/app/api/eval/token/route";
import { GET as read, POST as write } from "@/app/api/[...commerce]/route";
import { GET as events } from "@/app/api/orders/[orderId]/events/route";
import { POST as mcp } from "@/app/mcp/route";
import { POST as chat } from "@/app/api/chat/route";
import { limit, releaseStream } from "@/server/limits";

vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));
vi.mock("@/server/auth/session", () => ({ currentAccount: async () => null }));
const db = setup();
afterEach(() => {
  vi.unstubAllEnvs();
});
const req = (path: string, authorization: string, body?: unknown) =>
  new Request("http://localhost" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      authorization,
      "Content-Type": "application/json",
      "X-Forwarded-For": crypto.randomUUID(),
    },
    body: JSON.stringify(body),
  });
const count = async (sql: string) =>
  Number(
    (await db.query<{ n: number }>("select count(*) n from " + sql)).rows[0].n,
  );
async function fill(uid: string, kind: string, n: number) {
  await db.query(
    "insert into twiggy_private.traffic(lane,owner_id,admitted) select $1,$2,now() from generate_series(1,$3::int)",
    [kind, uid, n],
  );
}
it("keeps owner quotas independent and aggregate reservations distributed, with no write after denial", async () => {
  const a = await identity(),
    b = await identity();
  const cart = () => read(req("/api/cart", a.authorization));
  expect((await cart()).status).toBe(200);
  await fill(a.uid, "read", 119);
  const denied = await cart();
  expect(denied.status).toBe(429);
  expect(denied.headers.get("Cache-Control")).toContain("no-store");
  expect(denied.headers.get("Retry-After")).toBeTruthy();
  expect(await denied.json()).toEqual({ error: { code: "rate_limit" } });
  expect((await read(req("/api/cart", b.authorization))).status).toBe(200);
  await fill(a.uid, "read", 1079);
  expect((await read(req("/api/cart", b.authorization))).status).toBe(429);
  await db.exec(
    "update twiggy_private.traffic set admitted=now()-interval '61 seconds'",
  );
  expect((await cart()).status).toBe(200);
  await fill(a.uid, "write", 60);
  expect(
    (
      await write(
        req("/api/cart/items", a.authorization, {
          itemId: "rice",
          quantity: 1,
          revision: 0,
        }),
      )
    ).status,
  ).toBe(429);
  expect(await count("cart_items")).toBe(0);
  await fill(a.uid, "mcp", 180);
  expect((await mcp(req("/mcp", a.authorization, {}))).status).toBe(429);
  expect((await mcp(req("/mcp", "Bearer invalid", {}))).status).toBe(401);
  await fill(a.uid, "chat", 30);
  expect(
    (
      await chat(
        req("/api/chat", a.authorization, {
          requestId: crypto.randomUUID(),
          message: "find rice",
        }),
      )
    ).status,
  ).toBe(429);
  expect(await count("twiggy_private.requests")).toBe(0);
});
it("limits concurrent tracking per owner, releases errors, and expires abandoned leases", async () => {
  const a = await identity(),
    b = await identity(),
    ticket = crypto.randomUUID();
  const stream = () =>
    events(req("/api/orders/test/events", a.authorization), {
      params: Promise.resolve({ orderId: crypto.randomUUID() }),
    });
  expect(await limit(a.uid, "stream", ticket)).toBeNull();
  for (let i = 0; i < 2; i++)
    expect(await limit(a.uid, "stream", crypto.randomUUID())).toBeNull();
  expect((await stream()).status).toBe(429);
  await releaseStream(b.uid, ticket);
  expect((await stream()).status).toBe(429);
  await releaseStream(a.uid, ticket);
  expect((await stream()).status).toBe(404);
  expect(await count("twiggy_private.traffic where ticket is not null")).toBe(
    2,
  );
  await db.exec(
    "update twiggy_private.traffic set admitted=now()-interval '61 seconds'",
  );
  expect((await stream()).status).toBe(404);
  expect(await count("twiggy_private.traffic where ticket is not null")).toBe(
    0,
  );
});
it("rejects browser roles and service attempts to open inference or run retention", async () => {
  for (const role of ["anon", "authenticated"]) {
    await db.exec("reset role;set role " + role);
    for (const sql of [
      "select commerce_limit(gen_random_uuid(),'read')",
      "select commerce_release(gen_random_uuid(),gen_random_uuid())",
      "select import_eval_catalog('[]','[]')",
      "select * from twiggy_private.traffic",
    ])
      await expect(db.exec(sql)).rejects.toThrow(/permission denied/);
  }
  await db.exec("reset role;set role service_role");
  await expect(
    db.exec("update twiggy_private.inference_gate set enabled=true"),
  ).rejects.toThrow(/permission denied/);
  await expect(
    db.exec("select twiggy_private.retire_evaluators(true)"),
  ).rejects.toThrow(/permission denied/);
});
it("honors the operator stop with the app flag on, leaving the provider and meter untouched", async () => {
  const a = await identity();
  await db.exec(
    "reset role;update twiggy_private.inference_gate set enabled=false; set role service_role",
  );
  vi.stubEnv("TWIGGY_AI_ENABLED", "true");
  vi.stubEnv("TWIGGY_AI_DAILY_CALLS", "100");
  vi.stubEnv("GEMINI_API_KEY", "synthetic_" + "x".repeat(30));
  const original = globalThis.fetch;
  const external = vi.fn();
  globalThis.fetch = async (input, init) => {
    if (!String(input).startsWith("http://localhost:54321/")) {
      external();
      throw Error("no external requests");
    }
    return original(input, init);
  };
  try {
    const send = async () => {
      const res = await chat(
        req("/api/chat", a.authorization, {
          message: "find vegetarian dinner",
          requestId: crypto.randomUUID(),
        }),
      );
      return JSON.parse((await res.text()).trim().split("\n").at(-1)!);
    };
    expect(await send()).toMatchObject({
      type: "error",
      code: "ai_unavailable",
      usage: { calls: 0 },
    });
    expect(await count("twiggy_private.requests where inference")).toBe(0);
    await db.exec(
      "reset role;update twiggy_private.inference_gate set enabled=true;set role service_role",
    );
    await db.query(
      "insert into twiggy_private.requests(owner_id,request_id,inference,finished,started) select $1,gen_random_uuid(),true,true,now()-interval '1 hour' from generate_series(1,50)",
      [a.uid],
    );
    expect(await send()).toMatchObject({
      type: "error",
      code: "rate_limit",
      usage: { calls: 0 },
    });
    expect(external).not.toHaveBeenCalled();
  } finally {
    globalThis.fetch = original;
  }
});
it("enforces durable global 10 RPM, global 100/day ceiling, 16-table readiness, and pure-PII skip", async () => {
  expect(
    (
      await db.query<{ ready: boolean }>(
        "select public.eval_import_ready() ready",
      )
    ).rows[0].ready,
  ).toBe(true);
  const a = await identity(),
    b = await identity(),
    c = await identity();
  await db.exec(
    "reset role;delete from twiggy_private.requests;update twiggy_private.inference_gate set enabled=true;set role service_role",
  );
  vi.stubEnv("TWIGGY_AI_ENABLED", "true");
  vi.stubEnv("TWIGGY_AI_DAILY_CALLS", "100");
  vi.stubEnv("GEMINI_API_KEY", "synthetic_" + "x".repeat(30));
  const original = globalThis.fetch;
  const external = vi.fn(async () =>
    Response.json({
      candidates: [
        {
          finishReason: "STOP",
          content: { parts: [{ text: '{"intent":"search","query":"rice"}' }] },
        },
      ],
      usageMetadata: { promptTokenCount: 50, totalTokenCount: 70 },
    }),
  );
  globalThis.fetch = async (input, init) => {
    if (String(input).startsWith("https://generativelanguage.googleapis.com/"))
      return external();
    return original(input, init);
  };
  const send = async (authorization: string, message: string) => {
    const res = await chat(
      req("/api/chat", authorization, {
        message,
        requestId: crypto.randomUUID(),
      }),
    );
    return JSON.parse((await res.text()).trim().split("\n").at(-1)!);
  };
  try {
    // Seed 10 global inference calls within the last 10 seconds across two users.
    await db.query(
      "insert into twiggy_private.threads(owner_id) values($1),($2) on conflict do nothing",
      [a.uid, b.uid],
    );
    await db.query(
      "insert into twiggy_private.requests(owner_id,request_id,inference,finished,started) select $1,gen_random_uuid(),true,true,now()-interval '10 seconds' from generate_series(1,5)",
      [a.uid],
    );
    await db.query(
      "insert into twiggy_private.requests(owner_id,request_id,inference,finished,started) select $1,gen_random_uuid(),true,true,now()-interval '10 seconds' from generate_series(1,5)",
      [b.uid],
    );
    // 11th global call within 1 minute from a third fresh user fails closed.
    expect(await send(c.authorization, "find vegetarian dinner")).toMatchObject(
      { type: "error", code: "rate_limit", usage: { calls: 0 } },
    );
    expect(external).toHaveBeenCalledTimes(0);

    // Aging the 10 rows past 61 seconds restores admission.
    await db.exec(
      "reset role;update twiggy_private.requests set started=now()-interval '2 minutes';set role service_role",
    );
    expect(await send(c.authorization, "find vegetarian rice")).toMatchObject({
      type: "snapshot",
      usage: { calls: 1 },
    });
    expect(external).toHaveBeenCalledTimes(1);

    // Fill global rolling 24h count to 100 across users a (50) and b (50), aged > 1 hour.
    await db.exec(
      "reset role;delete from twiggy_private.requests;set role service_role",
    );
    await db.query(
      "insert into twiggy_private.requests(owner_id,request_id,inference,finished,started) select $1,gen_random_uuid(),true,true,now()-interval '2 hours' from generate_series(1,50)",
      [a.uid],
    );
    await db.query(
      "insert into twiggy_private.requests(owner_id,request_id,inference,finished,started) select $1,gen_random_uuid(),true,true,now()-interval '2 hours' from generate_series(1,50)",
      [b.uid],
    );
    // Fresh user c (0/50 personal) is still blocked by the durable 100/day global ceiling.
    expect(await send(c.authorization, "find vegetarian dinner")).toMatchObject(
      { type: "error", code: "rate_limit", usage: { calls: 0 } },
    );
    // Even a direct RPC passing limit=500 is clamped to 100 by PostgreSQL.
    const rid = crypto.randomUUID();
    await db.query(
      "select public.commerce_chat($1,'begin',$2,null,'{}'::jsonb)",
      [c.uid, rid],
    );
    const clamped = await db.query<{ r: { failure?: string } }>(
      "select public.commerce_chat($1,'meter',$2,null,'{\"limit\":500}'::jsonb) r",
      [c.uid, rid],
    );
    expect(clamped.rows[0].r).toEqual({ failure: "rate_limit" });
    await db.query(
      "select public.commerce_chat($1,'finish',$2,null,'{}'::jsonb)",
      [c.uid, rid],
    );
    expect(external).toHaveBeenCalledTimes(1);

    // Pure-PII messages skip unpaid inference without spending quota or leaking raw details.
    await db.exec(
      "reset role;delete from twiggy_private.requests;set role service_role",
    );
    const pii = await send(
      c.authorization,
      "My address is 42 MG Road, Pune 411001, phone 9876543210",
    );
    expect(pii).toMatchObject({
      type: "snapshot",
      usage: { calls: 0, route: "rules" },
    });
    expect(external).toHaveBeenCalledTimes(1);
    expect(await count("twiggy_private.requests where inference")).toBe(0);
    expect(JSON.stringify(pii)).not.toMatch(/42 MG Road|411001|9876543210/);
  } finally {
    globalThis.fetch = original;
    await db.exec(
      "reset role;delete from twiggy_private.requests;set role service_role",
    );
  }
});
it("previews retirement without deleting and preserves customer, live and recently active identities", async () => {
  const old = await identity(),
    live = await identity(),
    recent = await identity();
  await read(req("/api/cart", old.authorization));
  await execute(old.uid, "add", { itemId: "rice", quantity: 1, revision: 0 });
  const { confirmationId } = await execute(old.uid, "preview", { revision: 1 });
  await execute(old.uid, "place", { confirmationId, confirmed: true });
  const ordersBefore = await count("orders");
  expect(ordersBefore).toBeGreaterThan(0);
  await db.exec(
    "reset role;insert into auth.users(id) values(gen_random_uuid());alter table public.app_users disable trigger stamp_twiggy_row",
  );
  await db.query(
    "update public.app_users set created_at=now()-interval '5 days' where id in ($1,$2)",
    [old.uid, recent.uid],
  );
  await db.exec("alter table public.app_users enable trigger stamp_twiggy_row");
  await db.query(
    "update eval_tokens set expires_at=now()-interval '3 days' where user_id in ($1,$2)",
    [old.uid, recent.uid],
  );
  await db.query("insert into twiggy_private.threads(owner_id) values($1)", [
    recent.uid,
  ]);
  await db.query(
    "insert into twiggy_private.requests(owner_id,request_id) values($1,gen_random_uuid())",
    [recent.uid],
  );
  const retire = async (apply: boolean) =>
    (
      await db.query<{ n: number }>(
        "select twiggy_private.retire_evaluators($1) n",
        [apply],
      )
    ).rows[0].n;
  const before = await count("app_users");
  expect(await retire(false)).toBe(1);
  expect(await count("app_users")).toBe(before);
  expect(await retire(true)).toBe(1);
  expect(await count("orders")).toBe(ordersBefore - 1);
  expect(await count("app_users")).toBe(before - 1);
  expect(await count("app_users where kind='customer'")).toBe(1);
  expect(
    (
      await db.query(
        "select user_id from profiles where user_id in ($1,$2,$3)",
        [old.uid, live.uid, recent.uid],
      )
    ).rows,
  ).toHaveLength(2);
  expect(await retire(true)).toBe(0);
  await db.exec("set role service_role");
});
it("admits a 40-token evaluator burst and denies excess issuance without writing partial accounts", async () => {
  const send = () =>
    issue(
      req("/api/eval/token", "", {
        diet: "veg",
        allergens: [],
        city: "Pune",
        budget: 500,
      }),
    );
  const batch = await Promise.all(Array.from({ length: 40 }, send));
  expect(batch.every((r) => r.status === 200)).toBe(true);
  expect(
    new Set(await Promise.all(batch.map(async (r) => (await r.json()).token)))
      .size,
  ).toBe(40);
  const left =
    120 -
    (await count(
      "app_users where kind='eval' and created_at>now()-interval '1 minute'",
    ));
  await db.query(
    "insert into app_users(kind) select 'eval' from generate_series(1,$1::int)",
    [left],
  );
  const tables = ["app_users", "profiles", "eval_identities", "eval_tokens"];
  const before = await Promise.all(tables.map(count));
  const res = await send();
  expect(res.status).toBe(429);
  expect(await res.json()).toEqual({ error: { code: "rate_limit" } });
  expect(await Promise.all(tables.map(count))).toEqual(before);
  // Age the entire burst beyond the minute and reach only the rolling daily cap.
  await db.exec(
    "reset role;alter table app_users disable trigger stamp_twiggy_row;update app_users set created_at=now()-interval '2 hours' where kind='eval';insert into app_users(kind,created_at) select 'eval',now()-interval '2 hours' from generate_series(1,1000-(select count(*)::int from app_users where kind='eval'));alter table app_users enable trigger stamp_twiggy_row;set role service_role",
  );
  expect((await send()).status).toBe(429);
  expect(await count("app_users where kind='eval'")).toBe(1000);
});
