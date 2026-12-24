import { eligibility } from "@/lib/eligibility";
import {
  canonical,
  normalize,
  allergenOptions,
  type Diet,
} from "@/lib/preferences";
import { type Cart, type Input, type Menu, type Search } from "@/lib/commerce";
import { reject, type State, type Place, type Item } from "./store";

const ranks: Diet[] = ["jain", "veg", "eggetarian", "nonveg"];
export function tighten(a: Cart["constraints"], b: Cart["constraints"]) {
  const diet = ranks.find((d) => d === a.diet || d === b.diet);
  const allergens = [
    ...new Set([...(a.allergens ?? []), ...(b.allergens ?? [])].map(canonical)),
  ];
  const budgetPaise = Math.min(
    a.budgetPaise ?? Infinity,
    b.budgetPaise ?? Infinity,
  );
  return {
    ...(diet && { diet }),
    ...(allergens.length && { allergens }),
    ...(isFinite(budgetPaise) && { budgetPaise }),
  };
}
export function restrictions(s: State, c: Cart["constraints"]) {
  const p = s.profile;
  return tighten(
    { diet: p.diet, allergens: p.allergens, budgetPaise: p.budget_paise },
    c,
  );
}
export function check(s: State, r: Place, d: Item, c: Cart["constraints"]) {
  const why: Cart["warnings"] = [];
  if (!r.open) why.push("closed");
  if (normalize(r.city) !== normalize(s.profile.city)) why.push("outside_city");
  const { diet, allergens = [], budgetPaise } = restrictions(s, c);
  // Evaluate diet independently. A concurrent price or allergy failure must
  // never erase the evidence for a dietary conflict.
  const dietCheck = eligibility(
    { ...d, pricePaise: d.price_paise },
    {
      diet: diet ?? s.profile.diet,
      allergens: [],
      budget: d.price_paise / 100,
    },
  );
  if (
    !d.kind ||
    !d.allergens ||
    [...d.allergens, ...allergens].some(
      (a) => !allergenOptions.includes(canonical(a)),
    )
  )
    why.push("unknown_safety");
  if (d.kind && !dietCheck.eligible) why.push("diet");
  if (allergens.some((a) => d.allergens?.map(canonical).includes(a)))
    why.push("allergen");
  if (d.price_paise > (budgetPaise ?? 0)) why.push("budget");
  return why;
}
function travel(r: Place, destination: Input<"menu">["destination"]) {
  const rad = Math.PI / 180;
  let km = 3;
  if (destination) {
    const a =
      Math.sin(((destination.latitude - r.latitude) * rad) / 2) ** 2 +
      Math.cos(r.latitude * rad) *
        Math.cos(destination.latitude * rad) *
        Math.sin(((destination.longitude - r.longitude) * rad) / 2) ** 2;
    km = 12742 * Math.asin(Math.sqrt(Math.min(1, a)));
  }
  return {
    travelMinutes: Math.ceil(km * 3),
    distanceKm: Math.round(km * 100) / 100,
    estimatedDistance: !destination,
  };
}
function list(s: State, r: Place, f: Input<"search">) {
  const trip = travel(r, f.destination);
  const q = normalize(f.q ?? "");
  const items = s.dishes
    .filter(
      (d) =>
        d.restaurant_id === r.id &&
        d.price_paise <= (f.maxPricePaise ?? Infinity) &&
        normalize([r.name, r.cuisine, d.name].join(" ")).includes(q),
    )
    .map((d) => {
      const reasons = check(s, r, d, f);
      return {
        itemId: d.id,
        name: d.name,
        pricePaise: d.price_paise,
        kind: d.kind,
        jain: d.jain,
        spiceLevel: d.spice_level || null,
        rating: d.rating,
        allergens: d.allergens,
        eligible: !reasons.length,
        reasons,
        ...trip,
        prepMinutes: d.prep_minutes,
        etaMinutes: d.prep_minutes + trip.travelMinutes,
      };
    })
    .filter((d) => !f.eligibleOnly || d.eligible);
  const eligible = items.filter((d) => d.eligible);
  const prepMinutes = Math.min(
    ...(eligible.length ? eligible : items).map((d) => d.prepMinutes),
  );
  const restaurant = {
    restaurantId: r.id,
    name: r.name,
    cuisine: r.cuisine,
    priceBand: r.price_band,
    rating: r.rating,
    open: r.open,
    eligibleCount: eligible.length,
    ...trip,
    prepMinutes,
    etaMinutes: prepMinutes + trip.travelMinutes,
  };
  return { restaurant, items };
}
export function search(s: State, f: Input<"search">): Search {
  const menus = s.places
    .filter(
      (r) =>
        normalize(r.city) === normalize(s.profile.city) &&
        (!f.cuisine || normalize(r.cuisine).includes(normalize(f.cuisine))) &&
        (!f.openOnly || r.open) &&
        (f.minRating === undefined || (r.rating ?? -1) >= f.minRating),
    )
    .map((r) => list(s, r, f))
    .filter((m) => m.items.length);
  return {
    restaurants: menus.map((m) => m.restaurant),
    ...(f.includeMenu ? { menus } : {}),
  };
}
export function menu(s: State, f: Input<"menu">): Menu {
  const r = s.places.find(
    (p) =>
      p.id === f.restaurantId &&
      normalize(p.city) === normalize(s.profile.city),
  );
  if (!r) return reject("not_found");
  const m = list(s, r, f);
  if (!m.items.length) {
    const fallback = list(s, r, { destination: f.destination });
    if (!fallback.items.length) return reject("not_found");
    m.restaurant = { ...fallback.restaurant, eligibleCount: 0 };
  }
  return m;
}
