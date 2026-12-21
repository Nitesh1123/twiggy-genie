import { expect, it, vi } from "vitest";
import { menu, search } from "@/server/commerce/catalog";
import { type State } from "@/server/commerce/store";
import { outputs } from "@/lib/commerce";
vi.mock("server-only", () => ({}));
const v = { updated_at: "test" };
const s: State = {
  profile: {
    ...v,
    city: "Pune",
    diet: "nonveg",
    allergens: ["groundnut"],
    budget_paise: 8000,
  },
  revision: 0,
  constraints: {},
  lines: [],
  places: [
    {
      ...v,
      id: "r",
      city: "Pune",
      name: "Development sample",
      latitude: 18,
      longitude: 73,
      open: true,
      rating: 4.5,
      cuisine: "Indian",
      price_band: 1,
    },
  ],
  dishes: ["rice", "egg", "chicken", "nuts", "unknown", "expensive"].map(
    (name, i) => ({
      ...v,
      name,
      id: name,
      restaurant_id: "r",
      kind: i === 1 ? "egg" : i === 2 ? "meat" : "veg",
      price_paise: i === 5 ? 8001 : 8000,
      prep_minutes: 10,
      spice_level: 0,
      rating: 4,
      allergens: i === 3 ? ["peanuts"] : i === 4 ? null : [],
      jain: i === 0,
    }),
  ),
};
it.each([
  ["nonveg", 3],
  ["eggetarian", 2],
  ["veg", 1],
  ["jain", 1],
] as const)("tightens diet %s", (diet, count) => {
  const result = menu(s, { restaurantId: "r", diet, eligibleOnly: true });
  expect(outputs.menu.parse(result).items).toHaveLength(count);
});
it("filters, estimates travel and omits unsafe dishes", () => {
  expect(
    search(s, {
      q: "rice",
      minRating: 4,
      cuisine: "ind",
      maxPricePaise: 8000,
      openOnly: true,
    }).restaurants[0],
  ).toMatchObject({
    eligibleCount: 1,
    etaMinutes: 19,
    estimatedDistance: true,
  });
  expect(
    search(s, { destination: { latitude: 18, longitude: 73 } }).restaurants[0]
      .etaMinutes,
  ).toBe(10);
  expect(search(s, { minRating: 5 }).restaurants).toEqual([]);
  expect(
    search(s, { eligibleOnly: true, budgetPaise: 7999 }).restaurants,
  ).toEqual([]);
  expect(
    menu(s, { restaurantId: "r", allergens: ["milk"] })
      .items.slice(3)
      .map((d) => d.reasons),
  ).toEqual([["allergen"], ["unknown_safety"], ["budget"]]);
});
it("cannot relax profile or override closure", () => {
  const restricted = { ...s, profile: { ...s.profile, diet: "jain" as const } };
  expect(
    search(restricted, { diet: "nonveg" }).restaurants[0].eligibleCount,
  ).toBe(1);
  expect(
    search(
      { ...s, places: [{ ...s.places[0], open: false }] },
      { openOnly: true },
    ).restaurants,
  ).toHaveLength(0);
});
it("distinguishes exact zero, fractional travel minutes and city fallback", () => {
  const at = (latitude: number) =>
    menu(s, { restaurantId: "r", destination: { latitude, longitude: 73 } })
      .items[0];
  expect(at(18)).toMatchObject({
    estimatedDistance: false,
    distanceKm: 0,
    travelMinutes: 0,
    etaMinutes: 10,
  });
  expect(at(18.00001).travelMinutes).toBe(1);
  expect(at(18.01)).toMatchObject({
    estimatedDistance: false,
    distanceKm: 1.11,
    travelMinutes: 4,
    etaMinutes: 14,
  });
  expect(at(19).travelMinutes).toBe(334);
  expect(menu(s, { restaurantId: "r" }).items[0]).toMatchObject({
    estimatedDistance: true,
    distanceKm: 3,
    travelMinutes: 9,
    etaMinutes: 19,
  });
});
