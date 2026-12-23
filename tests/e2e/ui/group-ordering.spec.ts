import { expect, test } from "@playwright/test";
import {
  canPerformHostCheckout,
  getGroupCheckoutBlockReasons,
  getRemainingGroupBudgetPaise,
  groupContributionsByParticipant,
  isParticipantEditableItem,
  maskInvitationUrl,
  requiresGroupHighValueApproval,
  sanitizeGroupEventMessage,
} from "../../../src/components/ordering/group-logic";
import type {
  GroupCheckoutSummary,
  GroupOrder,
} from "../../../src/components/ordering/group-types";

function sampleGroup(overrides: Partial<GroupOrder> = {}): GroupOrder {
  return {
    groupId: "g-1",
    groupName: "Office Lunch",
    status: "open",
    hostDisplayName: "Nitesh",
    restaurantName: "Spice Courtyard Kitchen",
    restaurantOpen: true,
    budgetPaise: 100000,
    totalPaise: 75000,
    revision: { revision: 3, stale: false },
    connectionState: "live",
    permissions: {
      role: "host",
      canInvite: true,
      canLock: true,
      canRemoveParticipants: true,
      canReviewCheckout: true,
      canApproveCheckout: true,
      canEndGroup: true,
      canEditOwnItems: true,
      canLeave: false,
    },
    participants: [
      {
        participantId: "p-host",
        displayName: "Nitesh",
        role: "host",
        isCurrentUser: true,
        ready: true,
        subtotalPaise: 36000,
        itemCount: 2,
      },
      {
        participantId: "p-2",
        displayName: "Participant 2",
        role: "participant",
        isCurrentUser: false,
        ready: true,
        subtotalPaise: 39000,
        itemCount: 2,
      },
    ],
    contributions: [
      {
        contributionId: "c-1",
        participantId: "p-host",
        participantDisplayName: "Nitesh",
        dishId: "d-1",
        dishName: "Paneer Roll",
        kind: "veg",
        unitPricePaise: 18000,
        quantity: 2,
        lineTotalPaise: 36000,
        available: true,
        eligibleForParticipant: true,
      },
      {
        contributionId: "c-2",
        participantId: "p-2",
        participantDisplayName: "Participant 2",
        dishId: "d-2",
        dishName: "Veg Biryani",
        kind: "veg",
        unitPricePaise: 39000,
        quantity: 1,
        lineTotalPaise: 39000,
        available: true,
        eligibleForParticipant: true,
      },
    ],
    recentEvents: [],
    ...overrides,
  };
}

function sampleSummary(
  overrides: Partial<GroupCheckoutSummary> = {},
): GroupCheckoutSummary {
  const g = sampleGroup();
  return {
    confirmationId: "conf-1",
    revision: 3,
    cartRevision: 3,
    groupName: g.groupName,
    restaurantName: g.restaurantName!,
    restaurantOpen: true,
    totalPaise: 75000,
    budgetPaise: 100000,
    requiresHighValueApproval: false,
    expiresAtIso: new Date(Date.now() + 5 * 60_000).toISOString(),
    participants: g.participants,
    contributions: g.contributions,
    eligibilityIssues: [],
    hasPendingParticipantChanges: false,
    ...overrides,
  };
}

