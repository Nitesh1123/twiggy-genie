import type { Diet } from "@/lib/preferences";
import type {
  DeliverySummary,
  DishKind,
  PlacedOrderSummary,
  WorkspaceBanner,
} from "./types";

/**
 * Prompt 07J — Proposed Server-Authoritative Contracts for Collaborative Group Ordering.
 *
 * Every total, subtotal, eligibility decision, and permission flag originates on
 * the server in integer paise. Personal data of other participants (email, phone,
 * delivery address, private allergen profile) is intentionally omitted.
 */

export type GroupOrderStatus =
  "open" | "locked" | "reviewing" | "placed" | "cancelled" | "expired";

export type GroupConnectionState = "live" | "reconnecting" | "stale";

export interface GroupPermissions {
  role: "host" | "participant" | "guest";
  canInvite: boolean;
  canLock: boolean;
  canRemoveParticipants: boolean;
  canReviewCheckout: boolean;
  canApproveCheckout: boolean;
  canEndGroup: boolean;
  canEditOwnItems: boolean;
  canLeave: boolean;
}

export type GroupInvitationStatus =
  "valid" | "invalid" | "expired" | "revoked" | "closed";

export interface GroupInvitation {
  status: GroupInvitationStatus;
  /** Opaque non-secret reference identifier (never the raw bearer token). */
  inviteId: string;
  groupName?: string;
  hostDisplayName?: string;
  restaurantName?: string;
  restaurantCuisine?: string;
  city?: string;
  /** Full shareable URL supplied only to authorized hosts for clipboard copy. Masked in UI. */
  shareUrl?: string;
  expiresAtIso?: string;
  expiresInLabel?: string;
  participantCount?: number;
  message?: string;
}

/**
 * Intentionally excludes emails, addresses, and private allergen profiles of
 * other participants to preserve participant privacy.
 */
export interface GroupParticipant {
  participantId: string;
  displayName: string;
  role: "host" | "participant";
  isCurrentUser: boolean;
  ready: boolean;
  /** Server-authoritative subtotal for this participant in integer paise. */
  subtotalPaise: number;
  itemCount: number;
  updatedRecently?: boolean;
  joinedAtLabel?: string;
}

export interface GroupContribution {
  contributionId: string;
  participantId: string;
  participantDisplayName: string;
  dishId: string;
  dishName: string;
  kind: DishKind;
  jain?: boolean | null;
  /** Authoritative unit price in integer paise. */
  unitPricePaise: number;
  quantity: number;
  /** Authoritative line total in integer paise. */
  lineTotalPaise: number;
  available: boolean;
  eligibleForParticipant: boolean;
  blockingReason?: string;
  allergensNote?: string;
  updatedRecently?: boolean;
}

export interface GroupCartRevision {
  revision: number;
  stale: boolean;
  updatedAtLabel?: string;
  summary?: string;
}

export type GroupOrderEventType =
  | "participant_joined"
  | "participant_left"
  | "participant_removed"
  | "cart_updated"
  | "participant_ready"
  | "all_ready"
  | "group_locked"
  | "group_reopened"
  | "host_reviewing"
  | "revision_stale"
  | "order_placed"
  | "group_ended";

export interface GroupOrderEvent {
  eventId: string;
  type: GroupOrderEventType;
  /** Sanitized server-emitted event text (never includes invite tokens or PII). */
  message: string;
  timestamp?: string;
}

/**
 * Host-only combined checkout review summary.
 * A contribution change after preview (revision !== cartRevision) or
 * pending participant edits automatically invalidates prior approval.
 */
export interface GroupCheckoutSummary {
  /** Authoritative confirmation nonce; never exposed in visible UI. */
  confirmationId: string;
  revision: number;
  cartRevision: number;
  groupName: string;
  restaurantName: string;
  restaurantOpen: boolean;
  etaMinutes?: number;
  /** Authoritative combined total in integer paise. */
  totalPaise: number;
  budgetPaise?: number | null;
  requiresHighValueApproval: boolean;
  expiresAtIso: string;
  /** Visible only to the host when appropriate for delivery confirmation. */
  delivery?: DeliverySummary;
  participants: GroupParticipant[];
  contributions: GroupContribution[];
  eligibilityIssues: string[];
  hasPendingParticipantChanges: boolean;
  warnings?: string[];
}

export interface GroupOrder {
  groupId: string;
  groupName: string;
  status: GroupOrderStatus;
  hostDisplayName: string;
  restaurantId?: string;
  restaurantName?: string;
  restaurantCuisine?: string;
  restaurantOpen: boolean;
  etaMinutes?: number;
  /** Optional host-configured group budget in integer paise. */
  budgetPaise?: number | null;
  /** Authoritative combined group cart total in integer paise. */
  totalPaise: number;
  revision: GroupCartRevision;
  connectionState: GroupConnectionState;
  lastSyncedLabel?: string;
  invitation?: GroupInvitation | null;
  permissions: GroupPermissions;
  participants: GroupParticipant[];
  contributions: GroupContribution[];
  /** Real server-driven activity events only (never fabricated client-side). */
  recentEvents: GroupOrderEvent[];
  checkoutSummary?: GroupCheckoutSummary | null;
  placedOrder?: PlacedOrderSummary | null;
  /** Eligibility guidance scoped strictly to the current participant. */
  personalEligibilityNotice?: string | null;
  errorBanner?: WorkspaceBanner | null;
}

export interface GroupCreateDraft {
  groupName: string;
  budgetRupees: number | null;
}

export interface GroupJoinDraft {
  displayName: string;
  diet: Diet;
  allergens: string[];
}
