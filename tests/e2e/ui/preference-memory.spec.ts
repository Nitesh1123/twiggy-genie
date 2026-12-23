import { expect, test } from "@playwright/test";
import {
  buildFindSimilarPrompt,
  buildReviewReorderPrompt,
  canDisplayPersonalHistory,
  formatPriceDeltaLabel,
  formatReorderBlockingReason,
  hasPersonalHistory,
  MEAL_PERIOD_META,
} from "../../../src/components/ordering/memory";
import type {
  PersonalizationContext,
  PreviousOrderSummary,
} from "../../../src/components/ordering/types";

const sampleOrder: PreviousOrderSummary = {
  orderId: "ord-1",
  completedAtIso: "2026-12-20T07:30:00Z",
  restaurantId: "R1",
  restaurantName: "Spice Courtyard Kitchen",
  cuisine: "North Indian",
  restaurantOpen: true,
  etaMinutes: 25,
  items: [
    {
      itemId: "D1",
      dishName: "Subz Dum Biryani",
      previousQuantity: 2,
      previousUnitPaise: 26000,
      currentUnitPaise: 29500,
      priceChanged: true,
      kind: "veg",
      jain: false,
      allergens: ["dairy"],
      currentlyAvailable: true,
      currentlyEligible: true,
      blockingCodes: [],
      eligibilityReasons: ["Vegetarian"],
    },
    {
      itemId: "D2",
      dishName: "Peanut Chaat",
      previousQuantity: 1,
      previousUnitPaise: 12000,
      currentUnitPaise: 12000,
      priceChanged: false,
      kind: "veg",
      jain: false,
      allergens: ["peanut"],
      currentlyAvailable: true,
      currentlyEligible: false,
      blockingCodes: ["allergen"],
      eligibilityReasons: ["Lists Peanuts"],
    },
  ],
  previousTotalPaise: 64000,
  currentTotalPaise: 59000,
  reorderStatus: "partially_eligible",
  statusReasons: ["1 of 2 items eligible"],
  basisLabel: "Based on your previous completed orders.",
};

test.describe("Preference memory & IST time-of-day contracts", () => {
  test("never displays personal history to guests or when personalization is disabled", () => {
    const enabledCtx: PersonalizationContext = {
      enabled: true,
      canTogglePersonalization: true,
      explanation: "Based on your previous completed orders.",
      completedOrderCount: 3,
      recentOrders: [sampleOrder],
      frequentDishes: [],
      frequentRestaurants: [],
    };
    const disabledCtx: PersonalizationContext = {
      ...enabledCtx,
      enabled: false,
    };
    const newCustomerCtx: PersonalizationContext = {
      ...enabledCtx,
      completedOrderCount: 0,
      recentOrders: [],
    };

    expect(canDisplayPersonalHistory("guest", enabledCtx)).toBe(false);
    expect(canDisplayPersonalHistory("account", disabledCtx)).toBe(false);
    expect(canDisplayPersonalHistory("account", enabledCtx)).toBe(true);
    expect(hasPersonalHistory(newCustomerCtx)).toBe(false);
    expect(hasPersonalHistory(enabledCtx)).toBe(true);
  });

  test("formats integer-paise price deltas and all seven reorder blocking codes accurately", () => {
    expect(formatPriceDeltaLabel(26000, 29500)).toBe("+₹35 since last order");
    expect(formatPriceDeltaLabel(29500, 26000)).toBe("-₹35 since last order");
    expect(formatPriceDeltaLabel(29500, 29500)).toBeNull();
    expect(formatPriceDeltaLabel(29500, null)).toBeNull();

    expect(formatReorderBlockingReason("unavailable")).toMatch(/unavailable/i);
    expect(formatReorderBlockingReason("closed")).toMatch(/closed/i);
    expect(formatReorderBlockingReason("outside_city")).toMatch(/city/i);
    expect(formatReorderBlockingReason("diet")).toMatch(/diet/i);
    expect(formatReorderBlockingReason("allergen")).toMatch(/allergen/i);
    expect(formatReorderBlockingReason("unknown_safety")).toMatch(
      /verified diet or allergen/i,
    );
    expect(formatReorderBlockingReason("budget")).toMatch(/budget/i);
  });

  test("builds review-only reorder prompts excluding blocked dishes and never approving checkout", () => {
    const prompt = buildReviewReorderPrompt(sampleOrder);
    expect(prompt).toContain("2 × Subz Dum Biryani");
    expect(prompt).not.toContain("Peanut Chaat");
    expect(prompt).not.toMatch(/\b(approve|place|confirm)\b/i);

    const similar = buildFindSimilarPrompt({
      dishName: "Peanut Chaat",
      restaurantName: "Spice Courtyard Kitchen",
    });
    expect(similar).toContain("Peanut Chaat");
    expect(similar).toMatch(/diet, allergens, and budget/i);
  });

  test("defines all five India time-of-day meal periods without weather or popularity claims", () => {
    for (const period of [
      "breakfast",
      "lunch",
      "evening_snacks",
      "dinner",
      "late_night",
    ] as const) {
      const meta = MEAL_PERIOD_META[period];
      expect(meta.istLabel).toContain("IST");
      expect(meta.heading.length).toBeGreaterThan(5);
      expect(`${meta.heading} ${meta.defaultPrompt}`).not.toMatch(
        /weather|rain|trending|popular/i,
      );
    }
  });
});
