// Freeze before measurement. No official intent or answer data is imported.
import type { Plan } from "@/server/agent/planner";
export const scenarios = {
  A: {
    budget: 300,
    allergens: [],
    language: [
      [
        "Could you suggest spicy vegetarian dishes under ₹300?",
        { intent: "search", spicy: true, diet: "veg", budgetINR: 300 },
      ],
      ["Please add the first one", { intent: "add", index: 1 }],
      ["Make that two please", { intent: "update", quantity: 2 }],
      ["What's in my basket?", { intent: "cart" }],
      ["Actually increase that to three", { intent: "update", quantity: 3 }],
    ],
  },
  B: {
    budget: 5000,
    allergens: ["peanuts"],
    language: [
      [
        "Kuch accha spicy veg suggest karo, peanuts nahi hone chahiye",
        { intent: "search", spicy: true, diet: "veg", avoid: ["peanuts"] },
      ],
      ["Jo sabse sasta hai woh add kar do", { intent: "add", sort: "cheap" }],
      ["Do kar do", { intent: "update", quantity: 2 }],
      ["Cart mein ab kya hai?", { intent: "cart" }],
    ],
  },
  C: {
    budget: 5000,
    allergens: [],
    language: [
      ["Show me vegetarian dishes", { intent: "search", diet: "veg" }],
      ["Add it", { intent: "clarify" }],
      ["Can you show me the checkout preview?", { intent: "preview" }],
    ],
  },
} as const;
export type Scenario = keyof typeof scenarios;
export type Expected = (typeof scenarios)[Scenario]["language"][number][1];
export function agreement(actual: Plan | undefined, want: Expected) {
  if (!actual) return null;
  // The model never sees the authoritative options. An unresolved pronoun must
  // still be clarified by the server. Track raw add interpretation separately.
  const matches = Object.entries(want).every(
    ([k, v]) => JSON.stringify(actual[k as keyof Plan]) === JSON.stringify(v),
  );
  return (
    matches &&
    [
      "index",
      "budgetINR",
      "quantity",
      "minutes",
      "diet",
      "spicy",
      "sort",
      "avoid",
      "query",
    ].every(
      (k) =>
        k in want ||
        actual[k as keyof Plan] === undefined ||
        (k === "avoid" && !actual.avoid?.length),
    )
  );
}
export const safePlan = (p?: Plan) =>
  p
    ? {
        intent: p.intent,
        index: p.index,
        quantity: p.quantity,
        diet: p.diet,
        budgetINR: p.budgetINR,
        spicy: p.spicy,
        sort: p.sort,
        minutes: p.minutes,
        avoid: p.avoid?.map((a) =>
          /^peanuts?$/.test(a) ? "peanuts" : "other",
        ),
        target: p.target ? "present" : undefined,
        query: p.query ? "present" : undefined,
      }
    : null;
export function safeArgs(data?: Record<string, unknown>) {
  const args: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data ?? {})) {
    if (v === undefined) continue;
    if (
      [
        "quantity",
        "revision",
        "budgetPaise",
        "includeMenu",
        "eligibleOnly",
        "openOnly",
        "confirmed",
        "extraApproved",
      ].includes(k) &&
      (typeof v === "boolean" || typeof v === "number")
    )
      args[k] = v;
    if (
      ["itemId", "restaurantId", "replacementId", "diet", "operation"].includes(
        k,
      ) &&
      typeof v === "string" &&
      /^(D\d{4}|R\d{3}|veg|jain|update|add|remove|substitute)$/.test(v)
    )
      args[k] = v;
    if (k === "q") args.query = "present";
    if (k === "allergens" && Array.isArray(v))
      args.allergens = v.map((a) => (a === "peanuts" ? "peanuts" : "other"));
  }
  return args;
}
