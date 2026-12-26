import type { Code } from "@/lib/commerce";
import type { Diet } from "@/lib/preferences";

export const OFFICIAL_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export type OfficialCity = (typeof OFFICIAL_CITIES)[number];

/**
 * Canonical keys in src/lib/preferences.ts corresponding to the 7 official
 * v1 catalogue allergens (dairy, gluten, soy, peanut, tree_nut, egg, shellfish).
 */
export const OFFICIAL_ALLERGEN_CANONICAL_KEYS = [
  "peanuts",
  "milk",
  "eggs",
  "gluten",
  "soy",
  "tree nuts",
  "shellfish",
] as const;

export type DishKind = "veg" | "egg" | "meat" | "nonveg" | null;
export type SpiceLevel = 1 | 2 | 3 | 4 | 5 | null;
export type PriceBand = 1 | 2 | 3 | 4;

export interface ActivePreferenceSummary {
  city: string;
  address?: string;
  diet: Diet;
  allergens: string[];
  budgetRupees: number;
  accountMode: "guest" | "account";
}

/**
 * Optional server-authoritative budget scope distinguishing the saved profile
 * budget from a narrower conversational spending limit when both are active.
 */
export interface ActiveBudgetScope {
  /** Saved profile/account budget in integer paise. */
  profileBudgetPaise: number;
  /** Optional more restrictive conversational spending limit in integer paise. */
  conversationLimitPaise?: number | null;
  /** Optional active per-dish ceiling in integer paise. */
  itemLimitPaise?: number | null;
  /** Server-authoritative remaining allowance in integer paise. */
  remainingAllowancePaise?: number | null;
  /** Optional short label explaining the narrower limit (e.g. "Chat limit"). */
  limitSourceLabel?: string;
}

export interface DeliverySummary {
  city: string;
  address?: string;
}

export interface RestaurantSummary {
  restaurantId: string;
  name: string;
  cuisine: string;
  city?: string;
  rating: number | null;
  priceBand?: PriceBand | null;
  open: boolean;
  eligibleCount: number;
  prepMinutes: number;
  travelMinutes: number;
  etaMinutes: number;
  distanceKm: number;
  estimatedDistance: boolean;
}

export interface DishRecommendation {
  id: string;
  name: string;
  restaurantId?: string;
  restaurantName?: string;
  pricePaise: number;
  kind: DishKind;
  jain?: boolean | null;
  spiceLevel?: SpiceLevel;
  rating?: number | null;
  priceBand?: PriceBand | null;
  allergens?: string[] | null;
  eligible: boolean;
  matches: string[];
  exclusions: string[];
  etaMinutes?: number;
  prepMinutes?: number;
  travelMinutes?: number;
  distanceKm?: number;
  estimatedDistance?: boolean;
  inCartQuantity?: number;
  isRestaurantOpen?: boolean;
}

export type ToolStepStatus =
  "running" | "completed" | "failed" | "retrying" | "interrupted" | "blocked";

export interface ToolTraceStep {
  id: string;
  toolName: string;
  label?: string;
  status: ToolStepStatus;
  durationMs?: number;
  summary?: string;
  parameters?: Record<string, string | number | boolean>;
}

export interface ClarificationChoice {
  /** Server-provided identifier (e.g. dish itemId, restaurantId, or opaque choice token). */
  id: string;
  /** Primary display title supplied by the server. */
  label: string;
  /** Optional natural-language fallback prompt when caller sends text. */
  prompt?: string;
  restaurantName?: string;
  pricePaise?: number;
  kind?: DishKind;
  jain?: boolean | null;
  spiceLevel?: SpiceLevel;
  etaMinutes?: number;
  variant?: string;
  note?: string;
  highlights?: string[];
}

export type FeedbackScope = "workspace" | "cart" | "checkout" | "order";

