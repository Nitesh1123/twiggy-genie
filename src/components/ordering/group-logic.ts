import type {
  GroupCheckoutSummary,
  GroupContribution,
  GroupOrder,
  GroupOrderStatus,
  GroupParticipant,
} from "./group-types";

/** Additional host approval threshold: strictly above ₹2,000 (200,000 paise). */
export const GROUP_HIGH_VALUE_THRESHOLD_PAISE = 200_000;

export const GROUP_STATUS_META: Record<
  GroupOrderStatus,
  { label: string; tone: "ok" | "warn" | "error" | "neutral" }
> = {
  open: { label: "Open for additions", tone: "ok" },
  locked: { label: "Additions locked", tone: "warn" },
  reviewing: { label: "Host reviewing order", tone: "warn" },
  placed: { label: "Group order placed", tone: "ok" },
  cancelled: { label: "Group ended", tone: "error" },
  expired: { label: "Group expired", tone: "error" },
};

/**
 * Redacts the token segment and query string from any shareable group link so
 * screenshots, visible labels, and activity traces never expose raw invite tokens.
 */
export function maskInvitationUrl(rawUrl?: string | null): string {
  if (!rawUrl || !rawUrl.trim()) return "Protected invite link ready";
  try {
    const parsed = new URL(rawUrl);
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments.length === 0) {
      return `${parsed.origin}/group/••••••`;
    }
    const prefix = segments.slice(0, -1).join("/");
    const basePath = prefix ? `/${prefix}/••••••` : "/••••••";
    return `${parsed.origin}${basePath}`;
  } catch {
    const trimmed = rawUrl.split("?")[0]?.split("#")[0] ?? "";
    const parts = trimmed.split("/").filter(Boolean);
    if (parts.length <= 1) return "…/group/••••••";
    return `/${parts.slice(0, -1).join("/")}/••••••`;
  }
}

/**
 * Removes accidental invite URLs, bearer tokens, or query secrets from
 * server-emitted event text before display.
 */
export function sanitizeGroupEventMessage(message: string): string {
  return message
    .replace(/https?:\/\/\S+/gi, "[shared link]")
    .replace(/(?:token|invite|secret|code)=[A-Za-z0-9._-]+/gi, "[redacted]")
    .replace(/\b(?:tok|inv|grp_tok)_[A-Za-z0-9._-]{6,}\b/gi, "[redacted]")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Host-only checkout boundary. An invitation link, participant role, or guest
 * role never grants checkout review or approval permissions.
 */
export function canPerformHostCheckout(
  group: Pick<GroupOrder, "permissions"> | null | undefined,
): boolean {
  if (!group) return false;
  return (
    group.permissions.role === "host" &&
    group.permissions.canReviewCheckout &&
    group.permissions.canApproveCheckout
  );
}

/**
 * Returns whether the current participant can edit quantity/remove on a
 * specific contribution line.
 */
export function isParticipantEditableItem(
  group: Pick<GroupOrder, "status" | "permissions" | "participants">,
  contribution: Pick<GroupContribution, "participantId" | "available">,
): boolean {
  if (group.status !== "open" || !group.permissions.canEditOwnItems) {
    return false;
  }
  const owner = group.participants.find(
    (p) => p.participantId === contribution.participantId,
  );
  return Boolean(owner?.isCurrentUser);
}

/**
 * Returns remaining group budget in integer paise (negative when over budget),
 * or null when no group budget is configured.
 */
export function getRemainingGroupBudgetPaise(
  budgetPaise: number | null | undefined,
  totalPaise: number,
): number | null {
  if (budgetPaise === null || budgetPaise === undefined || budgetPaise <= 0) {
    return null;
  }
  return budgetPaise - totalPaise;
}

export interface GroupParticipantSection {
  participant: GroupParticipant;
  items: GroupContribution[];
}

/**
 * Groups line contributions under their participant while preserving
 * server-authoritative participant subtotals and putting host / current user first.
 */
export function groupContributionsByParticipant(
  participants: GroupParticipant[],
  contributions: GroupContribution[],
): GroupParticipantSection[] {
  const byParticipant = new Map<string, GroupContribution[]>();
  for (const item of contributions) {
    const list = byParticipant.get(item.participantId) ?? [];
    list.push(item);
    byParticipant.set(item.participantId, list);
  }

  const ordered = [...participants].sort((a, b) => {
    if (a.role === "host" && b.role !== "host") return -1;
    if (b.role === "host" && a.role !== "host") return 1;
    if (a.isCurrentUser && !b.isCurrentUser) return -1;
    if (b.isCurrentUser && !a.isCurrentUser) return 1;
    return 0;
  });

  return ordered.map((participant) => ({
    participant,
    items: byParticipant.get(participant.participantId) ?? [],
  }));
}

/**
 * Computes all reasons blocking host checkout approval. A contribution change
 * after preview invalidates prior approval until the host refreshes the preview.
 */
export function getGroupCheckoutBlockReasons(
  group: GroupOrder,
  summary: GroupCheckoutSummary,
  nowMs = Date.now(),
): string[] {
  const reasons: string[] = [];

  if (!canPerformHostCheckout(group)) {
    reasons.push("Only the group host can approve and place this order.");
  }
  if (!summary.restaurantOpen || !group.restaurantOpen) {
    reasons.push(
      `${summary.restaurantName} is currently closed and cannot accept orders.`,
    );
  }
  if (
    summary.revision !== group.revision.revision ||
    summary.revision !== summary.cartRevision ||
    group.revision.stale
  ) {
    reasons.push(
      "The group cart changed after this preview was created. Refresh checkout review before approving.",
    );
  }
  if (summary.hasPendingParticipantChanges) {
    reasons.push(
      "Participant updates are still syncing. Refresh the combined summary before approving.",
    );
  }
  if (summary.totalPaise <= 0 || summary.contributions.length === 0) {
    reasons.push("Add at least one eligible dish before checking out.");
  }
  const expiresAt = Date.parse(summary.expiresAtIso);
  if (!Number.isFinite(expiresAt) || expiresAt <= nowMs) {
    reasons.push(
      "This checkout approval window expired. Request a fresh combined summary.",
    );
  }
  if (
    summary.budgetPaise !== null &&
    summary.budgetPaise !== undefined &&
    summary.budgetPaise > 0 &&
    summary.totalPaise > summary.budgetPaise
  ) {
    reasons.push("Combined group total exceeds the active group budget.");
  }
  for (const issue of summary.eligibilityIssues) {
    if (issue.trim()) reasons.push(issue.trim());
  }

  return reasons;
}

export function requiresGroupHighValueApproval(
  summary: Pick<
    GroupCheckoutSummary,
    "totalPaise" | "requiresHighValueApproval"
  >,
): boolean {
  return (
    summary.requiresHighValueApproval ||
    summary.totalPaise > GROUP_HIGH_VALUE_THRESHOLD_PAISE
  );
}
