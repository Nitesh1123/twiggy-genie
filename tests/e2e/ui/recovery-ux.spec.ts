import { expect, test } from "@playwright/test";
import {
  buildProfileAwareSuggestions,
  resolveBudgetDisplay,
} from "../../../src/components/ordering/recovery";
import { adaptWorkspaceFailure } from "../../../src/components/ordering/adapters";
import { reevaluateRecommendation } from "../../../src/lib/eligibility";

test.describe("08C recovery UX, profile-aware suggestions, and active budget scope", () => {
  test("builds readable profile-aware suggestions for all four diets and restrictive Jain ₹150 budget", () => {
    const jain150 = buildProfileAwareSuggestions({
      diet: "jain",
      budgetRupees: 150,
    });
    expect(jain150[0]).toBe("Jain-friendly dishes under ₹150");
    expect(jain150.join(" ")).not.toContain("₹300");
    expect(jain150.join(" ").toLowerCase()).not.toContain("vegetarian");

    expect(
      buildProfileAwareSuggestions({ diet: "veg", budgetRupees: 300 })[0],
    ).toBe("Vegetarian dishes under ₹300");
    expect(
      buildProfileAwareSuggestions({
        diet: "eggetarian",
        budgetRupees: 500,
      })[0],
    ).toBe("Egg or veg dishes under ₹500");
    expect(
      buildProfileAwareSuggestions({ diet: "nonveg", budgetRupees: 2500 })[0],
    ).toBe("Popular meals under ₹2,500");
  });

  test("distinguishes saved profile budget from narrower conversational limit using server remaining allowance", () => {
    const narrower = resolveBudgetDisplay(45000, 18400, {
      profileBudgetPaise: 45000,
      conversationLimitPaise: 30000,
      remainingAllowancePaise: 11600,
      limitSourceLabel: "Chat limit",
    });
    expect(narrower.hasNarrowerChatLimit).toBe(true);
    expect(narrower.savedBudgetPaise).toBe(45000);
    expect(narrower.activeLimitPaise).toBe(30000);
    expect(narrower.remainingPaise).toBe(11600);
    expect(narrower.overBudget).toBe(false);

    // Preserves authoritative server over-budget negative value verbatim
    const over = resolveBudgetDisplay(45000, 34000, {
      profileBudgetPaise: 45000,
      conversationLimitPaise: 30000,
      remainingAllowancePaise: -4000,
    });
    expect(over.overBudget).toBe(true);
    expect(over.remainingPaise).toBe(-4000);
    expect(over.limitLabel).toBe("Chat limit");

    // Ignores non-narrower or null chat limit
    const savedOnly = resolveBudgetDisplay(45000, 18400, {
      profileBudgetPaise: 45000,
      conversationLimitPaise: 60000,
      remainingAllowancePaise: 26600,
    });
    expect(savedOnly.hasNarrowerChatLimit).toBe(false);
    expect(savedOnly.activeLimitPaise).toBe(45000);
    expect(savedOnly.remainingPaise).toBe(26600);
  });

  test("maps stale historical card additions to actionable recovery and strips Fits badges on incompatible cards", () => {
    const stale = adaptWorkspaceFailure({ code: "stale_choice" });
    expect(stale.title).toBe("Earlier option expired");
    expect(stale.scope).toBe("cart");
    expect(stale.actions?.some((a) => a.id === "fresh_search")).toBe(true);

    const card = reevaluateRecommendation(
      {
        id: "dish-1",
        name: "Butter Chicken",
        pricePaise: 32000,
        kind: "meat",
        jain: false,
        allergens: ["milk"],
        eligible: true,
        isRestaurantOpen: true,
        matches: ["Fits selected restrictions", "Within budget"],
        exclusions: [],
      },
      { diet: "veg", allergens: ["peanuts"], budgetPaise: 50000 },
    );
    expect(card.eligible).toBe(false);
    expect(card.matches).toEqual([]);
    expect(card.exclusions).toContain("Contains meat");
  });
});