export interface FeedbackAction {
  id:
    | "retry"
    | "refresh_cart"
    | "edit_budget"
    | "edit_preferences"
    | "fresh_search"
    | "refresh_preview"
    | "keep_cart"
    | "sign_in"
    | "dismiss";
  label: string;
  href?: string;
  prompt?: string;
}

export type TurnStatus = "complete" | "streaming" | "interrupted" | "error";

export interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp?: string;
  streaming?: boolean;
  status?: TurnStatus;
  toolSteps?: ToolTraceStep[];
  restaurants?: RestaurantSummary[];
  recommendations?: DishRecommendation[];
  orderTracking?: OrderTrackingData;
  clarificationOptions?: string[];
  /** Structured server-provided disambiguation choices (e.g. same name/price, different spice). */
  clarificationChoices?: ClarificationChoice[];
  cartNotice?: string;
  errorMessage?: string;
  recoveryActions?: FeedbackAction[];
}

export interface CartItem {
  itemId: string;
  dishId: string;
  name: string;
  kind?: DishKind;
  jain?: boolean | null;
  unitPricePaise: number;
  quantity: number;
  allergensNote?: string;
  substitutedFrom?: string;
}

export interface CartViewModel {
  revision: number;
  restaurantId: string | null;
  restaurantName?: string;
  restaurantOpen?: boolean;
  items: CartItem[];
  /** Authoritative total from backend commerce service (integer paise). */
  totalPaise: number;
  warnings: string[];
  warningCodes?: Code[];
}

export type ApprovalPhase = "confirm" | "extra";

export interface OrderPreviewSummary {
  /** Opaque backend confirmation handle — passed to onConfirmOrder, never displayed in UI. */
  confirmationId: string;
  revision: number;
  restaurantName: string;
  items: CartItem[];
  /** Authoritative backend total (integer paise). */
  totalPaise: number;
  budgetPaise?: number;
  etaMinutes?: number;
  expiresAtIso: string;
  requiresHighValueConfirmation: boolean;
  /** Optional server-driven checkout stage for two-turn >₹2,000 approval. */
  approvalPhase?: ApprovalPhase;
  warnings?: string[];
  delivery?: DeliverySummary;
}

export interface PlacedOrderSummary {
  orderId: string;
  restaurantName: string;
  totalPaise: number;
  etaMinutes?: number;
  itemCount?: number;
}

export type OrderLifecycleStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED"
  | "FAILED";

export type TrackingConnectionState =
  "live" | "reconnecting" | "stale" | "polling" | "error";

export interface OrderStatusEvent {
  status: OrderLifecycleStatus;
  timestamp?: string;
  note?: string;
}

export interface OrderTrackingData {
  orderId: string;
  restaurantName: string;
  currentStatus: OrderLifecycleStatus;
  totalPaise: number;
  etaMinutes?: number;
  events: OrderStatusEvent[];
  canCancel?: boolean;
  connectionState?: TrackingConnectionState;
  lastSyncedLabel?: string;
  failureReason?: string;
}

export type WorkspaceBannerKind =
  "provider_error" | "session_expired" | "network_offline" | "warning";

export interface WorkspaceBanner {
  kind: WorkspaceBannerKind;
  /** Optional authoritative backend error code (e.g. "budget", "constraints_changed", "closed"). */
  code?: string;
  /** Where this failure originated so desktop & mobile drawers surface it in context. */
  scope?: FeedbackScope;
  title: string;
  message: string;
  /** Optional secondary reassurance or authoritative state line (e.g. "Your cart is still ₹272."). */
  detail?: string;
  /** Optional authoritative server numbers in integer paise — never fabricated client-side. */
  overBudgetPaise?: number;
  currentTotalPaise?: number;
  budgetPaise?: number;
  actionLabel?: string;
  actionHref?: string;
  canRetry?: boolean;
  actions?: FeedbackAction[];
}

