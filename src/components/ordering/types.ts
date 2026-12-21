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
  diet: Diet;
  allergens: string[];
  budgetRupees: number;
  accountMode: "guest" | "account";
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
  imageUrl?: string;
  inCartQuantity?: number;
  isRestaurantOpen?: boolean;
}

export type ToolStepStatus = "running" | "completed" | "blocked" | "error";

export interface ToolTraceStep {
  id: string;
  toolName: string;
  label: string;
  status: ToolStepStatus;
  durationMs?: number;
  summary?: string;
  parameters?: Record<string, string | number | boolean>;
}

export interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp?: string;
  streaming?: boolean;
  toolSteps?: ToolTraceStep[];
  restaurants?: RestaurantSummary[];
  recommendations?: DishRecommendation[];
  clarificationOptions?: string[];
  cartNotice?: string;
}

export interface CartItem {
  itemId: string;
  dishId: string;
  name: string;
  kind: DishKind;
  jain?: boolean | null;
  unitPricePaise: number;
  quantity: number;
  allergensNote?: string;
}

export interface OrderPreviewSummary {
  confirmationId: string;
  revision: number;
  restaurantName: string;
  items: CartItem[];
  subtotalPaise: number;
  totalPaise: number;
  budgetPaise?: number;
  etaMinutes?: number;
  expiresAtIso: string;
  requiresHighValueConfirmation: boolean;
}

export type OrderLifecycleStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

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
}
