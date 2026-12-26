import { afterAll, beforeAll, it, expect, vi } from "vitest";
import { localCustomers } from "../support/local-customer.mjs";
import { GET, POST } from "@/app/api/chat/history/route";
import { GET as latest, POST as chat } from "@/app/api/chat/route";
import { session } from "@/server/agent/session";
import type { Action, Snapshot, ChatSummary } from "@/lib/chat";

vi.mock("server-only", () => ({}));
let fixture: Awaited<ReturnType<typeof localCustomers>>;
let customer: { userId: string } | null;
vi.mock("@/server/config", () => ({
  get privileged() {
    return { url: fixture.url, key: "sb_secret_local_fixture_only" };
  },
}));
vi.mock("@/server/auth/session", () => ({
  currentAccount: async () => customer,
}));
beforeAll(async () => {
  vi.stubEnv("TWIGGY_AI_ENABLED", "false");
  fixture = await localCustomers();
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await fixture?.close();
});
const origin = "http://localhost";
function request(
  active: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  return new Request(origin + "/api/chat/history", {
    method: body ? "POST" : "GET",
    headers: {
      origin,
      "content-type": "application/json",
      "x-twiggy-thread": active,
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}
async function load() {
  const res = await latest(request(""));
  expect(res.status).toBe(200);
  return (await res.json()) as Snapshot;
}
async function login(i: number) {
  customer = { userId: fixture.users[i].id };
  return load();
}
async function send(v: Snapshot, message: string, action?: Action) {
  const r = await chat(
    request(v.conversationId, {
      conversationId: v.conversationId,
      requestId: crypto.randomUUID(),
      message,
      revision: v.cart.revision,
      action,
    }),
  );
  expect(r.status).toBe(200);
  const event = JSON.parse((await r.text()).trim().split("\n").at(-1)!);
  expect(event.usage.calls).toBe(0);
  expect(event.type, event.code).toBe("snapshot");
  return event.snapshot as Snapshot;
}
async function list(v: Snapshot): Promise<ChatSummary[]> {
  const r = await GET(request(v.conversationId));
  expect(r.status).toBe(200);
  expect(r.headers.get("cache-control")).toContain("no-store");
  return (await r.json()).chats;
}
async function change(v: Snapshot, body: unknown) {
  const r = await POST(request(v.conversationId, body));
  expect(r.status).toBe(200);
  const next = await load();
  expect(next.conversationId).toBe((await r.json()).id);
  return next;
}
const fresh = { action: "new" },
  clear = { action: "clear", confirmed: true };
it("starts empty, keeps the basket and account, restores a chat without reviving approval", async () => {
  let old = await login(0);
  const owner = fixture.users[0];
  const durable = async () =>
    (
      await fixture.db.query(
        "select p.*, (select count(*) from orders where user_id=p.user_id) orders from profiles p where user_id=$1",
        [owner.id],
      )
    ).rows;
  const before = await durable();
  old = await send(old, "Find jeera rice");
  old = await send(old, "Add this dish", { type: "add", itemId: "rice" });
  old = await send(old, "Review cart", { type: "preview" });
  expect(old.approval).toBe("confirm");
  const nonce = old.orderPreview!.confirmationId;
  const empty = await change(old, fresh);
  expect(empty.conversationId).not.toBe(old.conversationId);
  expect(empty.turns).toEqual([]);
  expect(empty.orderPreview).toBeNull();
  expect(empty.cart).toEqual(old.cart);
  expect((await list(empty)).map((x) => x.title)).toEqual(["Find jeera rice"]);
  expect(
    (
      await fixture.db.query(
        "select count(*)::int n from order_confirmations where user_id=$1 and consumed_at is null and checkout_state is not null",
        [owner.id],
      )
    ).rows,
  ).toEqual([{ n: 0 }]);
  const stale = await chat(
    request(old.conversationId, {
      message: "Approve",
      requestId: crypto.randomUUID(),
      conversationId: old.conversationId,
      action: { type: "approve", nonce },
    }),
  );
  expect(stale.status).toBe(404);
  const restored = await change(empty, {
    action: "open",
    id: old.conversationId,
  });
  expect(restored.turns[0].content).toBe("Find jeera rice");
  expect(restored.orderPreview).toBeNull();
  const replay = await chat(
    request(restored.conversationId, {
      message: "Confirm",
      requestId: crypto.randomUUID(),
      conversationId: restored.conversationId,
      action: { type: "approve", nonce },
    }),
  );
  expect(
    JSON.parse((await replay.text()).trim().split("\n").at(-1)!),
  ).toMatchObject({ type: "error", code: "confirmation_invalid" });
  const denied = await load();
  expect(denied.order).toBeNull();
  expect(denied.cart.items).toEqual(old.cart.items);
  const cleared = await change(denied, clear);
  expect(await list(cleared)).toEqual([]);
  expect(cleared.cart.items).toEqual(old.cart.items);
  expect(await durable()).toEqual(before);
  expect(
    (
      await fixture.db.query(
        "select count(*)::int n from twiggy_private.requests where owner_id=$1",
        [owner.id],
      )
    ).rows,
  ).toEqual([{ n: 4 }]);
});
it("resets filters and references, persists titles, and rechecks historical cards", async () => {
  let original = await login(1);
  original = await send(original, "Find rice under 300");
  expect(original.activeBudgetPaise).toBe(30000);
  const empty = await change(original, fresh);
  expect(empty.activeBudgetPaise).toBe(400000);
  const other = await send(empty, "Add the first option");
  expect(other.cart.items).toEqual([]);
  expect(other.turns).toHaveLength(2);
  await fixture.db.exec(
    "update menu_items set price_paise=12500 where id='rice'",
  );
  try {
    const reopened = await change(other, {
      action: "open",
      id: original.conversationId,
    });
    const card = reopened.turns
      .at(-1)
      ?.recommendations?.find((d) => d.id === "rice");
    expect(card).toMatchObject({ eligible: false, pricePaise: 12500 });
    expect(
      (await send(reopened, "Add", { type: "add", itemId: "rice" })).cart.items,
    ).toEqual([]);
    await fixture.db.exec(
      "update menu_items set allergens='{peanuts}',price_paise=11000 where id='rice'",
    );
    expect(
      (await load()).turns[1].recommendations?.find((d) => d.id === "rice")
        ?.eligible,
    ).toBe(false);
    const history = await list(reopened);
    expect(history.map((x) => x.title)).toEqual([
      "Find rice under 300",
      "Add the first option",
    ]);
    expect(history.every((x) => Number.isFinite(Date.parse(x.updatedAt)))).toBe(
      true,
    );
    const remaining = await change(reopened, {
      action: "delete",
      id: other.conversationId,
      confirmed: true,
    });
    expect(remaining.conversationId).toBe(original.conversationId);
    expect(await list(remaining)).toHaveLength(1);
    const deleted = await change(remaining, {
      action: "delete",
      id: remaining.conversationId,
      confirmed: true,
    });
    expect(deleted.turns).toEqual([]);
    expect(await list(deleted)).toEqual([]);
  } finally {
    await fixture.db.exec(
      "update menu_items set price_paise=11000,allergens='{}' where id='rice'",
    );
  }
});
it("blocks stale tabs, unconfirmed deletions, foreign IDs and concurrent streaming writes", async () => {
  const a = await login(2);
  const v = await send(a, "Show dosa");
  const empty = await change(v, fresh);
  expect((await POST(request(v.conversationId, clear))).status).toBe(404);
  const b = await login(1);
  expect(await list(b)).toEqual([]);
  for (const body of [
    { action: "delete", id: v.conversationId, confirmed: true },
    { action: "open", id: v.conversationId },
  ]) {
    expect((await POST(request(b.conversationId, body))).status).toBe(404);
  }
  expect((await GET(request(empty.conversationId))).status).toBe(404);
  expect(
    (
      await POST(
        request(b.conversationId, { ...clear, uid: fixture.users[2].id }),
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await POST(
        request(b.conversationId, clear, { origin: "https://foreign.invalid" }),
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await GET(
        request(b.conversationId, undefined, { authorization: "Bearer x" }),
      )
    ).status,
  ).toBe(403);
  customer = null;
  expect((await GET(request(empty.conversationId))).status).toBe(401);
  expect((await POST(request(empty.conversationId, clear))).status).toBe(401);
  const restored = await login(2);
  expect(await list(restored)).toHaveLength(1);
  for (const body of [
    { action: "clear" },
    { action: "delete", id: v.conversationId, confirmed: false },
  ])
    expect((await POST(request(restored.conversationId, body))).status).toBe(
      400,
    );
  const turn = {
    message: "Test",
    requestId: crypto.randomUUID(),
    conversationId: restored.conversationId,
  };
  const uid = fixture.users[2].id;
  const { state } = await session(uid, "begin", turn);
  for (const body of [clear, fresh, { action: "open", id: v.conversationId }])
    expect((await POST(request(restored.conversationId, body))).status).toBe(
      409,
    );
  await session(uid, "finish", turn, state);
  const next = await change(restored, clear);
  expect(await list(next)).toEqual([]);
  expect(
    (
      await POST(
        request(next.conversationId, { action: "open", id: v.conversationId }),
      )
    ).status,
  ).toBe(404);
});
