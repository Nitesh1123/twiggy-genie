import { rupees } from "@/lib/preferences";
import type {
  Cart,
  Code,
  Failure,
  Menu,
  Order,
  Preview,
  Search,
} from "@/lib/commerce";
import { formatAllergenLabel, formatCommerceReason } from "./indicators";
import type {
  CartViewModel,
  DeliverySummary,
  DishKind,
  DishRecommendation,
  FeedbackAction,
  FeedbackScope,
  OrderPreviewSummary,
  OrderTrackingData,
  PriceBand,
  RestaurantSummary,
  SpiceLevel,
  ToolStepStatus,
  ToolTraceStep,
  WorkspaceBanner,
} from "./types";

const SENSITIVE_PARAM_PATTERN =
  /token|secret|password|auth|cookie|confirmation|key|prompt|credential|bearer/i;

export type ToolActivityCategory =
  | "search"
  | "menu"
  | "preferences"
  | "cart"
  | "confirmation"
  | "tracking"
  | "other";

const toolActivityLabels: Record<
  string,
  { running: string; completed: string; failed: string }
> = {
  search_restaurants: {
    running: "Searching restaurants",
    completed: "Searched restaurants",
    failed: "Couldn’t search restaurants",
  },
  get_menu: {
    running: "Checking menu availability",
    completed: "Checked menu availability",
    failed: "Couldn’t check menu availability",
  },
  add_to_cart: {
    running: "Updating your cart",
    completed: "Updated your cart",
    failed: "Couldn’t update your cart",
  },
  view_cart: {
    running: "Reviewing your cart",
    completed: "Reviewed your cart",
    failed: "Couldn’t review your cart",
  },
  preview_order: {
    running: "Preparing order confirmation",
    completed: "Prepared order confirmation",
    failed: "Couldn’t prepare confirmation",
  },
  place_order: {
    running: "Placing confirmed order",
    completed: "Placed your order",
    failed: "Order placement was not completed",
  },
  track_order: {
    running: "Tracking live order",
    completed: "Checked live order status",
    failed: "Couldn’t refresh order status",
  },
  cancel_order: {
    running: "Requesting order cancellation",
    completed: "Updated order cancellation",
    failed: "Couldn’t cancel order",
  },
};

const TOOL_SUMMARY_PRIORITY: Record<string, number> = {
  place_order: 8,
  preview_order: 7,
  cancel_order: 7,
  add_to_cart: 6,
  track_order: 5,
  search_restaurants: 4,
  view_cart: 3,
  get_menu: 2,
};

export function getToolActivityCategory(
  toolName: string,
): ToolActivityCategory {
  if (toolName === "search_restaurants") return "search";
  if (toolName === "get_menu") return "menu";
  if (/pref|profile|diet|allergen|filter/i.test(toolName)) return "preferences";
  if (toolName === "add_to_cart" || toolName === "view_cart") return "cart";
  if (
    toolName === "preview_order" ||
    toolName === "place_order" ||
    toolName === "cancel_order"
  ) {
    return "confirmation";
  }
  if (toolName === "track_order") return "tracking";
  return "other";
}

/**
 * Selects the most informative step for the collapsed GenieSteps headline so
 * trailing background snapshot calls (such as `get_menu` after `add_to_cart`
 * or `preview_order`) never hide the primary customer-facing action.
 */
export function pickPrimaryToolStep(steps: ToolTraceStep[]): ToolTraceStep {
  const live = steps.find(
    (s) => s.status === "running" || s.status === "retrying",
  );
  if (live) return live;

  const issue = steps.find(
    (s) =>
      s.status === "failed" ||
      s.status === "interrupted" ||
      s.status === "blocked",
  );
  if (issue) return issue;

  let best = steps[steps.length - 1];
  let bestScore = TOOL_SUMMARY_PRIORITY[best.toolName] ?? 1;
  for (const step of steps) {
    const score = TOOL_SUMMARY_PRIORITY[step.toolName] ?? 1;
    if (score >= bestScore) {
      best = step;
      bestScore = score;
    }
  }
  return best;
}

