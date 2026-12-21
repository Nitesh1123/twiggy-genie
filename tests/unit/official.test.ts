import { it, expect } from "vitest";
import { canonical } from "@/lib/preferences";
import { dish, mapDish, restaurant } from "../../scripts/official";
it("maps only INR input and rejects malformed safety fields", () => {
  const row = {
    id: "D9900",
    restaurant_id: "R990",
    name: "Test",
    veg_type: "veg",
    jain_friendly: true,
    spice_level: 3,
    allergens: [],
    price: 343,
    prep_minutes: 10,
    rating: 4,
  };
  const mapped = mapDish(dish.parse(row));
  expect(mapped.price_paise).toBe(34300);
  expect(dish.safeParse(mapped).success).toBe(false);
  for (const patch of [
    { allergens: null },
    { allergens: undefined },
    { allergens: ["nuts"] },
    { allergens: "" },
    { spice_level: 6 },
    { spice_level: -1 },
    { veg_type: "egg" },
    { price: 1.001 },
  ]) {
    expect(dish.safeParse({ ...row, ...patch }).success).toBe(false);
  }
  expect(dish.parse({ ...row, spice_level: 0 }).spice_level).toBe(0);
  expect(
    ["milk allergy", "dairy", "tree_nut", "peanut", "peanuts", "soya"].map(
      canonical,
    ),
  ).toEqual(["milk", "milk", "tree nuts", "peanuts", "peanuts", "soy"]);
});
it("rejects invalid restaurant ranges and ambiguous schedules", () => {
  const r = {
    id: "R990",
    name: "Test",
    city: "Pune",
    cuisine: "Test",
    description: "Untrusted",
    lat: 0,
    lng: 0,
    rating: 5,
    is_open: false,
    price_band: 4,
    open_hours: "18:00-02:00",
  };
  expect(restaurant.parse(r).is_open).toBe(false);
  for (const patch of [
    { lat: -91 },
    { lng: 181 },
    { rating: 6 },
    { open_hours: "00:00-00:00" },
    { price_band: 5 },
    { is_open: "False" },
  ]) {
    expect(restaurant.safeParse({ ...r, ...patch }).success).toBe(false);
  }
});