test.describe("Collaborative group ordering contracts & safety rules", () => {
  test("masks invitation tokens and sanitizes sensitive tokens from activity events", () => {
    const raw =
      "https://twiggy.example/group/tok_secret_9f8e7d6c5b?invite=raw_abc123";
    const masked = maskInvitationUrl(raw);
    expect(masked).toBe("https://twiggy.example/group/••••••");
    expect(masked).not.toContain("tok_secret");
    expect(masked).not.toContain("raw_abc123");

    const sanitized = sanitizeGroupEventMessage(
      "Shared https://twiggy.example/group/tok_secret_123456 with token=abc987 and tok_live_99887766",
    );
    expect(sanitized).not.toContain("tok_secret_123456");
    expect(sanitized).not.toContain("abc987");
    expect(sanitized).not.toContain("tok_live_99887766");
    expect(sanitized).toContain("[shared link]");
  });

  test("enforces host-only checkout boundary and restricts editing to own items while open", () => {
    const hostGroup = sampleGroup();
    expect(canPerformHostCheckout(hostGroup)).toBe(true);
    expect(
      isParticipantEditableItem(hostGroup, hostGroup.contributions[0]),
    ).toBe(true);
    expect(
      isParticipantEditableItem(hostGroup, hostGroup.contributions[1]),
    ).toBe(false);

    const participantGroup = sampleGroup({
      permissions: {
        role: "participant",
        canInvite: false,
        canLock: false,
        canRemoveParticipants: false,
        canReviewCheckout: false,
        canApproveCheckout: false,
        canEndGroup: false,
        canEditOwnItems: true,
        canLeave: true,
      },
    });
    expect(canPerformHostCheckout(participantGroup)).toBe(false);

    const guestGroup = sampleGroup({
      permissions: {
        role: "guest",
        canInvite: false,
        canLock: false,
        canRemoveParticipants: false,
        canReviewCheckout: true, // even a malformed flag cannot override guest role
        canApproveCheckout: true,
        canEndGroup: false,
        canEditOwnItems: false,
        canLeave: false,
      },
    });
    expect(canPerformHostCheckout(guestGroup)).toBe(false);

    const lockedGroup = sampleGroup({ status: "locked" });
    expect(
      isParticipantEditableItem(lockedGroup, lockedGroup.contributions[0]),
    ).toBe(false);
  });

  test("invalidates prior checkout approval on revision change, expiry, closed kitchen, or over-budget", () => {
    const now = Date.now();
    const validGroup = sampleGroup();
    expect(
      getGroupCheckoutBlockReasons(validGroup, sampleSummary(), now),
    ).toEqual([]);

    // Contribution change after preview
    const staleReasons = getGroupCheckoutBlockReasons(
      sampleGroup({ revision: { revision: 4, stale: true } }),
      sampleSummary({ revision: 3, cartRevision: 4 }),
      now,
    );
    expect(staleReasons.join(" ")).toContain("group cart changed");

    // Pending participant edits, expired window, closed kitchen, and over budget
    const multiReasons = getGroupCheckoutBlockReasons(
      sampleGroup({ restaurantOpen: false }),
      sampleSummary({
        restaurantOpen: false,
        hasPendingParticipantChanges: true,
        expiresAtIso: new Date(now - 5_000).toISOString(),
        budgetPaise: 50000,
        totalPaise: 75000,
        eligibilityIssues: ["Dish lists Peanuts"],
      }),
      now,
    );
    expect(multiReasons.length).toBeGreaterThanOrEqual(5);
    expect(multiReasons.join(" ")).toContain("closed");
    expect(multiReasons.join(" ")).toContain("expired");
    expect(multiReasons.join(" ")).toContain("exceeds the active group budget");
    expect(multiReasons.join(" ")).toContain("Dish lists Peanuts");
  });

  test("preserves integer-paise budget deltas, participant grouping, and > ₹2,000 high-value gate", () => {
    expect(getRemainingGroupBudgetPaise(100000, 75000)).toBe(25000);
    expect(getRemainingGroupBudgetPaise(60000, 75000)).toBe(-15000);
    expect(getRemainingGroupBudgetPaise(null, 75000)).toBeNull();

    expect(
      requiresGroupHighValueApproval({
        totalPaise: 200000,
        requiresHighValueApproval: false,
      }),
    ).toBe(false);
    expect(
      requiresGroupHighValueApproval({
        totalPaise: 200001,
        requiresHighValueApproval: false,
      }),
    ).toBe(true);

    const g = sampleGroup();
    const sections = groupContributionsByParticipant(
      [...g.participants].reverse(),
      g.contributions,
    );
    expect(sections[0].participant.role).toBe("host");
    expect(sections[0].items.map((i) => i.dishName)).toEqual(["Paneer Roll"]);
    expect(sections[1].items.map((i) => i.dishName)).toEqual(["Veg Biryani"]);
  });
});
