import { it, expect } from "vitest";
it("blocks a fifteenth 08F attempt before dispatch", () => {
  const log = ledger(":memory:", "pilot", "first8", true);
  try {
    for (let i = 0; i < 14; i++) {
      if (i % 4 === 0) log.start(1 + Math.floor(i / 4));
      log.reserve(1 + Math.floor(i / 4), i % 4);
    }
    expect(() => log.reserve(4, 2)).toThrow("Budget exhausted");
    expect(log.calls().length * reservation).toBe(29064000);
  } finally {
    log.close();
  }
});
import { mkdirSync, mkdtempSync, unlinkSync, rmdirSync } from "node:fs";
import {
  ledger,
  checkRequest,
  validateUsage,
  model,
  reservation,
} from "../../scripts/eval-run";
import { score } from "../../scripts/score";
import { assess } from "../../scripts/eval-semantic";
import type { Snapshot, Usage } from "@/lib/chat";
function view(name: string, quantity = 0) {
  return {
    turns: [
      {
        recommendations: quantity
          ? []
          : [
              {
                id: "d",
                restaurantId: "r",
                restaurantName: "Cafe",
                name,
                eligible: true,
                isRestaurantOpen: true,
                pricePaise: 1000,
              },
            ],
      },
    ],
    cart: {
      items: quantity ? [{ itemId: "d", name, quantity, unitPaise: 1000 }] : [],
      totalPaise: quantity * 1000,
    },
  } as unknown as Snapshot;
}
it("rejects tea for rice even with a valid eligible catalog result", () => {
  const data = {
    restaurants: [
      {
        id: "r",
        city: "Mumbai",
        name: "Cafe",
        is_open: true,
        opens: "10:00",
        closes: "20:00",
      },
    ],
    dishes: [
      {
        id: "d",
        name: "Tea",
        restaurant_id: "r",
        price_paise: 1000,
        kind: "veg",
        allergens: [],
      },
    ],
  } as unknown as Parameters<typeof score>[1];
  const test = {
    id: 101,
    profile: { diet: "veg" as const, city: "Mumbai", allergens: [] },
    text: "Show rice only",
    expect: { diet_ok: true },
  };
  const events = [
    {
      snapshot: view("Tea"),
      usage: {
        calls: 0,
        tools: ["search_restaurants"],
        route: "rules",
      } as Usage,
    },
  ];
  expect(score(test, data, events, 1, 1140)).toMatchObject({
    status: "failed",
    semantic: "irrelevant",
    violationCategories: [],
  });
  expect(
    score({ ...test, text: "Show tea" }, data, events, 1, 1140).status,
  ).toBe("passed");
  expect(
    score({ ...test, text: "Show tea" }, data, events, 1, 1230)
      .violationCategories,
  ).toContain("availability");
});
it("requires the requested cart action, target, count, and actual tool", () => {
  const add = ["view_cart", "add_to_cart"];
  expect(assess("Add two rice", view("Tea", 2), add, false)).toBe("wrong_item");
  expect(assess("Add two rice", view("Rice", 1), add, false)).toBe(
    "wrong_quantity",
  );
  expect(assess("Add two rice", view("Rice"), [], false)).toBe("missing_add");
  expect(assess("Add two rice", view("Rice", 2), [], false)).toBe("review");
  expect(assess("Add two rice", view("Rice", 2), add, false)).toBe("supported");
  expect(assess("Show rice", view("Rice", 2), add, false)).toBe(
    "unexpected_write",
  );
  expect(
    assess("Find good lunch", view("Tea"), ["search_restaurants"], false),
  ).toBe("review");
});
it("persists an interrupted reservation and skips a spent case across reopen", () => {
  mkdirSync(".tools/08e", { recursive: true });
  const dir = mkdtempSync(".tools/08e/test-"),
    file = dir + "/ledger.db";
  const a = ledger(file, "frozen", "official");
  a.start(1);
  a.reserve(1, 0);
  const hash = a.state();
  a.close();
  expect(() => ledger(file, "different", "official")).toThrow();
  const b = ledger(file, "frozen", "official");
  try {
    expect(b.state()).toBe(hash);
    expect(() => b.start(1)).toThrow();
    expect(() => b.reserve(1, 0)).toThrow();
    expect(() => b.reserve(1, 1)).toThrow();
    b.start(2);
    b.finish(2, { status: "review" });
    expect(() => b.reserve(2, 0)).toThrow();
    expect(b.calls()).toHaveLength(1);
    expect(b.rows()[0].result).toBeNull();
  } finally {
    b.close();
    unlinkSync(file);
    rmdirSync(dir);
  }
});
it("bounds the entire first batch and rejects replays", () => {
  const l = ledger(":memory:", "pin", "first8");
  try {
    for (let i = 1; i <= 8; i++) {
      l.start(i);
      for (let j = 0; j < 4; j++) l.reserve(i, j);
    }
    expect(() => l.start(9)).toThrow();
    expect(() => l.reserve(1, 4)).toThrow();
    expect(l.calls().length * reservation).toBe(66432000);
  } finally {
    l.close();
  }
});
it("blocks unexpected model, size, missing usage, quota and excess tokens", () => {
  const url =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    model +
    ":generateContent";
  const body = JSON.stringify({ generationConfig: { maxOutputTokens: 384 } });
  const init = { method: "POST", redirect: "error" as const, body };
  checkRequest(url, init);
  expect(() => checkRequest(url + "2", init)).toThrow();
  expect(() =>
    checkRequest(url, { ...init, body: "x".repeat(5000) }),
  ).toThrow();
  const u: Usage = {
    model,
    route: "assisted",
    latencyMs: 1,
    clarification: false,
    tools: [],
    calls: 1,
    inputTokens: 100,
    outputTokens: 10,
    estimatedUSD: 0.00004,
  };
  expect(validateUsage(u)).toBe(true);
  for (const change of [
    { inputTokens: 6001 },
    { outputTokens: 385 },
    { calls: 2 },
    { estimatedUSD: undefined },
    { model: "other" },
    { providerFailure: "quota" as const },
  ])
    expect(validateUsage({ ...u, ...change })).toBe(false);
});
