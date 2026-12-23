import { describe, expect, it, vi, afterEach } from "vitest";
import { plan, explicit, merge, proposal } from "@/server/agent/planner";
import { propose, hints } from "@/server/agent/provider";
import type { Usage } from "@/lib/chat";
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({ privileged: null }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe("quantities in context", () => {
  for (const [count, english, hindi] of [
    [2, "two", "do"],
    [3, "three", "teen"],
    [4, "four", "chaar"],
  ] as const) {
    it("normalizes absolute and incremental expressions for " + count, () => {
      for (const msg of [
        "Make it " + english,
        "set the quantity to " + count,
        "Bas " + hindi + " hi chahiye",
        hindi + " kar do",
        "Actually, change that to " + english + " please",
      ]) {
        const p = plan(msg, { intent: "add", quantity: 92 });
        expect(p, msg).toMatchObject({ intent: "update", quantity: count });
        expect(p.delta).toBeUndefined();
      }
      for (const msg of [
        "Add " + english + " more",
        hindi + " aur daal do",
        "Increase it by " + count,
        "bump it up by " + english,
        "please " + hindi + " aur daalo",
      ]) {
        const p = plan(msg, { intent: "update", quantity: 97 });
        expect(p, msg).toMatchObject({ intent: "update", delta: count });
        expect(p.quantity).toBeUndefined();
      }
      for (const msg of [
        "Lower the quantity by " + count,
        "reduce it by " + english,
        hindi + " kam kr do",
      ]) {
        expect(plan(msg), msg).toMatchObject({
          intent: "update",
          delta: -count,
        });
      }
    });
  }
  it("separates a single portion, a line and the whole cart", () => {
    for (const text of [
      "Ek kam kar do",
      "Reduce it by one",
      "take off 1 serving",
      "one fewer",
    ])
      expect(plan(text), text).toMatchObject({
        intent: "remove",
        removal: "one",
      });
    expect(plan("delete the line")).toMatchObject({
      intent: "remove",
      removal: "line",
    });
    expect(plan("remove it")).toMatchObject({
      intent: "remove",
      removal: "ask",
    });
    expect(plan("empty my basket").intent).toBe("clear");
  });
  it("never edits a hypothetical, negation, ambiguous count or conflicting direction", () => {
    for (const text of [
      "What if I add two more?",
      "Can I afford another portion?",
      "do aur mat daal do",
      "do not add two more",
      "increase it by 0",
      "increase by -2",
      "reduce that by 1.5",
      "make it two or three",
      "add two more or three",
      "two more kam kar do",
      "set it to 102",
    ]) {
      expect(["add", "update", "remove", "clear"], text).not.toContain(
        plan(text, { intent: "update", delta: 1 }).intent,
      );
    }
  });
});
it("resolves ordinal variants and price selection only on an explicit command", () => {
  for (const [message, index] of [
    ["add the 2nd option", 2],
    ["pehla wala add kar do", 1],
    ["doosra add kro", 2],
    ["teesra daal do", 3],
  ] as const)
    expect(plan(message), message).toMatchObject({ intent: "add", index });
  expect(plan("add the least expensive dish").cheapestDisplayed).toBe(true);
  expect(plan("show me something cheap").intent).toBe("search");
  expect(plan("which one is fastest?").intent).toBe("fastest");
  expect(plan("swap it for something cheaper")).toMatchObject({
    intent: "substitute",
    sort: "cheap",
  });
});
it("keeps read and confirmation paths separate in both languages", () => {
  for (const [msg, intent] of [
    ["kitna budget baaki hai", "balance"],
    ["Can I afford two more?", "estimate"],
    ["How much for three more?", "estimate"],
    ["Kya do aur budget mein fit honge", "estimate"],
    ["mera order kahaan hai", "track"],
    ["is my order already placed?", "placed"],
    ["cancel my order", "cancel"],
    ["haan", "clarify"],
    ["I approve the extra charge", "clarify"],
  ] as const) {
    if (msg.includes("approve")) expect(explicit(msg)).toBe("extra");
    else expect(plan(msg).intent, msg).toBe(intent);
  }
  expect(explicit("maybe cancel my order")).toBeUndefined();
  expect(explicit("yes")).toBeUndefined();
  expect(plan("Kya do aur budget mein fit honge")).toMatchObject({
    intent: "estimate",
    quantity: 2,
    incremental: true,
  });
  expect(proposal.safeParse({ intent: "add", itemId: "made-up" }).success).toBe(
    false,
  );
});
it("prevents unrequested model filters from suppressing broad searches", () => {
  for (const message of [
    "I'm looking for vegetarian dinner options tonight",
    "Zara kuch teekhaa veg dikhaao, peanuts nahi",
    "Suggest spicy vegetarian food for dinner",
    "Recommend vegetarian dishes for dinner",
    "I'm looking for mild Jain food",
  ]) {
    expect(
      plan(message, { intent: "search", query: "generic filler" }).query,
      message,
    ).toBeUndefined();
  }
  expect(plan("Zara veg paneer dikhaao, peanuts nahi").query).toBe("paneer");
  expect(
    plan("Show veg under 300 with paneer", {
      intent: "search",
      query: "paneer",
    }).query,
  ).toBe("paneer");
  expect(plan("Zara kuch teekhaa veg dikhaao, peanuts nahi").avoid).toContain(
    "peanuts",
  );
});
it("retains safety constraints but clears a stale dish on fresh discovery", () => {
  const p = plan("zara kuch teekhaa veg dikhaao plz");
  expect(p).toMatchObject({ intent: "search", diet: "veg", spicy: true });
  expect(
    merge({ q: "old", allergens: ["peanuts"], budgetPaise: 35000 }, p),
  ).toMatchObject({ q: undefined, allergens: ["peanuts"], budgetPaise: 35000 });
});
it("exposes only categorical hints and expires stale context", () => {
  const input = hints(
    {
      criteria: { q: "private" },
      cartRestaurantId: "hidden",
      optionsUntil: 2,
      selected: "hidden",
      options: [],
      turns: [{ id: "x", role: "user", content: "private" }],
    },
    3,
  );
  expect(input).toEqual({
    options: 0,
    focus: false,
    cart: true,
    order: false,
    clarifying: false,
    pending: "none",
  });
});
it("surfaces provider problems without retry or provider body disclosure", async () => {
  vi.stubEnv("GEMINI_API_KEY", "x".repeat(35));
  const run = vi
    .fn()
    .mockResolvedValueOnce(new Response("private", { status: 503 }))
    .mockResolvedValueOnce(new Response("private", { status: 429 }))
    .mockResolvedValueOnce(
      Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [{ text: '{"intent":"update","quantity":3,"delta":2}' }],
            },
          },
        ],
      }),
    );
  vi.stubGlobal("fetch", run);
  for (const providerFailure of ["unavailable", "quota", "invalid_output"]) {
    const usage: Usage = {
      model: "rules",
      calls: 0,
      tools: [],
      latencyMs: 0,
      clarification: false,
    };
    await expect(
      propose("find dinner", {}, new AbortController().signal, usage),
    ).rejects.toThrow("ai_unavailable");
    expect(usage).toMatchObject({ providerFailure, calls: 1 });
  }
  await expect(
    propose("show dinner", {}, AbortSignal.abort(), {
      model: "rules",
      calls: 0,
      tools: [],
      latencyMs: 0,
      clarification: false,
    }),
  ).rejects.toThrow();
  expect(run).toHaveBeenCalledTimes(3);
});
