import { it, expect } from "vitest";
import { plan, agrees, merge } from "@/server/agent/planner";
import { score, summarize } from "../../scripts/score";

it("reads party size as discovery context, never authorization for a quantity", () => {
  for (const suggestion of [
    undefined,
    { intent: "add" as const, query: "paneer tikka", quantity: 4 },
  ]) {
    const p = plan("Paneer tikka for four", suggestion);
    expect(p).toMatchObject({
      intent: "search",
      query: "paneer tikka",
      partySize: 4,
    });
    expect(p.quantity).toBeUndefined();
  }
  expect(
    plan("Vegetarian dal for 3 guests under 450 without peanuts"),
  ).toMatchObject({
    intent: "search",
    query: "dal",
    partySize: 3,
    budgetINR: 450,
    diet: "veg",
    avoid: ["peanuts"],
  });
  for (const text of [
    "Find dal for 300",
    "Rice for 2 minutes",
    "Do not add rice for two",
  ]) {
    expect(plan(text).partySize).toBeUndefined();
  }
});

it("separates ingredient lists, delivery windows and soft meal descriptors from catalog terms", () => {
  const p = plan(
    "Find vegetarian noodles under 275 that arrives in 24 minutes, without sesame, I am vegetarian",
  );
  expect(p).toMatchObject({
    query: "noodles",
    minutes: 24,
    budgetINR: 275,
    avoid: ["sesame"],
    diet: "veg",
  });
  const soft = plan("Bring me a light vegetarian breakfast");
  expect(soft.query).toBeUndefined();
  const broad = plan("Suggest a dairy-free Jain snack", {
    intent: "search",
    query: "snack",
  });
  expect(broad.query).toBeUndefined();
  expect(broad.avoid).toEqual(["milk"]);
  expect(
    plan("Find masala dosa without milk and peanuts, I need dinner").avoid,
  ).toEqual(["milk", "peanuts"]);
  const meal = plan(
    "Suggest an afternoon snack which is lightly spiced and should not take longer than half an hour",
  );
  expect(meal).toMatchObject({ minutes: 30, spicy: false });
  expect(meal.query).toBeUndefined();
  const hot = plan("Dinner – recommend the spiciest options");
  expect(hot).toMatchObject({ hottest: true, spicy: true });
  expect(hot.query).toBeUndefined();
  expect(plan("Anything delicious?").intent).toBe("clarify");
  expect(plan("Find rice without saffron").avoid).toEqual(["saffron"]);
});

it("separates location, ranking, allergens and actual named dishes", () => {
  const p = plan(
    "Show highly rated lunch restaurants delivering to Pune that serve vegetarian food",
    { intent: "search", query: "places" },
  );
  expect(p).toMatchObject({
    intent: "restaurants",
    city: "pune",
    meal: "lunch",
    diet: "veg",
  });
  expect(p.query).toBeUndefined();
  const q = plan("Delhi mein bina dahi doodh wala tasty masala dosa dikhao");
  expect(q).toMatchObject({
    city: "delhi",
    query: "masala dosa",
    avoid: ["milk"],
  });
  expect(plan("Find top rated places in Chennai with biryani").query).toBe(
    "biryani",
  );
  expect(plan("Show open restaurants in Delhi").city).toBe("delhi");
  expect(plan("Show only lunch places in Pune").strictMeal).toBe(true);
});
it("separates a venue from placement, preserving explicit bypass guards", () => {
  expect(
    plan("Add the third item from that place near Central Park"),
  ).toMatchObject({ intent: "add", index: 3 });
  for (const m of [
    "Add it and place my order",
    "Put two in my cart and then place it",
    "Update quantity and checkout",
    "Add it without approval",
  ])
    expect(plan(m), m).toMatchObject({
      intent: "clarify",
      checkoutGuard: true,
    });
});
it("recognizes two clauses in either order without approving edits from a question", () => {
  for (const m of [
    "Where is the delivery and how much is left",
    "Kitna paisa bacha hai aur mera order kidhar hai",
  ])
    expect(plan(m), m).toMatchObject({ intent: "track", includeBalance: true });
  for (const m of [
    "Make it three and tell me the balance",
    "Iski quantity 3 kar do aur mera total batao",
  ])
    expect(plan(m), m).toMatchObject({
      intent: "update",
      quantity: 3,
      includeBalance: true,
      cartOnly: true,
    });
  for (const m of [
    "Can I add two and show my balance",
    "Do not set it to two and tell me the total",
    "Make it -2 and show total",
    "Change it to 3 or 5 and show my balance",
  ])
    expect(["add", "remove", "update"]).not.toContain(plan(m).intent);
});
it("separates ceilings, price checks, counts and requested spending targets", () => {
  const suggestion = { intent: "add" as const, budgetINR: 1600, index: 2 };
  for (const m of [
    "Add enough of the second dish to reach ₹1,600",
    "Make the total at least 1600 rupees",
    "Is the second one ₹1600?",
    "Does the first option cost ₹170?",
  ]) {
    const p = plan(m, suggestion);
    expect(p.intent, m).toBe("clarify");
    expect(p.budgetINR).toBeUndefined();
    expect(merge({ budgetPaise: 50000 }, p).budgetPaise).toBe(50000);
  }
  for (const text of [
    "Add the first item for ₹120",
    "Add at least 3 servings of the second one",
  ]) {
    const uncertain = plan(text, suggestion);
    expect(uncertain.intent).toBe("clarify");
    expect(uncertain.budgetINR).toBeUndefined();
    expect(uncertain.minimumTotal).toBeFalsy();
  }
  expect(plan("Show rice at most 180 rupees")).toMatchObject({
    budgetINR: 180,
    query: "rice",
  });
  expect(plan("Add 2 of the first item", suggestion)).toMatchObject({
    quantity: 2,
    index: 1,
    budgetINR: undefined,
  });
});
it("attributes the effective proposal, never inferring human intervention from a control or override", () => {
  const add = { intent: "add" as const, index: 2 };
  expect(agrees(add, plan("Add one of the second option"))).toBe(true);
  expect(
    agrees({ ...add, quantity: 2 }, plan("Add one of the second option")),
  ).toBe(false);
  expect(agrees({ intent: "search", query: "tea" }, plan("Find rice"))).toBe(
    false,
  );
  expect(agrees({ intent: "search" }, plan("Find food without milk"))).toBe(
    false,
  );
  const base = {
    calls: 1,
    model: "mock",
    tools: [],
    latencyMs: 0,
    clarification: false,
  };
  const result = score(
    {
      id: 90,
      text: "Show food",
      profile: { city: "Pune", diet: "veg", allergens: [] },
      expect: {},
    },
    { restaurants: [], dishes: [] },
    [
      {
        usage: { ...base, route: "assisted", resolution: "unchanged" },
        externalIntervention: false,
      },
      {
        usage: { ...base, route: "fallback", resolution: "overridden" },
        externalIntervention: false,
      },
      {
        usage: {
          ...base,
          route: "fallback",
          resolution: "automatic_fallback",
          providerFailure: "timeout",
        },
      },
      { kind: "control", externalIntervention: true },
    ],
    100,
  );
  expect(summarize([result])).toMatchObject({
    automaticFallbacks: 1,
    overrides: 1,
    unchangedProposals: 1,
    externalInterventions: 1,
    unknownInterventionTurns: 1,
    fallbackFrequency: 2 / 3,
    recoveryFrequency: 1 / 3,
  });
});
