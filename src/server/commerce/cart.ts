import { type Cart, type Input, outputs } from "@/lib/commerce";
import { check, tighten, restrictions } from "./catalog";
import { reject, rpc, type State } from "./store";

type Mutation = "add" | "update" | "remove" | "substitute";
export function basket(
  s: State,
  lines = s.lines,
  constraints = s.constraints,
): Cart {
  const warnings = new Set<Cart["warnings"][number]>();
  let restaurantId: string | null = null,
    totalPaise = 0;
  const items = lines.map(({ item_id, quantity, quoted_paise }) => {
    const d = s.dishes.find((m) => m.id === item_id);
    if (!d) return reject("not_found");
    const r = s.places.find((p) => p.id === d.restaurant_id);
    if (!r) return reject("not_found");
    if (restaurantId && restaurantId !== r.id) reject("mixed_restaurants");
    restaurantId = r.id;
    for (const w of check(s, r, d, constraints)) warnings.add(w);
    if (quoted_paise !== d.price_paise) warnings.add("price_changed");
    totalPaise += d.price_paise * quantity;
    return { itemId: d.id, name: d.name, unitPaise: d.price_paise, quantity };
  });
  const budget = restrictions(s, constraints).budgetPaise ?? 0;
  if (totalPaise > budget) warnings.add("budget");
  return outputs.view.parse({
    revision: s.revision,
    items,
    restaurantId,
    totalPaise,
    warnings: [...warnings],
    remainingBudgetPaise: Math.max(0, budget - totalPaise),
    constraints,
  });
}

// The RPC rechecks the exact row versions evaluated here under database locks.
export function guard(s: State, cart: Cart) {
  return {
    revision: s.revision,
    profile: s.profile.updated_at,
    restaurant: s.places.find((p) => p.id === cart.restaurantId)?.updated_at,
    items: cart.items
      .map((i) => ({
        id: i.itemId,
        version: s.dishes.find((d) => d.id === i.itemId)?.updated_at,
        qty: i.quantity,
        price: i.unitPaise,
      }))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
  };
}
export async function change(
  uid: string,
  s: State,
  op: Mutation,
  f: Input<Mutation>,
) {
  if (s.revision !== f.revision) reject("stale_cart");
  const lines = s.lines.map((l) => ({ ...l }));
  const index = lines.findIndex((l) => l.item_id === f.itemId);
  if (index < 0 && op !== "add") reject("not_found");
  const old = lines[index];
  if (op === "remove" && "clearAll" in f && f.clearAll) lines.length = 0;
  else if (op === "remove" || op === "substitute") lines.splice(index, 1);
  if (op !== "remove") {
    const id = "replacementId" in f ? f.replacementId : f.itemId;
    const dish = s.dishes.find((d) => d.id === id);
    if (!dish) return reject("not_found");
    const current = lines.find((l) => l.item_id === id);
    const qty =
      ("quantity" in f ? f.quantity : old.quantity) +
      (op === "update" ? 0 : (current?.quantity ?? 0));
    if (qty > 99) reject("quantity_limit");
    if (current) {
      if (current.quoted_paise !== dish.price_paise) reject("price_changed");
      current.quantity = qty;
    } else
      lines.push({
        item_id: id,
        quantity: qty,
        quoted_paise: dish.price_paise,
      });
  }
  const constraints = !lines.length
    ? {}
    : op === "remove"
      ? s.constraints
      : tighten(s.constraints, f as Cart["constraints"]);
  if ((constraints.allergens?.length ?? 0) > 32) reject("invalid_input");
  const cart = basket(s, lines, constraints);
  // A user must be able to discard a line even if another one became unavailable.
  if (op !== "remove" && cart.warnings.length) reject(cart.warnings[0]);
  await rpc("commerce_cart", {
    uid,
    expected: guard(s, cart),
    rules: constraints,
    removal: op === "remove",
  });
  return { ...cart, revision: s.revision + 1 };
}
