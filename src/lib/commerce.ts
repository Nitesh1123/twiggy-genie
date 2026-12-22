import { z } from "zod";
import { dietSchema } from "./preferences";

const id = z.string().trim().min(1).max(200);
const money = z.int().positive().max(1_000_000_000);
const revision = z.int().nonnegative();
const quantity = z.int().min(1).max(99);
const location = {
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
};
const constraints = {
  diet: dietSchema.optional(),
  allergens: z.array(z.string().trim().min(1).max(64)).max(32).optional(),
  budgetPaise: money.optional(),
};
const filters = {
  ...constraints,
  q: id.optional(),
  maxPricePaise: money.optional(),
  destination: z.strictObject(location).optional(),
  eligibleOnly: z.boolean().optional(),
};
const change = { revision, itemId: id, ...constraints };
const orderId = z.uuid();
export const inputs = {
  search: z.strictObject({
    ...filters,
    includeMenu: z.boolean().optional(),
    cuisine: id.optional(),
    minRating: z.number().min(0).max(5).optional(),
    openOnly: z.boolean().optional(),
  }),
  menu: z.strictObject({ ...filters, restaurantId: id }),
  view: z.strictObject({}),
  add: z.strictObject({ ...change, quantity }),
  update: z.strictObject({ ...change, quantity }),
  remove: z.strictObject({
    revision,
    itemId: id,
    clearAll: z.literal(true).optional(),
  }),
  substitute: z.strictObject({ ...change, replacementId: id }),
  preview: z.strictObject({ revision, ...constraints }),
  place: z.strictObject({
    confirmationId: z.uuid(),
    confirmed: z.literal(true),
    extraApproved: z.boolean().optional(),
  }),
  track: z.strictObject({ orderId }),
  cancel: z.strictObject({ orderId }),
};
export const reasons = z.enum([
  "closed",
  "outside_city",
  "diet",
  "allergen",
  "unknown_safety",
  "budget",
  "price_changed",
]);
export const codes = z.enum([
  ...reasons.options,
  "invalid_input",
  "unauthorized",
  "forbidden",
  "not_found",
  "profile_required",
  "mixed_restaurants",
  "quantity_limit",
  "stale_cart",
  "empty_cart",
  "confirmation_invalid",
  "confirmation_expired",
  "confirmation_used",
  "extra_approval_required",
  "preview_changed",
  "too_late",
  "unavailable",
]);
const eta = {
  prepMinutes: z.int().positive(),
  travelMinutes: z.int().nonnegative(),
  etaMinutes: z.int().positive(),
  distanceKm: z.number().nonnegative(),
  estimatedDistance: z.boolean(),
};
const restaurant = z.object({
  restaurantId: id,
  name: id,
  cuisine: id,
  priceBand: z.int().min(1).max(4).nullable(),
  rating: z.number().nullable(),
  open: z.boolean(),
  eligibleCount: z.int().nonnegative(),
  ...eta,
});
const dish = z.object({
  itemId: id,
  name: id,
  pricePaise: money,
  kind: z.enum(["veg", "egg", "meat"]).nullable(),
  jain: z.boolean().nullable(),
  spiceLevel: z.int().min(1).max(5).nullable(),
  rating: z.number().min(0).max(5).nullable(),
  allergens: z.array(z.string()).nullable(),
  eligible: z.boolean(),
  reasons: z.array(reasons),
  ...eta,
});
const line = z.object({ itemId: id, name: id, unitPaise: money, quantity });
const cart = z.object({
  revision,
  restaurantId: id.nullable(),
  items: z.array(line),
  totalPaise: z.int().nonnegative(),
  warnings: z.array(reasons),
  constraints: z.object(constraints),
  remainingBudgetPaise: z.int().nonnegative().optional(),
});
const preview = z.object({
  cart,
  confirmationId: z.uuid(),
  expiresAt: z.iso.datetime({ offset: true }),
  requiresExtraApproval: z.boolean(),
});
const status = z.enum([
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
]);
const order = z.object({
  orderId,
  status,
  totalPaise: money,
  items: z.array(line),
  history: z.array(z.object({ status, at: z.iso.datetime({ offset: true }) })),
});
export const outputs = {
  search: z.object({
    restaurants: z.array(restaurant),
    menus: z.array(z.object({ restaurant, items: z.array(dish) })).optional(),
  }),
  menu: z.object({ restaurant, items: z.array(dish) }),
  view: cart,
  add: cart,
  update: cart,
  remove: cart,
  substitute: cart,
  preview,
  place: order,
  track: order,
  cancel: order,
};
export type Operation = keyof typeof inputs;
export type Input<K extends Operation> = z.infer<(typeof inputs)[K]>;
export type Output<K extends Operation> = z.infer<(typeof outputs)[K]>;
export type Code = z.infer<typeof codes>;
export type Cart = Output<"view">;
export type Order = Output<"track">;
export type Preview = Output<"preview">;
export type Menu = Output<"menu">;
export type Search = Output<"search">;
export type Failure = { error: { code: Code } };
