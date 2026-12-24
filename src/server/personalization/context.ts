import { mealTerms } from "@/server/agent/search-language";
import type { Cart, Menu } from "@/lib/commerce";
import { normalize } from "@/lib/preferences";
import {
  MEAL_PERIOD_META,
  formatReorderBlockingReason,
} from "@/components/ordering/memory";
import type {
  DishRecommendation,
  FrequentDishMemory,
  FrequentRestaurantMemory,
  HistoricalOrderItem,
  MealPeriod,
  PersonalizationContext,
  PreviousOrderSummary,
  ReorderBlockingCode,
} from "@/components/ordering/types";
import { card, matchesTime } from "@/server/agent/discovery";
import type { Criteria } from "@/server/agent/session";
import type { pastKitchens } from "@/server/commerce/store";
import type { History } from "./history";

const zone = "Asia/Kolkata";
const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: zone,
  hour: "2-digit",
  hourCycle: "h23",
});
const dateLabel = new Intl.DateTimeFormat("en-IN", {
  timeZone: zone,
  dateStyle: "medium",
  timeStyle: "short",
});
export function mealPeriod(now: Date): MealPeriod {
  const h = Number(clock.format(now));
  if (h < 5 || h >= 23) return "late_night";
  if (h < 11) return "breakfast";
  if (h < 16) return "lunch";
  if (h < 19) return "evening_snacks";
  return "dinner";
}
export function recommendations(
  menus: Menu[],
  cart: Cart,
  c: Criteria,
  now: Date,
) {
  const remaining = Math.min(
    cart.remainingBudgetPaise ?? Infinity,
    (c.budgetPaise ?? Infinity) - cart.totalPaise,
  );
  const period = mealPeriod(now);
  const byId = new Map<string, { menu: Menu; dish: Menu["items"][number] }>();
  const candidates: DishRecommendation[] = [];
  for (const menu of menus)
    for (const dish of menu.items) {
      byId.set(dish.itemId, { menu, dish });
      const qty =
        cart.items.find((i) => i.itemId === dish.itemId)?.quantity ?? 0;
      if (
        !menu.restaurant.open ||
        !dish.eligible ||
        !dish.kind ||
        !dish.allergens ||
        !matchesTime(dish, c) ||
        dish.pricePaise > remaining ||
        cart.warnings.length ||
        qty >= 99 ||
        (cart.restaurantId &&
          cart.restaurantId !== menu.restaurant.restaurantId)
      )
        continue;
      candidates.push({ ...card(menu, dish), inCartQuantity: qty });
    }
  const fit = (d: DishRecommendation) => Number(mealTerms[period].test(d.name));
  candidates.sort(
    (a, b) =>
      fit(b) - fit(a) ||
      (b.rating ?? 0) - (a.rating ?? 0) ||
      (a.etaMinutes ?? 0) - (b.etaMinutes ?? 0) ||
      a.pricePaise - b.pricePaise ||
      a.id.localeCompare(b.id),
  );
  const timeOfDay = {
    period,
    periodLabel: MEAL_PERIOD_META[period].istLabel,
    basisLabel:
      "Open now and within your remaining budget. Meal matches come first, then menu ratings.",
    dishes: candidates.slice(0, 4),
  };
  return { byId, candidates, timeOfDay, remaining, cart };
}

