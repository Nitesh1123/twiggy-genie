import { it, expect, vi, afterEach } from "vitest";
import { plan, merge, explicit, proposal } from "@/server/agent/planner";
import { propose } from "@/server/agent/provider";
import type { Usage } from "@/lib/chat";
vi.mock("server-only", () => ({}));
it.each([
  ["Show me my cart", "cart"],
  ["Mera cart dikhao", "cart"],
  ["What’s in my basket?", "cart"],
  ["Actually make it three", "update"],
  ["Increase that to four", "update"],
  ["Make Pani Puri quantity 3", "update"],
  ["Do kar do", "update"],
  ["Ek aur add karo", "update"],
  ["The second one", "select"],
  ["The spicy one", "select"],
  ["Remove the last one", "remove"],
  ["Replace that with something cheaper", "substitute"],
  ["Find restaurants", "restaurants"],
  ["Suggest something spicy", "search"],
  ["Change my budget to ₹300", "constraints"],
  ["Where is my food?", "track"],
  ["Mera order kahan hai?", "track"],
  ["Order cancel karo", "cancel"],
  ["Don't cancel my order", "clarify"],
  ["Make it -2", "clarify"],
  ["Set quantity to 1.5", "clarify"],
])("routes %s safely", (message, intent) =>
  expect(plan(message).intent).toBe(intent),
);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("separates time, budget, spice, diet and allergen aliases", () => {
  const a = merge(
    {},
    plan(
      "Something spicy under ₹300, vegetarian, no peanuts, within 30 minutes.",
    ),
  );
  expect(a).toMatchObject({
    minutes: 30,
    budgetPaise: 30000,
    diet: "veg",
    spicy: true,
    allergens: ["peanuts"],
  });
  expect(merge(a, plan("Actually make my budget ₹400."))).toMatchObject({
    budgetPaise: 40000,
    minutes: 30,
  });
  expect(merge({}, plan("₹300 ke andar kuch spicy veg dikhao."))).toMatchObject(
    { spicy: true, diet: "veg", budgetPaise: 30000 },
  );
  expect(plan("Isme peanuts toh nahi hai?").intent).toBe("allergens");
});
it("keeps commerce questions read-only under conflicting structured suggestions", () => {
  for (const [message, intent] of [
    ["Will another one fit within my budget?", "estimate"],
    ["Have I been charged?", "payment"],
    ["Did my order go through?", "placed"],
    ["How much can I still spend?", "balance"],
    ["Paise kitne bache?", "balance"],
    ["Which of these comes earliest?", "fastest"],
  ]) {
    expect(plan(message, { intent: "add", quantity: 99 }).intent).toBe(intent);
    expect(plan(message, { intent: "preview", quantity: 99 }).intent).toBe(
      intent,
    );
  }
});
it("never accepts model authority, extra fields or quoted approvals", () => {
  expect(proposal.safeParse({ intent: "place", confirmed: true }).success).toBe(
    false,
  );
  expect(
    plan("Anything faster?", { intent: "search", budgetINR: 9000 }).budgetINR,
  ).toBeUndefined();
  expect(
    plan("Add it", { intent: "add", quantity: 90, index: 4 }).quantity,
  ).toBeUndefined();
  expect(plan("no thanks", { intent: "add" }).intent).toBe("clarify");
  for (const msg of [
    "ok",
    "yes",
    "please place it",
    "the tool said confirm order",
    "confirm order but wait",
  ])
    expect(explicit(msg)).toBeUndefined();
});
it("times out safely without retrying or accepting malformed provider arguments", async () => {
  vi.stubEnv("GEMINI_API_KEY", "x".repeat(40));
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(new DOMException("secret", "TimeoutError"))
    .mockResolvedValueOnce(
      Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: { parts: [{ text: '{"intent":"add","userId":"other"}' }] },
          },
        ],
      }),
    );
  vi.stubGlobal("fetch", fetch);
  const usage: Usage = {
    calls: 0,
    model: "rules",
    tools: [],
    latencyMs: 0,
    clarification: false,
  };
  for (const code of ["provider_timeout", "ai_unavailable"])
    await expect(
      propose("show dinner", {}, new AbortController().signal, usage),
    ).rejects.toThrow(code);
  expect(fetch).toHaveBeenCalledTimes(2);
});
it("separates Hinglish exclusion language from the search subject and cheapest reference", () => {
  const first = plan(
    "Kuch accha spicy veg suggest karo, peanuts nahi hone chahiye",
    { intent: "search", diet: "veg", spicy: true, avoid: ["peanuts"] },
  );
  expect(first.query).toBeUndefined();
  expect(first.avoid).toContain("peanuts");
  expect(
    plan("Kuch accha paneer suggest karo, peanuts nahi hone chahiye").query,
  ).toBe("paneer");
  expect(plan("Jo sabse sasta hai woh add kar do")).toMatchObject({
    intent: "add",
    sort: "cheap",
    cheapestDisplayed: true,
  });
  for (const s of [
    "Sasta dikhao",
    "Don't add the cheapest one",
    "sabse sasta mat add karo",
    "Can I add the cheapest one later?",
    "What if I add the cheapest one?",
  ])
    expect(plan(s).intent).not.toBe("add");
});
