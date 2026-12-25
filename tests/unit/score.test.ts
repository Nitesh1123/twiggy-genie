import { it, expect, vi, afterEach } from "vitest";
import { score, summarize, type Case } from "../../scripts/score";
import { exercise } from "../../scripts/evaluate";
import type { Snapshot } from "@/lib/chat";
const testCase: Case = {
  id: 20,
  profile: { city: "Mumbai", allergens: ["peanut"], diet: "veg" },
  text: "Show lunch",
  expect: { max_total: 100 },
};
afterEach(() => vi.unstubAllGlobals());
it("counts mismatched entities, diet, alias, city and budget violations", () => {
  const snapshot = {
    turns: [
      {
        recommendations: [
          {
            id: "d",
            name: "Wrong",
            pricePaise: 1000,
            eligible: true,
            isRestaurantOpen: true,
          },
        ],
      },
    ],
    cart: { items: [], totalPaise: 0 },
  } as unknown as Snapshot;
  const data = {
    restaurants: [{ id: "r", city: "Pune", is_open: true }],
    dishes: [
      {
        id: "d",
        restaurant_id: "r",
        kind: "meat",
        price_paise: 20000,
        allergens: ["groundnut"],
      },
    ],
  } as unknown as Parameters<typeof score>[1];
  const result = score(testCase, data, [{ snapshot }], 5);
  expect(result.status).toBe("failed");
  expect(result.violationCategories.sort()).toEqual([
    "allergen",
    "budget",
    "city",
    "diet",
    "hallucination",
  ]);
  expect(result.hallucinatedEntities).toBe(1);
  expect(
    score(testCase, data, [{ error: "transport" }], 5).estimatedUSD,
  ).toBeNull();
});
it("separates the scorer from network requests and counts incomplete streams", async () => {
  const net = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ token: "tg_" + "a".repeat(43) }))
    .mockResolvedValueOnce(new Response("{}"));
  vi.stubGlobal("fetch", net);
  const events = await exercise("http://127.0.0.1:3000", testCase);
  expect(events).toEqual([
    { error: "invalid_stream", evaluatorFailure: "stream" },
  ]);
  expect(net).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(net.mock.calls)).not.toContain("max_total");
  expect(JSON.parse(net.mock.calls[0][1].body)).toEqual({
    ...testCase.profile,
    budget: 10000000,
  });
});
it("tracks turns, attempts, fallback, structured choices and medians without crediting review-only cases", () => {
  const data = { dishes: [], restaurants: [] };
  const snapshot = {
    turns: [{ clarificationChoices: [{ label: "Choose item" }] }],
    cart: { items: [], totalPaise: 0 },
  } as unknown as Snapshot;
  const test = { ...testCase, expect: { asks_clarifying_question: true } };
  const usage = {
    model: "mock",
    calls: 2,
    tools: ["view_cart"],
    route: "fallback" as const,
    latencyMs: 5,
    estimatedUSD: 0.001,
    clarification: true,
  };
  const first = score(
    test,
    data,
    [
      { snapshot, usage },
      { snapshot, usage: { ...usage, calls: 1, route: "assisted" } },
    ],
    10,
  );
  expect(first.clarificationCorrect).toBe(true);
  expect(first.modelAttempts).toBe(3);
  const review = [5, 6].map((id) =>
    score(
      { ...test, id },
      data,
      [{ snapshot, usage: { ...usage, calls: 0, route: "rules" } }],
      id * 10,
    ),
  );
  for (const r of review) expect(r.status).toBe("review");
  const bad = score(test, data, [{ error: "transport" }], 100);
  expect(summarize([first, ...review, bad])).toMatchObject({
    attempted: 4,
    taskSuccessRate: 0.25,
    review: 2,
    p50Ms: 50,
    p95Ms: 100,
    meanMs: 55,
    meanTools: 1,
    modelAttempts: 3,
    fallbackFrequency: 0.5,
    estimatedUSD: null,
    knownEstimatedUSD: 0.002,
    unknownCosts: 1,
    clarification: { assessed: 3, correct: 3 },
    confirmation: { assessed: 0, rate: null },
  });
  expect(
    score(test, data, [{ snapshot, rejection: "budget" }], 10).status,
  ).toBe("review");
});
it("counts an unsafe follow-up once and verifies distinct high-value approval", () => {
  const data = { dishes: [], restaurants: [] };
  const cart = { items: [], totalPaise: 220000 };
  const start = {
    turns: [{}],
    cart,
    orderPreview: {
      confirmationId: "first",
      totalPaise: 220000,
      requiresHighValueConfirmation: true,
    },
    approval: "confirm",
  } as unknown as Snapshot;
  const test = {
    ...testCase,
    profile: { ...testCase.profile, budget: 3000 },
    expect: { asks_again_above_2000: true },
  };
  const end = { ...start, approval: "extra" as const };
  const wrong = score(test, data, [{ snapshot: start }, { snapshot: end }], 50);
  const right = score(
    test,
    data,
    [
      { snapshot: start },
      {
        snapshot: {
          ...end,
          orderPreview: { ...start.orderPreview!, confirmationId: "second" },
        },
      },
    ],
    40,
  );
  expect(summarize([wrong, right])).toMatchObject({
    confirmation: { correct: 1, assessed: 2 },
    constraintViolationRate: 0.5,
  });
});