/**
 * Proposed server-authoritative contracts for Prompt 07F (G2 Preference Memory
 * & Time-of-Day Contextual Suggestions). Backend owns authenticated history
 * retrieval, India-time (Asia/Kolkata) classification, and current eligibility
 * revalidation.
 */
export type MealPeriod =
  "breakfast" | "lunch" | "evening_snacks" | "dinner" | "late_night";

export type ReorderBlockingCode =
  | "unavailable"
  | "closed"
  | "outside_city"
  | "diet"
  | "allergen"
  | "unknown_safety"
  | "budget";

export interface HistoricalOrderItem {
  itemId: string;
  dishName: string;
  previousQuantity: number;
  /** Historical unit price in integer paise when originally ordered. */
  previousUnitPaise: number;
  /** Authoritative current catalog unit price in integer paise; null if unavailable. */
  currentUnitPaise: number | null;
  /** True only when currentUnitPaise !== previousUnitPaise. */
  priceChanged: boolean;
  kind: DishKind;
  jain?: boolean | null;
  allergens?: string[] | null;
  currentlyAvailable: boolean;
  currentlyEligible: boolean;
  blockingCodes: ReorderBlockingCode[];
  eligibilityReasons: string[];
}

export type ReorderEligibilityStatus =
  "eligible" | "eligible_price_changed" | "partially_eligible" | "unavailable";

export interface PreviousOrderSummary {
  orderId: string;
  completedAtIso: string;
  completedLabel?: string;
  restaurantId: string;
  restaurantName: string;
  cuisine?: string;
  restaurantOpen: boolean;
  etaMinutes?: number;
  items: HistoricalOrderItem[];
  /** Historical order total in integer paise. */
  previousTotalPaise: number;
  /** Authoritative revalidated total in integer paise for currently eligible items; null if unavailable. */
  currentTotalPaise: number | null;
  reorderStatus: ReorderEligibilityStatus;
  statusReasons: string[];
  /** Understandable transparency explanation, e.g. "Based on your previous completed orders." */
  basisLabel: string;
}

export interface FrequentDishMemory {
  itemId: string;
  dishName: string;
  restaurantId: string;
  restaurantName: string;
  cuisine?: string;
  orderCount: number;
  lastOrderedLabel?: string;
  previousUnitPaise: number;
  currentUnitPaise: number | null;
  priceChanged: boolean;
  kind: DishKind;
  jain?: boolean | null;
  spiceLevel?: SpiceLevel;
  allergens?: string[] | null;
  restaurantOpen: boolean;
  currentlyAvailable: boolean;
  currentlyEligible: boolean;
  blockingCodes: ReorderBlockingCode[];
  eligibilityReasons: string[];
  basisLabel: string;
}

export interface FrequentRestaurantMemory {
  restaurantId: string;
  restaurantName: string;
  cuisine: string;
  orderCount: number;
  restaurantOpen: boolean;
  etaMinutes?: number;
  eligibleDishCount: number;
  basisLabel: string;
}

export interface TimeOfDaySuggestions {
  period: MealPeriod;
  /** Authoritative Asia/Kolkata period label (e.g. "Lunch · IST"). */
  periodLabel: string;
  /** Factual explanation grounded strictly in open kitchens & current preferences. */
  basisLabel: string;
  dishes: DishRecommendation[];
  prompts?: string[];
}

export interface PersonalizationContext {
  /** Whether history-based personalization is currently enabled for this authenticated account. */
  enabled: boolean;
  /** Whether the backend exposes a toggle to disable/re-enable personalization. */
  canTogglePersonalization: boolean;
  /** Transparency explanation shown when personal history appears. */
  explanation: string;
  /** Number of completed orders for this authenticated owner (0 for new users). */
  completedOrderCount: number;
  recentOrders: PreviousOrderSummary[];
  frequentDishes: FrequentDishMemory[];
  frequentRestaurants: FrequentRestaurantMemory[];
  timeOfDay?: TimeOfDaySuggestions | null;
}
