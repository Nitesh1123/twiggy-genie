import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { mealPeriod, recommendations } from "@/server/personalization/context";
import { memoryRequest } from "@/server/personalization/intent";
import type { Cart, Menu } from "@/lib/commerce";

describe("India meal clock", () => {
  it.each([
    ["00:00", "late_night"],
    ["04:59", "late_night"],
    ["05:00", "breakfast"],
    ["10:59", "breakfast"],
    ["11:00", "lunch"],
    ["15:59", "lunch"],
    ["16:00", "evening_snacks"],
    ["18:59", "evening_snacks"],
    ["19:00", "dinner"],
    ["22:59", "dinner"],
    ["23:00", "late_night"],
    ["23:59", "late_night"],
  ])("at %s IST uses %s", (time, expected) => {
    expect(mealPeriod(new Date("2026-12-23T" + time + ":00+05:30"))).toBe(
      expected,
    );
  });
  it("ranks meal terms only after hard eligibility and never invents dishes", () => {
    const eta = {
      etaMinutes: 20,
      prepMinutes: 11,
      travelMinutes: 9,
      distanceKm: 3,
      estimatedDistance: true,
    };
    const menu: Menu = {
      restaurant: {
        ...eta,
        restaurantId: "r",
        name: "Fixture",
        cuisine: "Indian",
        rating: 4,
        priceBand: 2,
        open: true,
        eligibleCount: 3,
      },
      items: ["Biryani", "Dosa", "Aloo Chaat", "Soup"].map((name, i) => ({
        ...eta,
        itemId: name,
        name,
        kind: "veg",
        pricePaise: 10000,
        jain: true,
        allergens: [],
        rating: 5 - i,
        spiceLevel: null,
        eligible: true,
        reasons: [],
      })),
    };
    const cart: Cart = {
      revision: 0,
      restaurantId: null,
      items: [],
      totalPaise: 0,
      remainingBudgetPaise: 10000,
      warnings: [],
      constraints: {},
    };
    const picks = (h: string) =>
      recommendations(
        [menu],
        cart,
        {},
        new Date("2026-12-23T" + h + ":00:00+05:30"),
      ).timeOfDay.dishes;
    expect(picks("09")[0].id).toBe("Dosa");
    expect(picks("12")[0].id).toBe("Biryani");
    expect(picks("17")[0].id).toBe("Aloo Chaat");
    expect(picks("20")[0].id).toBe("Biryani");
    menu.items[1].allergens = null;
    expect(picks("23")[0].id).toBe("Soup");
    cart.remainingBudgetPaise = 9999;
    expect(picks("12")).toEqual([]);
    cart.remainingBudgetPaise = 10000;
    menu.restaurant.open = false;
    expect(picks("12")).toEqual([]);
  });
});
it("never interprets approval or compound text as a history control", () => {
  for (const text of [
    "confirm order",
    "same as last time and place it",
    "add three more",
    "cancel my order",
    "show my cart",
  ])
    expect(memoryRequest(text)).toBeUndefined();
});