type Catalog = ReturnType<typeof recommendations>;
type Missing = Awaited<ReturnType<typeof pastKitchens>>;
export function personalize(
  history: History,
  catalog: Catalog,
  missing: Missing = [],
  city?: string,
): PersonalizationContext {
  const { byId, candidates, timeOfDay, remaining, cart } = catalog;
  const result: PersonalizationContext = {
    enabled: history.enabled,
    canTogglePersonalization: true,
    explanation:
      "Based on your last 20 delivered orders or fewer. Current preferences and prices apply.",
    completedOrderCount: history.enabled ? history.count : 0,
    recentOrders: [],
    frequentDishes: [],
    frequentRestaurants: [],
    timeOfDay,
  };
  if (!history.enabled) return result;
  const dishes = new Map<string, FrequentDishMemory>();
  const kitchens = new Map<string, FrequentRestaurantMemory>();
  const usable = new Set(candidates.map((d) => d.id));
  const previous = new Map(missing.map((m) => [m.id, m]));
  for (const o of history.orders) {
    const completedAtIso = o.order_status_history[0].recorded_at;
    const completedLabel = dateLabel.format(new Date(completedAtIso)) + " IST";
    const first = o.order_items[0].item_id;
    const venue = byId.get(first)?.menu.restaurant;
    const other = previous.get(first);
    const restaurantId = venue?.restaurantId ?? other?.restaurant_id ?? "";
    const restaurantName =
      venue?.name ?? other?.restaurants.name ?? "Previous restaurant";
    const cuisine = venue?.cuisine ?? other?.restaurants.cuisine;
    const restaurantOpen = venue?.open ?? false;
    const shop = { restaurantId, restaurantName, restaurantOpen, cuisine };
    const conflict = !!cart.restaurantId && cart.restaurantId !== restaurantId;
    const items: HistoricalOrderItem[] = o.order_items.map((line) => {
      const itemId = line.item_id;
      const entry = byId.get(itemId),
        d = entry?.dish;
      const last = previous.get(itemId);
      const reasons = new Set<ReorderBlockingCode>();
      if (!d)
        reasons.add(
          last && city && normalize(last.restaurants.city) !== normalize(city)
            ? "outside_city"
            : "unavailable",
        );
      else {
        for (const reason of d.reasons)
          if (reason !== "price_changed") reasons.add(reason);
        if (!d.kind || !d.allergens) reasons.add("unknown_safety");
        if (!entry?.menu.restaurant.open) reasons.add("closed");
      }
      const blocked = [...reasons].map(formatReorderBlockingReason);
      if (conflict)
        blocked.push(
          "Your cart belongs to another restaurant. It will stay unchanged.",
        );
      if (cart.warnings.length)
        blocked.push("Resolve the current cart warnings first.");
      if (d && entry?.menu.restaurant.restaurantId !== restaurantId)
        blocked.push("This dish has changed kitchens.");
      if (d && !usable.has(itemId) && !blocked.length)
        blocked.push(
          d.pricePaise > remaining
            ? "Not enough budget left in your cart."
            : "Outside your current filters or quantity limit.",
        );
      const price = d?.pricePaise ?? null;
      const common = {
        itemId,
        dishName: line.name,
        previousUnitPaise: line.unit_paise,
        currentUnitPaise: price,
        priceChanged: price !== null && price !== line.unit_paise,
        kind: d?.kind ?? null,
        jain: d?.jain,
        allergens: d?.allergens,
        currentlyAvailable: !!d && restaurantOpen,
      };
      const frequent = dishes.get(itemId);
      if (frequent) frequent.orderCount++;
      else
        dishes.set(itemId, {
          ...common,
          ...shop,
          orderCount: 1,
          spiceLevel: d?.spiceLevel as FrequentDishMemory["spiceLevel"],
          lastOrderedLabel: completedLabel,
          currentlyEligible: !blocked.length,
          blockingCodes: [...reasons],
          eligibilityReasons: [...blocked],
          basisLabel: "Counted once per delivered order.",
        });
      if (d && !blocked.length && d.pricePaise * line.quantity > remaining) {
        reasons.add("budget");
        blocked.push("The previous quantity exceeds your remaining budget.");
      }
      if (
        (cart.items.find((i) => i.itemId === itemId)?.quantity ?? 0) +
          line.quantity >
        99
      )
        blocked.push("The previous quantity would exceed the cart limit.");
      return {
        ...common,
        previousQuantity: line.quantity,
        currentlyEligible: !blocked.length,
        blockingCodes: [...reasons],
        eligibilityReasons: blocked,
      };
    });
    if (restaurantId && cuisine) {
      const kitchen = kitchens.get(restaurantId);
      if (kitchen) kitchen.orderCount++;
      else
        kitchens.set(restaurantId, {
          ...shop,
          cuisine,
          orderCount: 1,
          eligibleDishCount: candidates.filter(
            (d) => d.restaurantId === restaurantId,
          ).length,
          basisLabel: "From delivered orders.",
        });
    }
    const eligible = items.filter((i) => i.currentlyEligible);
    const total = eligible.reduce(
      (n, i) => n + i.previousQuantity * i.currentUnitPaise!,
      0,
    );
    const over = total > remaining;
    const reorderStatus = !eligible.length
      ? "unavailable"
      : over || eligible.length < items.length
        ? "partially_eligible"
        : eligible.some((i) => i.priceChanged)
          ? "eligible_price_changed"
          : "eligible";
    const order: PreviousOrderSummary = {
      ...shop,
      items,
      completedAtIso,
      completedLabel,
      orderId: o.id,
      previousTotalPaise: o.total_paise,
      currentTotalPaise: over ? null : total || null,
      reorderStatus,
      statusReasons: over
        ? [
            "The combined cost exceeds your remaining budget. Review individual dishes.",
          ]
        : [],
      basisLabel: "Delivered order. Review current prices before adding.",
    };
    result.recentOrders.push(order);
  }
  const frequent = <T extends { orderCount: number }>(
    entries: Map<string, T>,
  ) =>
    [...entries.values()]
      .filter((x) => x.orderCount >= 2)
      .sort((a, b) => b.orderCount - a.orderCount)
      .slice(0, 4);
  result.frequentDishes = frequent(dishes);
  result.frequentRestaurants = frequent(kitchens);
  return result;
}
