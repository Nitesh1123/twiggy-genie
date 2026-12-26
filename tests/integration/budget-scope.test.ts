import { it, vi, expect, beforeAll, afterAll } from "vitest";
import { identity, setup } from "../support/commerce";
import { GET, POST } from "@/app/api/chat/route";
import type { Action, Snapshot } from "@/lib/chat";
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));
vi.mock("@/server/auth/session", () => ({ currentAccount: async () => null }));
const db = setup();
beforeAll(() => {
  vi.stubEnv("TWIGGY_AI_ENABLED", "false");
});
afterAll(() => {
  vi.unstubAllEnvs();
});
async function fixture() {
  const { authorization } = await identity(600);
  const req = (body?: object) =>
    new Request("http://localhost/api/chat", {
      method: body ? "POST" : "GET",
      headers: { authorization, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  return {
    read: async () => await (await GET(req())).json(),
    send: async (message: string, action?: Action) => {
      const r = await POST(
        req({ requestId: crypto.randomUUID(), message, action }),
      );
      const event = JSON.parse((await r.text()).trim().split("\n").at(-1)!);
      expect(event.type, event.code).toBe("snapshot");
      return event.snapshot as Snapshot;
    },
  };
}
it("treats each as an item filter, preserves total, and resets the temporary filter on new discovery", async () => {
  const { send, read } = await fixture();
  const start = await send("Show dishes under ₹150 each");
  expect(start.turns.at(-1)?.recommendations?.map((d) => d.id)).toEqual([
    "rice",
  ]);
  expect(start).toMatchObject({ activeBudgetPaise: 60000 });
  await send("Add this dish", { type: "add", itemId: "rice" });
  expect((await send("Make it two")).cart.totalPaise).toBe(20000);
  const more = await send("Show more dishes");
  expect(more.turns.at(-1)?.recommendations?.some((d) => d.id === "dal")).toBe(
    true,
  );
  expect(await read()).toMatchObject({ activeBudgetPaise: 60000 });
});
it("keeps an order ceiling, remaining amount and saved maximum distinct", async () => {
  const { send, read } = await fixture();
  await send("My total budget is ₹500");
  expect(await send("Show dishes under ₹300 each")).toMatchObject({
    activeBudgetPaise: 50000,
  });
  await send("Add this dish", { type: "add", itemId: "dal" });
  const next = await send("Make it three");
  expect(next.cart.totalPaise).toBe(20000);
  expect(next.cart.remainingBudgetPaise).toBe(30000);
  expect(await read()).toMatchObject({ activeBudgetPaise: 50000 });
  expect(await send("Show dishes under ₹900 each")).toMatchObject({
    activeBudgetPaise: 50000,
  });
});
it("asks for scope on ambiguous plural discovery and defaults to a conservative total", async () => {
  const { send } = await fixture();
  const s = await send("Show dishes under ₹150");
  expect(s).toMatchObject({ activeBudgetPaise: 15000 });
  const choice = s.turns
    .at(-1)
    ?.clarificationChoices?.find((c) => /each|per dish/i.test(c.label));
  expect(choice).toBeDefined();
  const changed = await send(choice!.label, { type: "choice", id: choice!.id });
  expect(changed).toMatchObject({ activeBudgetPaise: 60000 });
  expect(changed.cart.items).toHaveLength(0);
});
it("never relaxes a total through a later larger search", async () => {
  const { send } = await fixture();
  await send("Order something under ₹150");
  const s = await send("Show food under ₹450");
  expect(s).toMatchObject({ activeBudgetPaise: 15000 });
  expect(s.turns.at(-1)?.content).toContain("?");
});
it("requires explicit acceptance of a larger total and respects the saved and committed caps", async () => {
  const { send } = await fixture();
  await send("My total budget is ₹150");
  const ask = await send("My total budget is ₹500");
  expect(ask.activeBudgetPaise).toBe(15000);
  const raise = ask.turns
    .at(-1)
    ?.clarificationChoices?.find((c) => /Raise/.test(c.label));
  expect(raise).toBeDefined();
  expect(
    (await send(raise!.label, { type: "choice", id: raise!.id }))
      .activeBudgetPaise,
  ).toBe(50000);
  expect((await send("My total budget is ₹850")).activeBudgetPaise).toBe(50000);
  await send("Show dishes");
  await send("Add this dish", { type: "add", itemId: "dal" });
  const locked = await send("My total budget is ₹550");
  expect(locked.activeBudgetPaise).toBe(50000);
  expect(locked.turns.at(-1)?.clarificationChoices).toBeUndefined();
});
it("keeps new safety restrictions even if a larger price needs clarification", async () => {
  const { send } = await fixture();
  await send("Order something under ₹150");
  await send("Show dishes under ₹450 without unknowningredient");
  const next = await send("Show dishes");
  expect(next.activeBudgetPaise).toBe(15000);
  expect(next.turns.at(-1)?.recommendations ?? []).toEqual([]);
});
it("orders confirmed allergen and diet failures before price, without changing the basket", async () => {
  await db.exec(
    "update menu_items set price_paise=80000,allergens='{peanut}' where id='egg'",
  );
  const { send } = await fixture();
  const s = await send("Add sample egg");
  expect(s.cart.items).toEqual([]);
  expect(s.turns.at(-1)?.content).toMatch(/allerg/i);
  expect(s.turns.at(-1)?.content).toMatch(/diet/i);
});
it("clears stale conversational budgets after profile budget edits, preserves narrower limits on other edits, and never exceeds saved budget", async () => {
  const { authorization, uid } = await identity(600);
  const req = (body?: object) =>
    new Request("http://localhost/api/chat", {
      method: body ? "POST" : "GET",
      headers: { authorization, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  const read = async () => (await (await GET(req())).json()) as Snapshot;
  const send = async (message: string, action?: Action) => {
    const r = await POST(
      req({ requestId: crypto.randomUUID(), message, action }),
    );
    const event = JSON.parse((await r.text()).trim().split("\n").at(-1)!);
    expect(event.type, event.code).toBe("snapshot");
    return event.snapshot as Snapshot;
  };

  // Intentional narrower conversational limit (₹300 < ₹600 saved)
  await send("My total budget is ₹300");
  expect(await read()).toMatchObject({
    activeBudgetPaise: 30000,
    remainingAllowancePaise: 30000,
  });

  // Non-budget profile edit (e.g. address) keeps the intentional narrower limit
  await db.query("update profiles set address=$2 where user_id=$1", [
    uid,
    "15 Residency Road",
  ]);
  expect(await read()).toMatchObject({ activeBudgetPaise: 30000 });

  // Editing saved profile budget to ₹900 clears stale pre-edit chat budget
  await db.query("update profiles set budget_paise=90000 where user_id=$1", [
    uid,
  ]);
  expect(await read()).toMatchObject({
    activeBudgetPaise: 90000,
    remainingAllowancePaise: 90000,
  });

  // Add ₹200 dish, then lower saved profile budget to ₹150: saved budget is never exceeded and remaining is signed negative
  await send("Show dishes");
  await send("Add this dish", { type: "add", itemId: "dal" });
  await db.query("update profiles set budget_paise=15000 where user_id=$1", [
    uid,
  ]);
  const lowered = await read();
  expect(lowered.activeBudgetPaise).toBe(15000);
  expect(lowered.remainingAllowancePaise).toBe(-5000);
  expect(lowered.cart.remainingBudgetPaise).toBe(0);
  const balance = await send("What is my balance?");
  expect(balance.turns.at(-1)?.content).toMatch(/₹50 over your ₹150/i);
});
