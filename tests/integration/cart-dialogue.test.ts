import { beforeAll, afterAll, it, expect, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { setup, identity } from "../support/commerce";
import { GET, POST } from "@/app/api/chat/route";
import type { Message, ChatEvent, Snapshot } from "@/lib/chat";
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));
vi.mock("@/server/auth/session", () => ({ currentAccount: async () => null }));
const db = setup(true, true);
// Synthetic equivalents of the Mumbai cart and an independently open alternative.
const clock = (closed = false) =>
  db.exec(
    closed
      ? "set test.venue_instant='2026-12-22 06:30:00+00'"
      : "set test.venue_instant='2026-12-21 18:55:00+00'",
  );
beforeAll(async () => {
  vi.stubEnv("TWIGGY_AI_ENABLED", "false");
  await db.exec(`update restaurants set city='Mumbai',opens='18:00',closes='02:00' where id='r';
 update restaurants set city='Mumbai',name='Day Kitchen',opens='10:00',closes='17:00' where id='s';
 update menu_items set name='Pani Puri',price_paise=13600,spice_level=4 where id='rice';
 update menu_items set name='Spicy Chaat',price_paise=14500,spice_level=5 where id='cold';`);
});
afterAll(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
it("keeps the old cart until explicit scoped approval and requires a fresh selection", async () => {
  const c = await two(true);
  await c.send("Find similar food elsewhere");
  const start = await c.send("Add that one");
  const choice = start.reply.clarificationChoices!.find((x) =>
    /clear cart/i.test(x.label),
  )!;
  const approved = await c.send("Start fresh", {
    type: "choice",
    id: choice.id,
  });
  expect(approved.cart.items.length).toBe(0);
  expect(approved.calls).toContain("add_to_cart.remove");
  expect(approved.reply.recommendations?.[0]?.id).toBe("cold");
  expect((await c.send("Add that one")).cart.items[0].itemId).toBe("cold");
  expect(await c.state()).toMatchObject({ qty: 1, rev: 4, tickets: 0 });
});
it("prevents a stale clarification from deleting portions after intent switching", async () => {
  const c = await two();
  const q = await c.send("Remove it");
  const id = q.reply.clarificationChoices![1].id;
  await c.send("What is the balance?");
  const old = await c.send("Remove both", { type: "choice", id });
  expect(old.code).toBe("stale_choice");
  expect(await c.state()).toMatchObject({ rev: 2, qty: 2 });
});
it("rechecks changed allergies and cart scope before comparing or adding", async () => {
  const c = await customer(800);
  await c.send("Show vegetarian options");
  await db.query("update profiles set allergens=$2 where user_id=$1", [
    c.uid,
    ["peanuts"],
  ]);
  const r = await c.send("Which of these will be fastest?");
  expect(r.reply.content).toMatch(/no .*compare/i);
  expect((await c.send("Add it")).cart.items).toHaveLength(0);
});
it("blocks partial updates when closed and never turns one portion into all", async () => {
  const c = await two(true);
  const fewer = await c.send("Reduce it by one");
  expect(fewer.code).toBe("closed");
  expect(fewer.reply.content).toMatch(/closed.*remove/i);
  expect(await c.state()).toMatchObject({ rev: 2, qty: 2 });
  expect((await c.send("Remove everything")).cart.items).toHaveLength(0);
});
it("does not treat a cost question about an ordinal as a choice or confirmation", async () => {
  const c = await two();
  await c.send("Actually remove it");
  const r = await c.send("How much would the second option cost?");
  expect(r.calls).not.toContain("add_to_cart.remove");
  expect(await c.state()).toMatchObject({ rev: 2, qty: 2, tickets: 0 });
});
it("avoids committing a stale choice when a dish changes price", async () => {
  const c = await customer();
  await c.send("Find Pani Puri");
  await db.query("update menu_items set price_paise=15100 where id='rice'");
  try {
    const result = await c.send("Add that one");
    expect(result.code).toBe("constraints_changed");
    expect(await c.state()).toMatchObject({ qty: 0, rev: 0 });
  } finally {
    await db.query("update menu_items set price_paise=13600 where id='rice'");
  }
});
it("keeps ambiguous multi-line removals scoped and quotes only the selected line", async () => {
  const c = await customer(1000);
  await c.send("Show veg options");
  await c.send("Add the first item");
  await c.send("Add the second item");
  await c.send("Make it two");
  const r = await c.send("Remove it please");
  expect(r.reply.clarificationChoices).toHaveLength(2);
  expect(await c.state()).toMatchObject({ qty: 3, rev: 3 });
  const quote = await c.send("How much would three cost?");
  const line = r.cart.items.find((l) => l.quantity === 2)!;
  expect(quote.reply.content).toContain(line.name);
  expect(quote.reply.content).toContain(
    "₹" + (r.cart.totalPaise + line.unitPaise) / 100,
  );
  expect(await c.state()).toMatchObject({ qty: 3, rev: 3, tickets: 0 });
});
const sdk = vi.spyOn(Client.prototype, "callTool");
async function customer(budget = 300) {
  await clock();
  const { uid, authorization } = await identity(budget);
  await db.query(
    "update profiles set city='Mumbai',allergens='{}' where user_id=$1",
    [uid],
  );
  const request = (body?: unknown) =>
    new Request("http://localhost/api/chat", {
      method: body ? "POST" : "GET",
      headers: { authorization, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const read = async () => (await (await GET(request())).json()) as Snapshot;
  const state = async () =>
    (
      await db.query<{
        rev: number;
        qty: number;
        orders: number;
        tickets: number;
        options: number;
        hot: boolean;
        choice: string | null;
        preview: boolean;
      }>(
        `select coalesce((select revision from carts where user_id=$1),0)::int rev,
 coalesce((select sum(quantity) from cart_items l join carts c on c.id=l.cart_id where c.user_id=$1),0)::int qty,
 (select count(*)::int from orders where user_id=$1) orders,
 (select count(*)::int from order_confirmations where user_id=$1) tickets,
 jsonb_array_length(state->'options') options, state->'criteria'->'spicy' hot, state->'clarification'->'plan'->>'intent' choice, state ? 'pending' preview
 from twiggy_private.threads where owner_id=$1`,
        [uid],
      )
    ).rows[0];
  let last = await read();
  async function send(message: string, action?: Message["action"]) {
    sdk.mockClear();
    const response = await POST(
      request({
        message,
        action,
        requestId: crypto.randomUUID(),
        conversationId: last.conversationId,
        revision: last.cart.revision,
      }),
    );
    const events: ChatEvent[] = (await response.text())
      .trim()
      .split("\n")
      .map((s) => JSON.parse(s));
    const end = events.at(-1)!;
    if (end.type !== "snapshot")
      throw Error(end.type === "error" ? end.code : "no snapshot");
    const calls = sdk.mock.calls.map(
      ([v]) =>
        v.name + (v.arguments?.operation ? "." + v.arguments.operation : ""),
    );
    expect(end.usage.calls).toBe(0);
    expect(end.usage.tools).toEqual(calls.map((x) => x.split(".")[0]));
    last = end.snapshot;
    const reply = last.turns.at(-1)!;
    expect(
      events.map((e) => (e.type === "text_delta" ? e.text : "")).join(""),
    ).toBe(reply.content);
    return {
      reply,
      calls,
      cart: last.cart,
      snap: last,
      code: end.rejection?.code,
      intent: end.usage.resolvedIntent,
    };
  }
  return { uid, read, state, send };
}
async function two(closed = false, budget = 300) {
  const c = await customer(budget);
  await c.send("Find Pani Puri");
  await c.send("Add it");
  const r = await c.send("Make it two");
  expect(r.cart.totalPaise).toBe(27200);
  if (closed) await clock(true);
  return c;
}
it("replays the closed Mumbai conversation and records the actual SDK sequence", async () => {
  const c = await two(true);
  const trace = [];
  let choice = "";
  for (const message of [
    "Mujhe kuch teekha khana hai under 300",
    "Browse spicy additions",
    "Which one will arrive the quickest?",
    "Add that one",
    "What's left in my budget?",
    "Can I afford another one?",
    "Actually remove it",
    "Did you place my order?",
  ]) {
    const r = await c.send(
      message,
      choice ? { type: "choice", id: choice } : undefined,
    );
    choice = trace.length === 0 ? r.reply.clarificationChoices![0].id : "";
    trace.push({
      message,
      answer: r.reply.content,
      intent: r.intent,
      calls: r.calls,
      total: r.cart.totalPaise,
      ...(await c.state()),
    });
  }
  if (process.env.TWIGGY_DIALOGUE_TRACE === "1")
    console.log("DIALOGUE " + JSON.stringify(trace));
  expect(trace[1].answer).toMatch(/closed/i);
  expect(trace[2].answer).toMatch(/no .*compare/i);
  expect(trace[3].answer).toMatch(/choose|identify|which/i);
  expect(trace[4].answer).toContain("₹28");
  expect(trace[5].answer).toMatch(/₹28.*₹136.*₹408.*₹108.*closed/i);
  expect(trace[6].answer).toMatch(/one.*both|one.*all/i);
  expect(trace[7].answer).toMatch(/no .*order|haven.t placed/i);
  for (const row of trace)
    expect(row).toMatchObject({
      rev: 2,
      qty: 2,
      total: 27200,
      tickets: 0,
      orders: 0,
    });
  expect((await c.read()).turns.at(-1)?.content).toBe(trace[7].answer);
});
it("keeps cost, order and payment questions read only even when phrased as edits", async () => {
  const c = await two(true);
  for (const [question, expected] of [
    ["How much have I spent?", /₹272/],
    ["What's my total?", /₹272/],
    ["How much more can I add?", /₹28/],
    ["Kitne paise bache hain?", /₹28/],
    ["Ek aur afford kar sakta hu?", /₹408/],
    ["How much would three cost?", /₹408/],
    ["If I add one more, will I exceed my budget?", /₹108/],
    ["Have I ordered anything?", /no .*order/i],
    ["Order hua kya?", /no .*order/i],
    ["Is my order confirmed?", /no .*order/i],
    ["Did I already pay?", /can.t verify.*pay/i],
    ["Can I add another portion within my limit?", /₹408/],
  ] as const) {
    const r = await c.send(question);
    expect.soft(r.reply.content, question).toMatch(expected);
    expect
      .soft(
        r.calls.every((x) => ["view_cart", "get_menu"].includes(x)),
        question,
      )
      .toBe(true);
  }
  expect(await c.state()).toMatchObject({
    rev: 2,
    qty: 2,
    orders: 0,
    tickets: 0,
  });
});
it("does not let a failed search or an empty reference initiate an edit", async () => {
  const c = await customer();
  await c.send("Find unicorn");
  expect((await c.send("Which is fastest?")).reply.content).toMatch(
    /no .*compare/i,
  );
  expect((await c.send("Add that one")).cart.items).toHaveLength(0);
  expect(
    (await c.send("What is my remaining balance?")).reply.content,
  ).toContain("₹300");
  expect((await c.send("Another one within budget?")).reply.content).toMatch(
    /which|choose/i,
  );
  expect(await c.state()).toMatchObject({
    rev: 0,
    qty: 0,
    tickets: 0,
    orders: 0,
  });
});
it("compares only displayed options, rechecks live menus, and preserves the fastest reference", async () => {
  const c = await customer(1000);
  const r = await c.send("show veg options");
  const options = r.reply.recommendations!;
  expect(options.length).toBeGreaterThan(1);
  const quick = options.toSorted((a, b) => a.etaMinutes! - b.etaMinutes!)[0];
  const fast = await c.send("Which of those arrives soonest?");
  expect(fast.reply.content).toContain(quick.etaMinutes + " min");
  expect(fast.reply.content).toContain(quick.name);
  expect((await c.send("Add that one")).cart.items[0].itemId).toBe(quick.id);
});
it("asks about removal scope and honors one, a line, and explicit clearing", async () => {
  const c = await two(false, 1500);
  const q = await c.send("Actually remove it");
  expect(q.cart.items[0].quantity).toBe(2);
  const choice = q.reply.clarificationChoices![0];
  expect(
    (await c.send("One", { type: "choice", id: choice.id })).cart.items[0]
      .quantity,
  ).toBe(1);
  await c.send("make it three");
  expect((await c.send("reduce it by one")).cart.items[0].quantity).toBe(2);
  expect((await c.send("remove one")).cart.items[0].quantity).toBe(1);
  await c.send("make it two");
  expect((await c.send("remove this item")).cart.items.length).toBe(0);
  await c.send("show veg options");
  await c.send("add the first item");
  await c.send("add the second item");
  const all = await c.send("clear my cart");
  expect(all.cart.items.length).toBe(0);
  expect(await c.state()).toMatchObject({ qty: 0, orders: 0, tickets: 0 });
});
it("offers a different restaurant without silently replacing a closed cart", async () => {
  const c = await two(true);
  expect((await c.send("checkout")).code).toBe("closed");
  expect((await c.send("Make it three")).cart.totalPaise).toBe(27200);
  const alt = await c.send("Find similar food from other open restaurants");
  expect(alt.reply.recommendations?.[0].id).toBe("cold");
  const pending = await c.send("Add that one");
  expect(pending.cart.totalPaise).toBe(27200);
  const keep = pending.reply.clarificationChoices!.find((x) =>
    /keep/i.test(x.label),
  )!;
  expect(
    (await c.send("Keep", { type: "choice", id: keep.id })).cart.totalPaise,
  ).toBe(27200);
  expect((await c.send("remove this item")).cart.items.length).toBe(0);
  expect(await c.state()).toMatchObject({ qty: 0, tickets: 0 });
});
it("keeps a preview distinct from actual order and payment evidence", async () => {
  const c = await two();
  const p = await c.send("checkout");
  const r = await c.send("Did you place my order?");
  expect(r.reply.content).toMatch(/no .*order/i);
  expect(r.snap.approval).toBe("confirm");
  const order = await c.send("Confirm", {
    type: "approve",
    nonce: p.snap.orderPreview!.confirmationId,
  });
  expect(order.snap.order).toBeTruthy();
  const status = await c.send("Order hua kya?");
  expect(status.calls).toContain("track_order");
  expect(status.reply.content).toMatch(/placed|accepted/i);
  expect((await c.send("Did I already pay?")).reply.content).toMatch(
    /can.t verify.*pay/i,
  );
  expect(await c.state()).toMatchObject({ orders: 1, qty: 0, tickets: 1 });
});
it("retains profile limits after they change and never restores expired previews or references", async () => {
  const c = await two();
  await c.send("checkout");
  await db.query(
    "update twiggy_private.threads set state=jsonb_set(state,'{pending,ticket,expiresAt}',to_jsonb('2000-01-01T00:00:00Z'::text)) where owner_id=$1",
    [c.uid],
  );
  expect((await c.send("How much is left?")).snap.approval).toBe("none");
  await db.query("update profiles set budget_paise=28000 where user_id=$1", [
    c.uid,
  ]);
  expect((await c.send("How much budget remains?")).reply.content).toContain(
    "₹8",
  );
  await db.query(
    "update twiggy_private.threads set state=state||'{\"optionsUntil\":1}'::jsonb where owner_id=$1",
    [c.uid],
  );
  const late = await c.send("Add that one");
  expect(late.calls).not.toContain("add_to_cart");
  expect(late.reply.content).toMatch(/fresh|which|choose/i);
  expect(await c.state()).toMatchObject({ rev: 2, qty: 2, tickets: 1 });
});
