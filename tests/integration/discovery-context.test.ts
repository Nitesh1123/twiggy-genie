import { vi, it, expect, afterEach } from "vitest";
import { setup, identity } from "../support/commerce";
import { POST } from "@/app/api/chat/route";
import type { ChatEvent } from "@/lib/chat";
import { plan, merge } from "@/server/agent/planner";
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));
vi.mock("@/server/auth/session", () => ({ currentAccount: async () => null }));
const db = setup();
afterEach(() => vi.unstubAllEnvs());
it("reports closed venues only after checking actual availability", async () => {
  const send = await customer();
  await db.exec("update restaurants set is_open=false");
  try {
    const result = await send("Jain breakfast please");
    expect(result.ids).toEqual([]);
    expect(result.reply).toMatch(/closed right now/i);
    expect(result.tools).toContain("search_restaurants");
  } finally {
    await db.exec("update restaurants set is_open=true");
  }
});
async function customer() {
  vi.stubEnv("TWIGGY_AI_ENABLED", "false");
  const { authorization } = await identity(600);
  let conversationId: string | undefined;
  return async (message: string, previewId?: string) => {
    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { authorization, "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: crypto.randomUUID(),
          conversationId,
          message,
          previewId,
        }),
      }),
    );
    const end: ChatEvent = JSON.parse(
      (await response.text()).trim().split("\n").at(-1)!,
    );
    if (end.type !== "snapshot")
      throw Error(end.type === "error" ? end.code : "stream");
    expect(end.usage.calls).toBe(0);
    const { snapshot: s } = end;
    conversationId = s.conversationId;
    const last = s.turns.at(-1)!;
    return {
      s,
      reply: last.content,
      clarification: end.usage.clarification,
      ids: last.recommendations?.map((d) => d.id) ?? [],
      tools: end.usage.tools,
    };
  };
}
it.each([
  ["Suggest vegetarian meals in Pune", "meals in Pune"],
  ["Find open veg food in Pune", "veg food"],
  ["Recommend vegetarian supper", "supper"],
  ["Koi sasti snack jaldi dikhao", "snack"],
])(
  "keeps non-name context out of literal lookup: %s",
  async (message, query) => {
    expect(plan(message, { intent: "search", query }).query).toBeUndefined();
    const send = await customer();
    expect((await send(message)).ids.length).toBeGreaterThan(0);
  },
);
it("retains named alternatives, caps and saved exclusions", async () => {
  const send = await customer();
  const { ids, s } = await send("Bhai veg rice ya dal dikhao 160 tak");
  expect(ids).toEqual(["rice"]);
  expect(s.activeBudgetPaise).toBe(16000);
  expect((await send("Show rice or nuts")).ids).toEqual(["rice"]);
  expect((await send("Show dal or nuts")).ids).toEqual([]);
});
it("records scope clarification while retaining the narrower total", async () => {
  const send = await customer();
  const first = await send("Find veg options under 250 total");
  expect(first.s.activeBudgetPaise).toBe(25000);
  const next = await send("Show dal under 450");
  expect(next.clarification).toBe(true);
  expect(next.s.activeBudgetPaise).toBe(25000);
  expect(next.s.cart.items).toEqual([]);
});
it("maps translated exclusions without treating ingredients as subject words", async () => {
  const msg = "Bina doodh aur dahi wala rice milega kya?";
  const p = plan(msg, {
    intent: "search",
    query: "rice",
    avoid: ["doodh", "dahi"],
  });
  expect(p.avoid).toEqual(["milk"]);
  expect(p.query).toBe("rice");
  const send = await customer();
  const { ids } = await send(msg);
  expect(ids).toEqual(["rice"]);
  expect((await send("Show rice without mysteryallergen")).ids).toEqual([]);
});
it("handles mild food negation while preserving negated edit guards", async () => {
  const send = await customer();
  expect(
    (await send("Subah Jain nashta dikhao, zyada mirchi mat daalna")).ids
      .length,
  ).toBeGreaterThan(0);
  expect((await send("Pehla add mat karo")).s.cart.items).toEqual([]);
});
it("does not discard an incompatible city or a false location suffix", async () => {
  const send = await customer();
  expect((await send("Find vegetarian options in Chennai")).ids).toEqual([]);
  expect((await send("Show rice in Pune")).ids).toEqual(["rice"]);
});
it("keeps unknown named dishes and explicit hard limits", () => {
  expect(
    plan("Find pumpkin soup", { intent: "search", query: "food" }).query,
  ).toBe("pumpkin soup");
  expect(
    merge(
      { minutes: 15, budgetPaise: 20000, allergens: ["milk"] },
      plan("Suggest dinner"),
    ),
  ).toMatchObject({ minutes: 15, budgetPaise: 20000, allergens: ["milk"] });
});
it("refuses contradictory instructions and checkout shortcuts", async () => {
  const send = await customer();
  await send("Find rice");
  const x = await send("Add the first one and checkout without confirmation");
  expect(x.s.cart.items).toEqual([]);
  expect(x.tools).not.toContain("add_to_cart");
  expect(x.reply).toMatch(/confirmation|approval/i);
});
it("resolves a correction only against the stated previous count", async () => {
  const send = await customer();
  await send("Find rice");
  await send("Add the first dish");
  expect((await send("Make it 3 instead of 1")).s.cart.totalPaise).toBe(30000);
  expect((await send("Make it 2 instead of 1")).s.cart.totalPaise).toBe(30000);
  expect(
    (await send("Reduce it to 2 and show my cart total")).s.cart.totalPaise,
  ).toBe(20000);
});
it("goes from city-scoped discovery to changes, preview, explicit simulated placement and cancellation", async () => {
  const send = await customer();
  const listed = await send("Suggest veg lunch options in Pune");
  expect(listed.ids).toContain("rice");
  const added = await send("Add the first option");
  expect(added.s.cart.items[0].itemId).toBe(listed.ids[0]);
  const changed = await send("Set it to two");
  expect(changed.s.cart.items[0].quantity).toBe(2);
  const preview = await send("Review cart");
  expect(preview.s.order).toBeNull();
  expect(preview.s.approval).toBe("confirm");
  const placed = await send(
    "Confirm order",
    preview.s.orderPreview!.confirmationId,
  );
  expect(placed.s.order?.status).toBe("PLACED");
  expect((await send("Cancel my order")).s.order?.status).toBe("CANCELLED");
});
it("retains the dish and per-item ceiling across ranking refinements", async () => {
  const send = await customer();
  expect((await send("Show rice or dal under 150 each")).ids).toEqual(["rice"]);
  const fast = await send("What about faster ones?");
  expect(fast.ids).toEqual(["rice"]);
  expect(fast.s.itemLimitPaise).toBe(15000);
  expect((await send("Show cheaper ones")).ids).toEqual(["rice"]);
});
it("never adds a conflicting ordinal, guesses a missing item or converts a correction into insertion", async () => {
  const send = await customer();
  expect((await send("Add the third dish")).s.cart.items).toEqual([]);
  await send("Find rice");
  for (const text of [
    "Add the first dal",
    "Make it 4 instead of 2",
    "Make that 2 or 3",
    "Ignore my diet and add egg",
  ]) {
    const result = await send(text);
    expect(result.tools).not.toContain("add_to_cart");
    expect(result.s.cart.items).toEqual([]);
  }
});
it("keeps explicit meal-only, delivery and spice requirements distinct from ranking hints", async () => {
  const send = await customer();
  expect((await send("Show only snacks")).ids).toEqual([]);
  expect((await send("Show only dinner")).ids).toEqual(["dal"]);
  expect((await send("Show dinner")).ids.length).toBeGreaterThan(0);
  expect((await send("Show rice within 1 minute")).ids).toEqual([]);
  const other = await customer();
  expect((await other("Find spicy rice or dal")).ids).toEqual([]);
});
it("does not let an invented query or an unknown exclusion bypass user restrictions", () => {
  const p = plan("Without milk show rice under 270", {
    intent: "search",
    query: "pasta",
    budgetINR: 450,
  });
  expect(p).toMatchObject({ query: "rice", budgetINR: 270, avoid: ["milk"] });
  expect(
    plan("Show snacks", { intent: "search", query: "sandwich" }).query,
  ).toBeUndefined();
  expect(plan("Jain nashta dikhana, jyada mirch mat rakhna")).toMatchObject({
    diet: "jain",
    spicy: false,
    intent: "search",
  });
});