export function formatToolActivityLabel(
  toolName: string,
  status: ToolStepStatus,
  explicitLabel?: string,
) {
  if (explicitLabel) return explicitLabel;
  const entry = toolActivityLabels[toolName];
  if (!entry) {
    const readable = toolName.replace(/_/g, " ");
    if (status === "running") return `Running ${readable}`;
    if (status === "retrying") return `Retrying ${readable}`;
    if (status === "interrupted") return `Interrupted ${readable}`;
    if (status === "failed" || status === "blocked")
      return `Stopped during ${readable}`;
    return `Completed ${readable}`;
  }
  if (status === "running") return entry.running;
  if (status === "retrying") return `Retrying: ${entry.running.toLowerCase()}`;
  if (status === "interrupted")
    return `Interrupted: ${entry.running.toLowerCase()}`;
  if (status === "failed" || status === "blocked") return entry.failed;
  return entry.completed;
}

export function sanitizeToolParameters(
  params?: Record<string, string | number | boolean>,
): Record<string, string | number | boolean> {
  if (!params) return {};
  const clean: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(params)) {
    if (SENSITIVE_PARAM_PATTERN.test(key)) continue;
    clean[key] = value;
  }
  return clean;
}

function toPriceBand(value: number | null | undefined): PriceBand | null {
  if (value === 1 || value === 2 || value === 3 || value === 4) return value;
  return null;
}

function toSpiceLevel(value: number | null | undefined): SpiceLevel {
  if (value === 1 || value === 2 || value === 3 || value === 4 || value === 5) {
    return value;
  }
  return null;
}

