import { canonical, normalize, rupees } from "@/lib/preferences";
import type { Cart, Menu } from "@/lib/commerce";
import type { ChatTurn, DishRecommendation } from "@/components/ordering/types";
import type { Criteria, State } from "./session";
import type { Plan } from "./planner";
import { candidates, askDishes, conflicts } from "./references";
import type { Tools } from "./mcp";
import { nearbyDishes } from "./matching";
import { mealTerms } from "./search-language";

export function rules({ budgetPaise, allergens, diet }: Criteria) {
  return { budgetPaise, allergens, diet };
}
export function matchesTime(d: Menu["items"][number], c: Criteria) {
  return (
    (c.maxPricePaise === undefined || d.pricePaise <= c.maxPricePaise) &&
    (!c.minutes || d.etaMinutes <= c.minutes) &&
    (c.spicy === undefined ||
      (d.spiceLevel !== null &&
        (c.spicy ? d.spiceLevel >= 4 : d.spiceLevel <= 2)))
  );
}
// Separate explicit requested dish category from profile dietary eligibility.
function matchesCategory(
  d: Menu["items"][number],
  category: Criteria["dishCategory"],
) {
  if (!category) return true;
  if (category === "meat") return d.kind === "meat";
  if (category === "egg") return d.kind === "egg";
  if (category === "veg") return d.kind === "veg";
  return d.kind === "veg" && d.jain === true;
}
const categoryLabel: Record<NonNullable<Criteria["dishCategory"]>, string> = {
  meat: "non-vegetarian dish",
  egg: "egg dish",
  veg: "vegetarian dish",
  jain: "Jain dish",
};
export function card(m: Menu, d: Menu["items"][number]): DishRecommendation {
  const r = m.restaurant;
  return {
    id: d.itemId,
    name: d.name,
    restaurantId: r.restaurantId,
    restaurantName: r.name,
    pricePaise: d.pricePaise,
    kind: d.kind,
    jain: d.jain,
    rating: d.rating,
    spiceLevel: d.spiceLevel as DishRecommendation["spiceLevel"],
    allergens: d.allergens,
    eligible: d.eligible,
    etaMinutes: d.etaMinutes,
    prepMinutes: d.prepMinutes,
    travelMinutes: d.travelMinutes,
    distanceKm: d.distanceKm,
    estimatedDistance: d.estimatedDistance,
    isRestaurantOpen: r.open,
    matches: d.eligible ? ["Fits selected restrictions", "Within budget"] : [],
    exclusions: d.reasons,
  };
}
export function clarify(
  turn: ChatTurn,
  question: string,
  options: string[] = [],
) {
  turn.content = question;
  turn.clarificationOptions = options;
}
export async function discover(
  tools: Tools,
  state: State,
  turn: ChatTurn,
  cart: Cart,
  restaurantId?: string,
  mode: "restaurants" | "elsewhere" | "dishes" | Plan["kitchen"] = "dishes",
) {
  const restaurantsOnly = mode === "restaurants",
    elsewhere = mode === "elsewhere";
  // Alternatives are priced as a new cart. Never alter the existing cart here.
  const c = elsewhere ? { ...state.criteria, q: undefined } : state.criteria;
  state.options = [];
  delete state.selected;
  const scoped = mode === "same" || mode === "different";
  if (scoped) {
    if (!cart.restaurantId) {
      clarify(turn, "Which restaurant do you mean? Your cart is empty.");
      return;
    }
    restaurantId = cart.restaurantId;
  }
  const filters = {
    ...rules(c),
    eligibleOnly: true,
    maxPricePaise: c.maxPricePaise,
  };
  const alternatives = c.q?.includes(" or ") ? c.q.split(" or ") : undefined;
  let menus = restaurantId
    ? [await tools.call("menu", { ...filters, restaurantId })]
    : ((
        await tools.call("search", {
          ...filters,
          openOnly: true,
          includeMenu: true,
          q: alternatives ? undefined : c.q,
        })
      ).menus ?? []);
  // The menu tool takes a restaurant ID, but has no text search parameter.
  const terms = scoped
    ? c.q?.split(" or ")
    : !restaurantId
      ? alternatives
      : undefined;
  if (terms) {
    menus = menus
      .map((m) => ({
        ...m,
        items: m.items.filter((d) =>
          terms.some((term) => term.trim() && normalize(d.name).includes(term)),
        ),
      }))
      .filter((m) => m.items.length);
  }
  let approximate = false;
  if (
    !menus.length &&
    !restaurantsOnly &&
    !restaurantId &&
    !alternatives &&
    c.q &&
    c.q !== "dessert" &&
    c.q !== "desserts"
  ) {
    const pool = await tools.call("search", {
      ...filters,
      openOnly: true,
      includeMenu: true,
    });
    const queryTokens = normalize(c.q).split(" ").filter(Boolean);
    if (queryTokens.length >= 2) {
      menus = (pool.menus ?? [])
        .map((m) => ({
          ...m,
          items: m.items.filter((d) => {
            const words = normalize(
              [m.restaurant.name, m.restaurant.cuisine, d.name].join(" "),
            )
              .split(/\W+/)
              .filter(Boolean);
            return queryTokens.every((tok) =>
              words.some(
                (w) => w === tok || (tok.length >= 3 && w.startsWith(tok)),
              ),
            );
          }),
        }))
        .filter((m) => m.items.length);
    }
    if (!menus.length) {
      menus = nearbyDishes(pool.menus ?? [], c.q);
      approximate = menus.length > 0;
    }
  }
  const available = menus.filter(
    (m) =>
      m.restaurant.open &&
      (!cart.restaurantId ||
        (elsewhere
          ? cart.restaurantId !== m.restaurant.restaurantId
          : cart.restaurantId === m.restaurant.restaurantId)),
  );
  const dishes = available.flatMap((m) =>
    m.items
      .filter(
        (d) =>
          d.eligible &&
          matchesCategory(d, c.dishCategory) &&
          (mode !== "different" ||
            !cart.items.some((item) => item.itemId === d.itemId)) &&
          (!c.strictMeal || !c.meal || mealTerms[c.meal].test(d.name)) &&
          matchesTime(d, c) &&
          (elsewhere ||
            d.pricePaise <= (cart.remainingBudgetPaise ?? Infinity)) &&
          (!c.budgetPaise ||
            (elsewhere ? 0 : cart.totalPaise) + d.pricePaise <= c.budgetPaise),
      )
      .map((d) => card(m, d)),
  );
  const fit = (name: string) =>
    Number((c.meal && mealTerms[c.meal].test(name)) || false);
  dishes.sort((a, b) =>
    c.sort === "cheap"
      ? a.pricePaise - b.pricePaise ||
        (c.quickAndCheap ? (a.etaMinutes ?? 0) - (b.etaMinutes ?? 0) : 0)
      : c.sort === "fast"
        ? (a.etaMinutes ?? 0) - (b.etaMinutes ?? 0)
        : (c.hottest ? (b.spiceLevel ?? 0) - (a.spiceLevel ?? 0) : 0) ||
          fit(b.name) - fit(a.name) ||
          (b.rating ?? 0) - (a.rating ?? 0),
  );
  if (restaurantsOnly) {
    const eligible = available.filter((m) =>
      dishes.some((d) => d.restaurantId === m.restaurant.restaurantId),
    );
    const venues = eligible
      .map((m) => m.restaurant)
      .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
      .slice(0, 5);
    turn.restaurants = venues.map((r) => ({
      ...r,
      priceBand: r.priceBand as 1 | 2 | 3 | 4 | null,
    }));
    // Keep the visible dish list in venue order. Never resolve a dish ordinal
    // from a hidden menu or from a previous search.
    state.options = venues.flatMap((r) =>
      dishes.filter((d) => d.restaurantId === r.restaurantId).slice(0, 1),
    );
    if (state.options.length) turn.recommendations = state.options;
    turn.content = venues.length
      ? "Open restaurants by rating, with one eligible dish per restaurant in the same order. Choose a restaurant to see its menu or name a dish to add."
      : "No open restaurant has a dish matching these filters. Would you like to search another cuisine?";
    delete state.selected;
    return;
  }
  state.options = dishes.slice(0, 5);
  state.selected =
    state.options.length === 1 || c.sort ? state.options[0]?.id : undefined;
  if (!state.options.length) {
    if (cart.items.length) {
      const reason = cart.warnings.includes("closed")
        ? "Your cart’s restaurant is closed. Checkout is unavailable. "
        : "";
      clarify(
        turn,
        reason +
          (elsewhere
            ? "No other open restaurant matches these filters."
            : "There are no eligible additions at your cart’s restaurant.") +
          " Your cart is unchanged. You can keep it or look elsewhere. I’ll ask before clearing it.",
        ["Find similar food from open restaurants", "Keep my cart"],
      );
      return;
    }
    clarify(
      turn,
      (c.q === "dessert" || c.q === "desserts"
        ? "I couldn’t find an open, eligible dessert"
        : c.dishCategory
          ? `I couldn’t find an open, eligible ${categoryLabel[c.dishCategory]}`
          : "I couldn’t find an open, eligible match") +
        (c.spicy === true ? " with spice level 4 or 5" : "") +
        (cart.items.length ? " at your cart’s restaurant" : "") +
        (c.allergens?.length
          ? ". I kept your allergen exclusions"
          : ". I kept your filters") +
        ". Would you like to try a different dish?",
    );
    return;
  }
  turn.recommendations = state.options;
  turn.restaurants = available
    .filter((m) =>
      state.options.some((d) => d.restaurantId === m.restaurant.restaurantId),
    )
    .slice(0, 2)
    .map((m) => ({
      ...m.restaurant,
      priceBand: m.restaurant.priceBand as 1 | 2 | 3 | 4 | null,
    }));
  const best = state.options[0];
  turn.content =
    (approximate
      ? "Closest spelling match. Please check the dish name. "
      : "") +
    (c.sort === "cheap"
      ? "Lowest price"
      : c.sort === "fast"
        ? "Quickest estimate"
        : c.hottest
          ? "Highest spice level"
          : c.meal
            ? fit(best.name)
              ? "Meal suggestion"
              : "Open alternative for this meal"
            : "Highest rated match") +
    " · " +
    best.name +
    " at " +
    best.restaurantName +
    ", " +
    rupees(best.pricePaise) +
    ", about " +
    best.etaMinutes +
    " min." +
    (c.spicy === true ? " Spicy means level 4 or 5." : "") +
    " Check ingredient details with the restaurant.";
  if (elsewhere && cart.items.length)
    turn.content =
      "These options are for a new cart. Your current cart is unchanged. " +
      turn.content;
}
export async function explain(
  tools: Tools,
  state: State,
  p: Plan,
  turn: ChatTurn,
) {
  const options = candidates(
    state.options,
    p,
    state.options.find((d) => d.id === state.selected),
  );
  const chosen = options.length === 1 ? options[0] : undefined;
  if (
    chosen &&
    p.intent === "select" &&
    !p.directSelection &&
    conflicts(p, chosen.name)
  )
    return clarify(
      turn,
      "That position and description don’t match. Which displayed dish do you mean?",
    );
  if (!chosen?.restaurantId) {
    if (!options.length)
      return clarify(
        turn,
        "I can’t identify that recommendation. Which dish would you like to see?",
      );
    return askDishes(state, turn, p, options);
  }
  const m = await tools.call("menu", {
    restaurantId: chosen.restaurantId,
    ...rules(state.criteria),
  });
  const dish = m.items.find((d) => d.itemId === chosen.id);
  if (
    !dish?.eligible ||
    !m.restaurant.open ||
    !matchesTime(dish, state.criteria)
  )
    return clarify(
      turn,
      "That choice no longer matches. Would you like fresh options?",
    );
  state.selected = chosen.id;
  turn.recommendations = [card(m, dish)];
  const listed = dish.allergens?.map(canonical).join(", ") || "none listed";
  turn.content =
    dish.name +
    " · " +
    rupees(dish.pricePaise) +
    ", about " +
    dish.etaMinutes +
    " min for delivery, including " +
    dish.prepMinutes +
    " min prep + " +
    dish.travelMinutes +
    " min estimated travel. It matches your diet and budget filters. Allergens: " +
    listed +
    ". Please confirm ingredients and cross-contact with the restaurant.";
}