export function formatOrderTimestamp(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * Adapts Codex's authoritative Search restaurant record into RestaurantSummary.
 * Raw restaurant descriptions are never part of the commerce contract or UI.
 */
export function adaptRestaurantSummary(
  r: Search["restaurants"][number],
  city?: string,
): RestaurantSummary {
  return {
    restaurantId: r.restaurantId,
    name: r.name,
    cuisine: r.cuisine,
    city,
    rating: r.rating,
    priceBand: toPriceBand(r.priceBand),
    open: r.open,
    eligibleCount: r.eligibleCount,
    prepMinutes: r.prepMinutes,
    travelMinutes: r.travelMinutes,
    etaMinutes: r.etaMinutes,
    distanceKm: r.distanceKm,
    estimatedDistance: r.estimatedDistance,
  };
}

/**
 * Adapts Codex's authoritative Menu dish record into DishRecommendation.
 * Never fabricates missing spice levels, ratings, or allergy guarantees.
 */
export function adaptMenuDish(
  d: Menu["items"][number],
  restaurant: Menu["restaurant"],
  options?: {
    inCartQuantity?: number;
    avoidAllergens?: string[];
  },
): DishRecommendation {
  const exclusions = d.reasons.map(formatCommerceReason);
  const matches: string[] = [];

  if (d.eligible) {
    if (d.kind === "veg") matches.push("Vegetarian");
    else if (d.kind === "egg") matches.push("Contains egg · fits preference");
    else if (d.kind === "meat") matches.push("Non-veg · fits preference");

    if (options?.avoidAllergens && options.avoidAllergens.length > 0) {
      const formatted = options.avoidAllergens
        .slice(0, 2)
        .map(formatAllergenLabel)
        .join(", ");
      const suffix =
        options.avoidAllergens.length > 2
          ? ` +${options.avoidAllergens.length - 2}`
          : "";
      matches.push(`No ${formatted.toLowerCase()}${suffix} listed`);
    }
    matches.push("Within active budget");
  }

  return {
    id: d.itemId,
    name: d.name,
    restaurantId: restaurant.restaurantId,
    restaurantName: restaurant.name,
    pricePaise: d.pricePaise,
    kind: d.kind,
    jain: d.jain,
    spiceLevel: toSpiceLevel(d.spiceLevel),
    rating: d.rating,
    priceBand: toPriceBand(restaurant.priceBand),
    allergens: d.allergens,
    eligible: d.eligible,
    matches,
    exclusions,
    etaMinutes: d.etaMinutes,
    prepMinutes: d.prepMinutes,
    travelMinutes: d.travelMinutes,
    distanceKm: d.distanceKm,
    estimatedDistance: d.estimatedDistance,
    inCartQuantity: options?.inCartQuantity ?? 0,
    isRestaurantOpen: restaurant.open,
  };
}

function formatAllergensNote(note?: string) {
  const trimmed = note?.trim();
  if (!trimmed) return undefined;
  if (/^(no |lists\b|contains\b)/i.test(trimmed)) return trimmed;
  return trimmed
    .split(",")
    .map((part) => formatAllergenLabel(part.trim()))
    .filter(Boolean)
    .join(", ");
}

/**
 * Adapts Codex's authoritative Cart response while preserving backend totalPaise.
 */
export function adaptCart(
  cart: Cart,
  options?: {
    restaurantName?: string;
    restaurantOpen?: boolean;
    itemMeta?: Record<
      string,
      {
        kind?: DishKind;
        jain?: boolean | null;
        allergensNote?: string;
        substitutedFrom?: string;
      }
    >;
  },
): CartViewModel {
  return {
    revision: cart.revision,
    restaurantId: cart.restaurantId,
    restaurantName: options?.restaurantName,
    restaurantOpen: options?.restaurantOpen,
    items: cart.items.map((line) => {
      const meta = options?.itemMeta?.[line.itemId];
      return {
        itemId: line.itemId,
        dishId: line.itemId,
        name: line.name,
        kind: meta?.kind,
        jain: meta?.jain,
        unitPricePaise: line.unitPaise,
        quantity: line.quantity,
        allergensNote: formatAllergensNote(meta?.allergensNote),
        substitutedFrom: meta?.substitutedFrom,
      };
    }),
    totalPaise: cart.totalPaise,
    warnings: cart.warnings.map(formatCommerceReason),
    warningCodes: cart.warnings,
  };
}

/**
 * Adapts Codex's authoritative Preview response into OrderPreviewSummary.
 */
export function adaptOrderPreview(
  preview: Preview,
  options: {
    restaurantName: string;
    budgetPaise?: number;
    etaMinutes?: number;
    delivery?: DeliverySummary;
  },
): OrderPreviewSummary {
  return {
    confirmationId: preview.confirmationId,
    revision: preview.cart.revision,
    restaurantName: options.restaurantName,
    items: preview.cart.items.map((line) => ({
      itemId: line.itemId,
      dishId: line.itemId,
      name: line.name,
      unitPricePaise: line.unitPaise,
      quantity: line.quantity,
    })),
    totalPaise: preview.cart.totalPaise,
    budgetPaise: options.budgetPaise,
    etaMinutes: options.etaMinutes,
    expiresAtIso: preview.expiresAt,
    requiresHighValueConfirmation: preview.requiresExtraApproval,
    warnings: preview.cart.warnings.map(formatCommerceReason),
    delivery: options.delivery,
  };
}

/**
 * Adapts Codex's authoritative Order response into OrderTrackingData.
 */
export function adaptOrderTracking(
  order: Order,
  options: {
    restaurantName: string;
    etaMinutes?: number;
    connectionState?: OrderTrackingData["connectionState"];
    lastSyncedLabel?: string;
  },
): OrderTrackingData {
  return {
    orderId: order.orderId,
    restaurantName: options.restaurantName,
    currentStatus: order.status,
    totalPaise: order.totalPaise,
    etaMinutes: options.etaMinutes,
    events: order.history.map((entry) => ({
      status: entry.status,
      timestamp: formatOrderTimestamp(entry.at),
    })),
    canCancel: order.status === "PLACED" || order.status === "ACCEPTED",
    connectionState: options.connectionState,
    lastSyncedLabel: options.lastSyncedLabel,
  };
}

export interface StructuredFailureDetail {
  code: Code | string;
  message?: string;
  detail?: string;
  scope?: FeedbackScope;
  overBudgetPaise?: number;
  attemptedTotalPaise?: number;
  currentTotalPaise?: number;
  budgetPaise?: number;
}

const CART_SCOPED_CODES = new Set([
  "budget",
  "closed",
  "diet",
  "allergen",
  "unknown_safety",
  "outside_city",
  "price_changed",
  "mixed_restaurants",
  "quantity_limit",
  "stale_cart",
  "stale_choice",
  "empty_cart",
  "constraints_changed",
  "confirmation_invalid",
  "confirmation_expired",
  "confirmation_used",
  "extra_approval_required",
  "preview_changed",
]);

export function isCartScopedBanner(banner?: WorkspaceBanner | null): boolean {
  if (!banner) return false;
  if (banner.scope === "cart" || banner.scope === "checkout") return true;
  if (banner.scope === "workspace" || banner.scope === "order") return false;
  if (
    banner.kind === "session_expired" ||
    banner.kind === "provider_error" ||
    banner.kind === "network_offline"
  ) {
    return false;
  }
  if (banner.code) return CART_SCOPED_CODES.has(banner.code);
  return /budget|preview|filters|restaurant is currently closed|order summary expired/i.test(
    `${banner.title} ${banner.message}`,
  );
}

/**
 * Translates Codex's typed API & domain failure codes into persistent,
 * actionable workspace/cart feedback using only authoritative server values.
 */
export function adaptWorkspaceFailure(
  failure:
    Failure | { error: StructuredFailureDetail } | StructuredFailureDetail,
): WorkspaceBanner {
  const err =
    "error" in failure ? (failure.error as StructuredFailureDetail) : failure;
  const code = err.code;

  if (code === "unauthorized") {
    return {
      kind: "session_expired",
      code,
      scope: "workspace",
      title: "Your session expired",
      message:
        err.message ??
        "Sign in again to continue ordering and keep your cart synced securely.",
      actionLabel: "Sign in",
      actionHref: "/login",
      actions: [{ id: "sign_in", label: "Sign in", href: "/login" }],
    };
  }

  if (code === "network_offline") {
    return {
      kind: "network_offline",
      code,
      scope: "workspace",
      title: "Connection lost",
      message:
        err.message ??
        "Check your internet connection and try again. Your saved preferences and cart are safe on the server.",
      canRetry: true,
      actions: [{ id: "retry", label: "Try again" }],
    };
  }

  if (code === "interrupted") {
    return {
      kind: "provider_error",
      code,
      scope: "workspace",
      title: "Response stopped before finishing",
      message:
        err.message ??
        "The stream was interrupted. Check your latest cart and order status before trying again.",
      canRetry: true,
      actions: [
        { id: "refresh_cart", label: "Refresh state" },
        { id: "retry", label: "Try again" },
      ],
    };
  }

  if (
    code === "unavailable" ||
    code === "ai_unavailable" ||
    code === "provider_timeout"
  ) {
    return {
      kind: "provider_error",
      code,
      scope: "workspace",
      title: "Genie is temporarily unavailable",
      message:
        err.message ??
        "We couldn’t reach the ordering service right now. Your saved preferences and cart are safe.",
      canRetry: true,
      actions: [{ id: "retry", label: "Try again" }],
    };
  }

  if (code === "budget") {
    const computedOver =
      err.overBudgetPaise ??
      (err.attemptedTotalPaise !== undefined && err.budgetPaise !== undefined
        ? Math.max(0, err.attemptedTotalPaise - err.budgetPaise)
        : undefined);
    const primary =
      err.message ??
      (computedOver && computedOver > 0
        ? err.budgetPaise !== undefined
          ? `That’s ${rupees(computedOver)} over your ${rupees(err.budgetPaise)} budget.`
          : `That’s ${rupees(computedOver)} over your budget.`
        : err.budgetPaise !== undefined
          ? `That change would exceed your ${rupees(err.budgetPaise)} budget.`
          : "That change exceeds your active budget.");
    const alreadyMentionsCart =
      Boolean(err.message) &&
      err.currentTotalPaise !== undefined &&
      err.message!.includes(rupees(err.currentTotalPaise));
    const detail =
      err.detail ??
      (!alreadyMentionsCart && err.currentTotalPaise !== undefined
        ? `Your cart is still ${rupees(err.currentTotalPaise)}.`
        : undefined);
    return {
      kind: "warning",
      code,
      scope: "cart",
      title: "Over your active budget",
      message: primary,
      detail,
      overBudgetPaise: computedOver,
      currentTotalPaise: err.currentTotalPaise,
      budgetPaise: err.budgetPaise,
      actions: [
        { id: "edit_budget", label: "Edit budget" },
        { id: "keep_cart", label: "Keep current cart" },
      ],
    };
  }

  if (code === "constraints_changed") {
    return {
      kind: "warning",
      code,
      scope: "checkout",
      title: "Cart doesn’t match your active filters",
      message:
        err.message ??
        "Checkout is paused because an item in your cart no longer fits your updated preferences or chat filters (such as diet, allergens, spice level, or budget).",
      detail:
        err.detail ??
        "Adjust your cart, clear conflicting filters with a fresh search, or review your saved preferences.",
      canRetry: false,
      actions: [
        {
          id: "fresh_search",
          label: "Find matching dishes",
          prompt: "Show dishes that match my saved preferences",
        },
        { id: "edit_preferences", label: "Review preferences" },
        { id: "refresh_cart", label: "Refresh cart" },
      ],
    };
  }

  if (code === "closed") {
    return {
      kind: "warning",
      code,
      scope: "cart",
      title: "Restaurant is closed",
      message:
        err.message ??
        "This restaurant is closed right now and cannot accept new orders.",
      detail:
        err.detail ?? "Try searching for open kitchens delivering right now.",
      actions: [
        {
          id: "fresh_search",
          label: "Find open kitchens",
          prompt: "Show open restaurants right now",
        },
        { id: "refresh_cart", label: "Refresh cart" },
      ],
    };
  }

  if (code === "confirmation_expired") {
    return {
      kind: "warning",
      code,
      scope: "checkout",
      title: "Order summary expired",
      message:
        err.message ??
        "Order previews expire after 5 minutes so totals and kitchen status stay accurate.",
      detail: err.detail ?? "Generate a fresh order summary before approving.",
      actions: [{ id: "refresh_preview", label: "Refresh order summary" }],
    };
  }

  if (
    code === "stale_cart" ||
    code === "preview_changed" ||
    code === "price_changed"
  ) {
    return {
      kind: "warning",
      code,
      scope: "checkout",
      title: "Cart or menu updated",
      message:
        err.message ??
        `${formatCommerceReason(code)}. Refresh to verify your latest total before continuing.`,
      canRetry: true,
      actions: [{ id: "refresh_cart", label: "Refresh cart" }],
    };
  }

  if (code === "empty_cart") {
    return {
      kind: "warning",
      code,
      scope: "cart",
      title: "Your cart is empty",
      message:
        err.message ??
        "Add at least one matching dish before reviewing or placing an order.",
      actions: [
        {
          id: "fresh_search",
          label: "Browse dishes",
          prompt: "What is the cheapest suitable option?",
        },
      ],
    };
  }

  if (code === "stale_choice") {
    return {
      kind: "warning",
      code,
      scope: "cart",
      title: "Earlier option expired",
      message:
        err.message ??
        "Those options are from an earlier step. Search again to view current options before adding.",
      detail: err.detail ?? "Your cart was not changed.",
      actions: [
        {
          id: "fresh_search",
          label: "Find matching dishes",
          prompt: "Show dishes that match my saved preferences",
        },
        { id: "refresh_cart", label: "Refresh cart" },
      ],
    };
  }

  if (code === "not_found") {
    return {
      kind: "warning",
      code,
      scope: "order",
      title: "No active order or item found",
      message:
        err.message ??
        "You don’t have a placed order to track or cancel yet, or that dish is no longer available.",
      actions: [{ id: "refresh_cart", label: "Refresh state" }],
    };
  }

  if (code === "diet" || code === "allergen" || code === "unknown_safety") {
    return {
      kind: "warning",
      code,
      scope: "cart",
      title: "Blocked by your dietary safety rules",
      message: err.message ?? `${formatCommerceReason(code)}.`,
      detail: err.detail ?? "Your cart was not changed.",
      actions: [
        { id: "edit_preferences", label: "Review preferences" },
        { id: "dismiss", label: "Dismiss" },
      ],
    };
  }

  if (code === "mixed_restaurants" || code === "quantity_limit") {
    return {
      kind: "warning",
      code,
      scope: "cart",
      title:
        code === "mixed_restaurants"
          ? "One restaurant per cart"
          : "Quantity limit reached",
      message: err.message ?? `${formatCommerceReason(code)}.`,
      detail: err.detail ?? "Your cart was not changed.",
      actions: [{ id: "keep_cart", label: "Keep current cart" }],
    };
  }

  if (code === "too_late") {
    return {
      kind: "warning",
      code,
      scope: "order",
      title: "Order can no longer be cancelled",
      message: err.message ?? `${formatCommerceReason(code)}.`,
      actions: [{ id: "refresh_cart", label: "Refresh status" }],
    };
  }

  const fallbackActions: FeedbackAction[] = [
    { id: "refresh_cart", label: "Refresh state" },
    { id: "dismiss", label: "Dismiss" },
  ];

  return {
    kind: "warning",
    code,
    scope: err.scope ?? "workspace",
    title: "Action could not be completed",
    message: err.message ?? `${formatCommerceReason(code)}.`,
    detail: err.detail,
    canRetry: code === "duplicate" || code === "busy",
    actions: fallbackActions,
  };
}
