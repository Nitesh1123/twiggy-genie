"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Link2,
  Lock,
  LogOut,
  MapPin,
  Minus,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Store,
  Trash2,
  Unlock,
  UserMinus,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { allergenOptions, diets, rupees, type Diet } from "@/lib/preferences";
import { FoodArtwork } from "./food-artwork";
import {
  DietaryMark,
  EtaDisplay,
  formatAllergenLabel,
  JainBadge,
  PriceDisplay,
} from "./indicators";
import {
  canPerformHostCheckout,
  getGroupCheckoutBlockReasons,
  getRemainingGroupBudgetPaise,
  GROUP_STATUS_META,
  groupContributionsByParticipant,
  isParticipantEditableItem,
  maskInvitationUrl,
  requiresGroupHighValueApproval,
  sanitizeGroupEventMessage,
} from "./group-logic";
import type {
  GroupCheckoutSummary,
  GroupCreateDraft,
  GroupInvitation,
  GroupJoinDraft,
  GroupOrder,
} from "./group-types";

const DIET_KEYS = Object.keys(diets) as Diet[];

const statusToneClass: Record<"ok" | "warn" | "error" | "neutral", string> = {
  ok: "bg-[var(--ma-cardamom-tint)] text-[var(--ma-cardamom)]",
  warn: "bg-[var(--ma-turmeric-tint)] text-[var(--ma-turmeric-ink)]",
  error: "bg-[var(--ma-error-tint)] text-[var(--ma-error)]",
  neutral: "bg-[var(--ma-paper)] text-[var(--ma-muted)]",
};

function formatCountdown(expiresAtIso: string, nowMs: number): string {
  const remainingSec = Math.max(
    0,
    Math.floor((Date.parse(expiresAtIso) - nowMs) / 1000),
  );
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

/**
 * Compact workspace trigger to start a collaborative group order without
 * crowding personal ordering. Only rendered when backed by server support.
 */
export function GroupOrderEntryButton({
  onClick,
  disabled = false,
}: {
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E7C6B2] bg-[var(--ma-tint)] px-3.5 text-xs font-semibold text-[var(--ma-primary-hover)] transition-colors hover:border-[var(--ma-primary)] hover:bg-[#FFE8D8]"
    >
      <Users size={14} aria-hidden="true" />
      <span>Start group order</span>
    </button>
  );
}

/**
 * Accessible host dialog to create a new shared group order.
 * Never silently clamps budget values.
 */
export function CreateGroupOrderDialog({
  open,
  restaurantName,
  defaultBudgetRupees,
  submitting = false,
  errorMessage,
  onClose,
  onCreate,
}: {
  open: boolean;
  restaurantName?: string;
  defaultBudgetRupees?: number;
  submitting?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onCreate: (draft: GroupCreateDraft) => void;
}) {
  const titleId = useId();
  const nameId = useId();
  const budgetId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [groupName, setGroupName] = useState("Team Lunch");
  const [budgetText, setBudgetText] = useState(
    defaultBudgetRupees ? String(defaultBudgetRupees) : "",
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting) onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const cleanedName = groupName.trim();
    if (!cleanedName) {
      setValidationError("Enter a short name for this group order.");
      return;
    }
    const rawBudget = budgetText.trim();
    let parsedBudget: number | null = null;
    if (rawBudget) {
      const n = Number(rawBudget);
      if (!Number.isFinite(n) || n <= 0) {
        setValidationError("Enter a valid budget in rupees, or leave blank.");
        return;
      }
      parsedBudget = Math.round(n);
    }
    setValidationError(null);
    onCreate({ groupName: cleanedName, budgetRupees: parsedBudget });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md rounded-2xl border border-[var(--ma-border)] bg-[var(--ma-surface)] p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ma-primary-hover)]">
              <Users size={14} aria-hidden="true" />
              <span>Shared group link</span>
            </p>
            <h2
              id={titleId}
              className="ma-display mt-1 text-xl font-semibold text-[var(--ma-ink)]"
            >
              Start a group order
            </h2>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close start group order dialog"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] text-[var(--ma-ink)] hover:border-[var(--ma-primary)]"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-[var(--ma-muted)]">
          Invite friends with a single expiring link so each person can add
          their own dishes. Only you (the host) can review and approve checkout.
        </p>

        {restaurantName && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#EFE7DC] bg-[var(--ma-paper)] px-3 py-2 text-xs">
            <Store
              size={14}
              aria-hidden="true"
              className="shrink-0 text-[var(--ma-primary)]"
            />
            <span className="truncate font-semibold text-[var(--ma-ink)]">
              Selected kitchen: {restaurantName}
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor={nameId}
              className="block text-xs font-semibold text-[var(--ma-ink)]"
            >
              Group name
            </label>
            <input
              ref={inputRef}
              id={nameId}
              type="text"
              maxLength={60}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="e.g. Office Lunch, Friday Dinner"
              className="w-full min-h-11 rounded-xl border border-[var(--ma-border)] bg-[var(--ma-paper)] px-3.5 text-sm text-[var(--ma-ink)] outline-none focus:border-[var(--ma-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={budgetId}
              className="block text-xs font-semibold text-[var(--ma-ink)]"
            >
              Optional group budget (₹)
            </label>
            <input
              id={budgetId}
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={budgetText}
              onChange={(e) => setBudgetText(e.target.value)}
              placeholder="Leave blank for no group cap"
              className="ma-nums w-full min-h-11 rounded-xl border border-[var(--ma-border)] bg-[var(--ma-paper)] px-3.5 text-sm text-[var(--ma-ink)] outline-none focus:border-[var(--ma-primary)]"
            />
            <p className="text-[11px] text-[var(--ma-muted)]">
              Orders above ₹2,000 require an extra host confirmation step at
              checkout.
            </p>
          </div>

          {(validationError || errorMessage) && (
            <p
              role="alert"
              className="rounded-xl border border-[#F0B4AF] bg-[var(--ma-error-tint)] px-3 py-2 text-xs font-medium text-[var(--ma-error)]"
            >
              {validationError || errorMessage}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] px-4 text-xs font-semibold text-[var(--ma-ink)] hover:border-[var(--ma-primary)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-[var(--ma-primary)] px-5 text-xs font-semibold text-white hover:bg-[var(--ma-primary-hover)]"
            >
              <Link2 size={14} aria-hidden="true" />
              <span>
                {submitting ? "Creating link…" : "Create shared link"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/**
 * Shared invitation join journey for participants opening an invite link.
 * Covers valid, invalid, expired, revoked, closed, and joining states.
 * Never renders host checkout controls or other participants' private details.
 */
export function GroupInvitationJoinCard({
  invitation,
  defaultDisplayName = "",
  defaultDiet = "veg",
  defaultAllergens = [],
  joining = false,
  errorMessage,
  onJoin,
  onContinueSolo,
}: {
  invitation: GroupInvitation;
  defaultDisplayName?: string;
  defaultDiet?: Diet;
  defaultAllergens?: string[];
  joining?: boolean;
  errorMessage?: string | null;
  onJoin?: (draft: GroupJoinDraft) => void;
  onContinueSolo?: () => void;
}) {
  const nameId = useId();
  const [displayName, setDisplayName] = useState(defaultDisplayName);
  const [diet, setDiet] = useState<Diet>(defaultDiet);
  const [allergens, setAllergens] = useState<string[]>(defaultAllergens);
  const [localError, setLocalError] = useState<string | null>(null);

  if (invitation.status !== "valid") {
    const blockedCopy: Record<
      Exclude<GroupInvitation["status"], "valid">,
      { title: string; body: string }
    > = {
      invalid: {
        title: "Invitation link not recognized",
        body:
          invitation.message ??
          "This group link is invalid or incomplete. Ask the host for a fresh link or start your own order.",
      },
      expired: {
        title: "This group invitation has expired",
        body:
          invitation.message ??
          "Shared group links expire automatically for safety. Ask the host to share a new link if the group is still open.",
      },
      revoked: {
        title: "This invitation was revoked by the host",
        body:
          invitation.message ??
          "The host deactivated this invite link. You can still start a personal order anytime.",
      },
      closed: {
        title: "This group order is already closed",
        body:
          invitation.message ??
          "The host locked or completed this group order, so new participants can no longer join.",
      },
    };
    const info = blockedCopy[invitation.status];

    return (
      <section
        aria-label="Group invitation status"
        className="ma-enter rounded-[22px] border border-[#EED1CC] bg-[var(--ma-surface)] p-5 shadow-2xs"
      >
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--ma-error-tint)] text-[var(--ma-error)]">
            <AlertCircle size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="ma-display text-lg font-semibold text-[var(--ma-ink)]">
              {info.title}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ma-muted)]">
              {info.body}
            </p>
            {onContinueSolo && (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={onContinueSolo}
                  className="inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--ma-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--ma-primary-hover)]"
                >
                  Start a personal order instead
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  }

  function handleJoinSubmit(event: React.FormEvent) {
    event.preventDefault();
    const cleaned = displayName.trim();
    if (!cleaned) {
      setLocalError("Enter the display name your group should see.");
      return;
    }
    setLocalError(null);
    onJoin?.({ displayName: cleaned, diet, allergens });
  }

  return (
    <section
      aria-label="Join group order"
      className="ma-enter rounded-[22px] border border-[var(--ma-border)] bg-[var(--ma-surface)] p-5 shadow-2xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <FoodArtwork
            cuisine={invitation.restaurantCuisine}
            className="h-14 w-14 shrink-0"
          />
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ma-tint)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ma-primary-hover)]">
              <Users size={11} aria-hidden="true" />
              <span>Group invite</span>
            </span>
            <h2 className="ma-display mt-1 text-xl font-semibold text-[var(--ma-ink)]">
              Join {invitation.groupName ?? "group order"}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ma-muted)]">
              Hosted by{" "}
              <strong className="text-[var(--ma-ink)]">
                {invitation.hostDisplayName ?? "Group host"}
              </strong>
              {invitation.restaurantName
                ? ` · ${invitation.restaurantName}`
                : ""}
              {invitation.participantCount !== undefined
                ? ` · ${invitation.participantCount} joined`
                : ""}
            </p>
          </div>
        </div>
        {invitation.expiresInLabel && (
          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ma-muted)]">
            <Clock size={11} aria-hidden="true" />
            <span>{invitation.expiresInLabel}</span>
          </span>
        )}
      </div>

      <form onSubmit={handleJoinSubmit} className="mt-4 space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor={nameId}
            className="block text-xs font-semibold text-[var(--ma-ink)]"
          >
            Your display name
          </label>
          <input
            id={nameId}
            type="text"
            maxLength={40}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="e.g. Ananya, Rohan"
            className="w-full min-h-11 rounded-xl border border-[var(--ma-border)] bg-[var(--ma-paper)] px-3.5 text-sm text-[var(--ma-ink)] outline-none focus:border-[var(--ma-primary)]"
          />
        </div>

        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold text-[var(--ma-ink)]">
            Your dietary preference (private to you)
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {DIET_KEYS.map((d) => {
              const active = diet === d;
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDiet(d)}
                  className={`min-h-10 rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                    active
                      ? "border-[var(--ma-primary)] bg-[var(--ma-tint)] text-[var(--ma-primary-hover)]"
                      : "border-[var(--ma-border)] bg-[var(--ma-paper)] text-[var(--ma-muted)] hover:text-[var(--ma-ink)]"
                  }`}
                >
                  {diets[d]}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold text-[var(--ma-ink)]">
            Allergens you want to avoid (kept private from other members)
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {allergenOptions.map((allergen) => {
              const active = allergens.includes(allergen);
              return (
                <button
                  key={allergen}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleAllergen(allergen)}
                  className={`min-h-9 rounded-full border px-3 text-xs font-semibold transition-colors ${
                    active
                      ? "border-[#EAB965] bg-[var(--ma-turmeric-tint)] text-[var(--ma-turmeric-ink)]"
                      : "border-[var(--ma-border)] bg-[var(--ma-paper)] text-[var(--ma-muted)] hover:text-[var(--ma-ink)]"
                  }`}
                >
                  {formatAllergenLabel(allergen)}
                </button>
              );
            })}
          </div>
        </fieldset>

        {(localError || errorMessage) && (
          <p
            role="alert"
            className="rounded-xl border border-[#F0B4AF] bg-[var(--ma-error-tint)] px-3 py-2 text-xs font-medium text-[var(--ma-error)]"
          >
            {localError || errorMessage}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#F2ECE3] pt-3">
          <p className="text-[11px] leading-snug text-[var(--ma-muted)]">
            You can add or edit only your own dishes. Only the host reviews and
            approves checkout.
          </p>
          <button
            type="submit"
            disabled={joining || !onJoin}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-[var(--ma-primary)] px-5 text-xs font-semibold text-white hover:bg-[var(--ma-primary-hover)]"
          >
            <Users size={14} aria-hidden="true" />
            <span>{joining ? "Joining group…" : "Join group order"}</span>
          </button>
        </div>
      </form>
    </section>
  );
}

/**
 * Compact header bar & participant management strip for an active group order.
 * Displays host-only controls strictly according to server GroupPermissions.
 */
export function GroupHostBar({
  group,
  onCopyInviteLink,
  onToggleLock,
  onRemoveParticipant,
  onEndGroup,
  busy = false,
}: {
  group: GroupOrder;
  onCopyInviteLink?: (shareUrl: string) => void | Promise<void>;
  onToggleLock?: (lock: boolean) => void;
  onRemoveParticipant?: (participantId: string) => void;
  onEndGroup?: () => void;
  busy?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [participantsOpen, setParticipantsOpen] = useState(true);

  const statusMeta = GROUP_STATUS_META[group.status];
  const remainingPaise = getRemainingGroupBudgetPaise(
    group.budgetPaise,
    group.totalPaise,
  );
  const readyCount = group.participants.filter((p) => p.ready).length;
  const isHost = group.permissions.role === "host";
  const maskedUrl = group.invitation?.shareUrl
    ? maskInvitationUrl(group.invitation.shareUrl)
    : null;

  async function handleCopy() {
    if (!group.invitation?.shareUrl) return;
    try {
      if (onCopyInviteLink) {
        await onCopyInviteLink(group.invitation.shareUrl);
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(group.invitation.shareUrl);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section
      aria-label={`Group order ${group.groupName}`}
      className="ma-enter rounded-[22px] border border-[var(--ma-border)] bg-[var(--ma-surface)] p-4 shadow-2xs sm:px-5"
    >
      {/* Top summary row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ma-tint)] text-[var(--ma-primary)]">
            <Users size={17} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="ma-display text-base font-semibold leading-tight text-[var(--ma-ink)] sm:text-lg">
                {group.groupName}
              </h2>
              <span
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusToneClass[statusMeta.tone]}`}
              >
                {group.status === "locked" ? (
                  <Lock size={11} aria-hidden="true" />
                ) : (
                  <CheckCircle2 size={11} aria-hidden="true" />
                )}
                <span>{statusMeta.label}</span>
              </span>
              {!group.restaurantOpen && group.restaurantName && (
                <span className="whitespace-nowrap rounded-full bg-[var(--ma-error-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ma-error)]">
                  Restaurant closed
                </span>
              )}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ma-muted)]">
              <span>
                Host:{" "}
                <strong className="text-[var(--ma-ink)]">
                  {group.hostDisplayName}
                </strong>
              </span>
              {group.restaurantName && (
                <span className="inline-flex items-center gap-1">
                  <Store size={12} aria-hidden="true" className="shrink-0" />
                  <span className="truncate">{group.restaurantName}</span>
                </span>
              )}
              {group.restaurantOpen && group.etaMinutes !== undefined && (
                <EtaDisplay etaMinutes={group.etaMinutes} compact />
              )}
              <span className="ma-nums">
                {readyCount}/{group.participants.length} ready
              </span>
              {group.budgetPaise && remainingPaise !== null && (
                <span
                  className={`ma-nums font-semibold ${
                    remainingPaise < 0
                      ? "text-[var(--ma-error)]"
                      : "text-[var(--ma-cardamom)]"
                  }`}
                >
                  {remainingPaise < 0
                    ? `Over group budget by ${rupees(Math.abs(remainingPaise))}`
                    : `${rupees(remainingPaise)} of ${rupees(group.budgetPaise)} left`}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Host-only lock & end controls (strictly gated by server GroupPermissions) */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          {group.permissions.canLock &&
            onToggleLock &&
            (group.status === "open" || group.status === "locked") && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onToggleLock(group.status === "open")}
                className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] px-3 text-xs font-semibold text-[var(--ma-ink)] hover:border-[var(--ma-primary)]"
              >
                {group.status === "open" ? (
                  <>
                    <Lock size={12} aria-hidden="true" />
                    <span>Lock additions</span>
                  </>
                ) : (
                  <>
                    <Unlock size={12} aria-hidden="true" />
                    <span>Reopen additions</span>
                  </>
                )}
              </button>
            )}

          {group.permissions.canEndGroup &&
            onEndGroup &&
            group.status !== "placed" &&
            group.status !== "cancelled" &&
            (!confirmEnd ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmEnd(true)}
                className="inline-flex min-h-10 items-center gap-1 whitespace-nowrap rounded-full border border-[#F0B4AF] bg-[var(--ma-error-tint)] px-3 text-xs font-semibold text-[var(--ma-error)] hover:bg-[#FDE4E2]"
              >
                <span>End group</span>
              </button>
            ) : (
              <div
                role="group"
                aria-label="Confirm ending group order"
                className="inline-flex items-center gap-1 rounded-full border border-[#F0B4AF] bg-[var(--ma-error-tint)] p-1"
              >
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setConfirmEnd(false);
                    onEndGroup();
                  }}
                  className="min-h-8 rounded-full bg-[var(--ma-error)] px-2.5 text-[11px] font-semibold text-white"
                >
                  Confirm end
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmEnd(false)}
                  className="min-h-8 rounded-full px-2 text-[11px] font-semibold text-[var(--ma-ink)]"
                >
                  Cancel
                </button>
              </div>
            ))}
        </div>
      </div>

      {/* Host-only masked invite link bar */}
      {group.permissions.canInvite &&
        group.invitation &&
        group.invitation.status === "valid" &&
        maskedUrl && (
          <div className="mt-3 flex flex-col gap-2 rounded-xl border border-[#EFE7DC] bg-[var(--ma-paper)] px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-2 text-xs">
              <Link2
                size={14}
                aria-hidden="true"
                className="shrink-0 text-[var(--ma-primary)]"
              />
              <span className="truncate font-mono text-[11px] text-[var(--ma-ink)]">
                {maskedUrl}
              </span>
              {group.invitation.expiresInLabel && (
                <span className="shrink-0 text-[11px] text-[var(--ma-muted)]">
                  · {group.invitation.expiresInLabel}
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleCopy}
              className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--ma-surface)] px-3 text-xs font-semibold text-[var(--ma-ink)] ring-1 ring-[var(--ma-border)] transition-colors hover:text-[var(--ma-primary)] hover:ring-[var(--ma-primary)]"
            >
              {copied ? (
                <>
                  <Check size={13} aria-hidden="true" />
                  <span>Link copied</span>
                </>
              ) : (
                <>
                  <Copy size={13} aria-hidden="true" />
                  <span>Copy invite link</span>
                </>
              )}
            </button>
          </div>
        )}

      {/* Participant list (strictly display names, readiness & subtotals — zero peer PII) */}
      <div className="mt-3 border-t border-[#F2ECE3] pt-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-expanded={participantsOpen}
            onClick={() => setParticipantsOpen((prev) => !prev)}
            className="text-xs font-bold uppercase tracking-[0.04em] text-[var(--ma-muted)] hover:text-[var(--ma-ink)]"
          >
            Participants ({group.participants.length}){" "}
            {participantsOpen ? "▾" : "▸"}
          </button>
          {!isHost && (
            <span className="text-[11px] text-[var(--ma-muted)]">
              Host approves combined checkout
            </span>
          )}
        </div>

        {participantsOpen && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {group.participants.map((p) => {
              const confirming = confirmRemoveId === p.participantId;
              const canRemove =
                group.permissions.canRemoveParticipants &&
                p.role !== "host" &&
                !p.isCurrentUser &&
                Boolean(onRemoveParticipant) &&
                group.status !== "placed";

              return (
                <li
                  key={p.participantId}
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--ma-border)] bg-[var(--ma-paper)] px-3 py-1.5 text-xs"
                >
                  <span className="font-semibold text-[var(--ma-ink)]">
                    {p.displayName}
                    {p.isCurrentUser ? " (You)" : ""}
                  </span>
                  {p.role === "host" && (
                    <span className="rounded-full bg-[var(--ma-tint)] px-2 py-0.5 text-[10px] font-bold text-[var(--ma-primary-hover)]">
                      Host
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      p.ready
                        ? "bg-[var(--ma-cardamom-tint)] text-[var(--ma-cardamom)]"
                        : "bg-white text-[var(--ma-muted)]"
                    }`}
                  >
                    {p.ready ? "Ready" : "Choosing"}
                  </span>
                  <span className="ma-nums font-bold text-[var(--ma-ink)]">
                    {rupees(p.subtotalPaise)}
                  </span>

                  {canRemove && !confirming && (
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Remove ${p.displayName} from group`}
                      onClick={() => setConfirmRemoveId(p.participantId)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ma-muted)] hover:bg-[var(--ma-error-tint)] hover:text-[var(--ma-error)]"
                    >
                      <UserMinus size={13} aria-hidden="true" />
                    </button>
                  )}

                  {canRemove && confirming && (
                    <span className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setConfirmRemoveId(null);
                          onRemoveParticipant?.(p.participantId);
                        }}
                        className="rounded-full bg-[var(--ma-error)] px-2 py-0.5 text-[10px] font-semibold text-white"
                      >
                        Remove
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveId(null)}
                        className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ma-muted)]"
                      >
                        Keep
                      </button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Personal eligibility notice scoped strictly to current participant */}
      {group.personalEligibilityNotice && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-xl border border-[#F0B4AF] bg-[var(--ma-error-tint)] px-3 py-2 text-xs font-medium text-[var(--ma-error)]"
        >
          <ShieldAlert
            size={14}
            aria-hidden="true"
            className="mt-0.5 shrink-0"
          />
          <span>{group.personalEligibilityNotice}</span>
        </div>
      )}
    </section>
  );
}

/**
 * Host-only combined group checkout review & explicit approval panel.
 * Preserves > ₹2,000 high-value confirmation and invalidates prior approval
 * whenever the group cart revision changes or participant edits are pending.
 */
export function GroupCheckoutReviewCard({
  group,
  summary,
  placingOrder = false,
  onApprove,
  onRefresh,
  onCancel,
}: {
  group: GroupOrder;
  summary: GroupCheckoutSummary;
  placingOrder?: boolean;
  onApprove?: (confirmationId: string, highValueApproved: boolean) => void;
  onRefresh?: () => void;
  onCancel?: () => void;
}) {
  const [highValueChecked, setHighValueChecked] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const highValueId = useId();

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Hard host-only safety boundary: never render checkout controls for non-hosts.
  if (!canPerformHostCheckout(group)) {
    return null;
  }

  const blockReasons = getGroupCheckoutBlockReasons(group, summary, nowMs);
  const needsHighValue = requiresGroupHighValueApproval(summary);
  const revisionChanged =
    summary.revision !== group.revision.revision ||
    summary.revision !== summary.cartRevision ||
    group.revision.stale;
  const expired = Date.parse(summary.expiresAtIso) <= nowMs;
  const sections = groupContributionsByParticipant(
    summary.participants,
    summary.contributions,
  );
  const canSubmit =
    blockReasons.length === 0 &&
    (!needsHighValue || highValueChecked) &&
    !placingOrder &&
    Boolean(onApprove);

  return (
    <section
      aria-label="Host group checkout review"
      className="space-y-3 rounded-2xl border-2 border-[var(--ma-primary)] bg-[var(--ma-surface)] p-4 shadow-sm"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--ma-primary-hover)]">
            <ShieldCheck size={13} aria-hidden="true" />
            <span>Host-only checkout review</span>
          </p>
          <h3 className="ma-display mt-0.5 text-lg font-semibold text-[var(--ma-ink)]">
            {summary.groupName}
          </h3>
          <p className="text-xs text-[var(--ma-muted)]">
            {summary.restaurantName}
            {summary.etaMinutes !== undefined
              ? ` · ~${summary.etaMinutes} min`
              : ""}
          </p>
        </div>
        <span
          className={`ma-nums inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${
            expired
              ? "bg-[var(--ma-error-tint)] text-[var(--ma-error)]"
              : "bg-[var(--ma-tint)] text-[var(--ma-primary-hover)]"
          }`}
        >
          <Clock size={11} aria-hidden="true" />
          <span>
            {expired ? "Expired" : formatCountdown(summary.expiresAtIso, nowMs)}
          </span>
        </span>
      </div>

      {/* Stale revision / pending change invalidation warning */}
      {(revisionChanged || summary.hasPendingParticipantChanges || expired) && (
        <div
          role="alert"
          className="space-y-2 rounded-xl border border-[#EAB965] bg-[var(--ma-turmeric-tint)] p-3 text-xs text-[var(--ma-turmeric-ink)]"
        >
          <p className="font-bold">
            {revisionChanged
              ? "Group cart changed — prior approval invalidated"
              : expired
                ? "Approval window expired"
                : "Participant changes in progress"}
          </p>
          <p className="leading-relaxed">
            Refresh the combined summary to verify every participant’s latest
            dishes and authoritative server total before approving.
          </p>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[var(--ma-ink)] px-3 text-xs font-semibold text-white"
            >
              <RefreshCw size={12} aria-hidden="true" />
              <span>Refresh combined review</span>
            </button>
          )}
        </div>
      )}

      {/* Eligibility issues */}
      {blockReasons.length > 0 && (
        <ul
          role="alert"
          className="space-y-1 rounded-xl border border-[#F0B4AF] bg-[var(--ma-error-tint)] p-3 text-xs text-[var(--ma-error)]"
        >
          {blockReasons.map((reason) => (
            <li key={reason} className="flex items-start gap-1.5 font-medium">
              <AlertTriangle
                size={13}
                aria-hidden="true"
                className="mt-0.5 shrink-0"
              />
              <span>{reason}</span>
            </li>
          ))}
        </ul>
      )}

      {/* Combined contributions grouped by participant */}
      <div className="space-y-2 rounded-xl border border-[#EFE7DC] bg-[var(--ma-paper)] p-3">
        {sections.map(({ participant, items }) => (
          <div
            key={participant.participantId}
            className="border-b border-[#EAE2D6] pb-2 last:border-b-0 last:pb-0"
          >
            <div className="flex items-center justify-between text-xs font-bold text-[var(--ma-ink)]">
              <span>
                {participant.displayName}
                {participant.role === "host" ? " (Host)" : ""}
              </span>
              <span className="ma-nums">
                {rupees(participant.subtotalPaise)}
              </span>
            </div>
            {items.length > 0 ? (
              <ul className="mt-1 space-y-0.5 text-[11px] text-[var(--ma-muted)]">
                {items.map((item) => (
                  <li
                    key={item.contributionId}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="truncate">
                      <span className="ma-nums font-semibold text-[var(--ma-ink)]">
                        {item.quantity}×
                      </span>{" "}
                      {item.dishName}
                    </span>
                    <span className="ma-nums shrink-0">
                      {rupees(item.lineTotalPaise)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-0.5 text-[11px] text-[var(--ma-muted)]">
                No items added
              </p>
            )}
          </div>
        ))}
      </div>

      {/* Host-only delivery summary */}
      {summary.delivery?.address && (
        <div className="flex items-start gap-2 rounded-xl border border-[#EFE7DC] bg-[var(--ma-paper)] px-3 py-2 text-xs text-[var(--ma-muted)]">
          <MapPin
            size={13}
            aria-hidden="true"
            className="mt-0.5 shrink-0 text-[var(--ma-primary)]"
          />
          <div className="min-w-0">
            <span className="font-semibold text-[var(--ma-ink)]">
              Host delivery destination:
            </span>{" "}
            <span className="break-words">{summary.delivery.address}</span>
          </div>
        </div>
      )}

      {/* Authoritative combined total */}
      <div className="flex items-baseline justify-between border-t border-[#F2ECE3] pt-2.5">
        <span className="text-xs font-semibold text-[var(--ma-muted)]">
          Authoritative group total
        </span>
        <PriceDisplay paise={summary.totalPaise} size="md" />
      </div>

      {/* High-value (> ₹2,000) additional approval gate */}
      {needsHighValue && (
        <label
          htmlFor={highValueId}
          className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#EAB965] bg-[var(--ma-turmeric-tint)] p-3 text-xs text-[var(--ma-turmeric-ink)]"
        >
          <input
            id={highValueId}
            type="checkbox"
            checked={highValueChecked}
            onChange={(e) => setHighValueChecked(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--ma-primary)]"
          />
          <span className="leading-snug">
            <strong className="block">
              Additional host approval required above ₹2,000
            </strong>
            I confirm placing this combined group order of{" "}
            <strong className="ma-nums">{rupees(summary.totalPaise)}</strong>.
          </span>
        </label>
      )}

      <p className="text-[11px] leading-snug text-[var(--ma-muted)]">
        An invitation link never authorizes checkout; only the host approves
        this combined order. Participants only select their own items.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={!canSubmit}
          onClick={() => onApprove?.(summary.confirmationId, highValueChecked)}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--ma-primary)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--ma-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ShieldCheck size={14} aria-hidden="true" />
          <span>
            {placingOrder
              ? "Placing group order…"
              : "Approve & place group order"}
          </span>
        </button>
        {onCancel && (
          <button
            type="button"
            disabled={placingOrder}
            onClick={onCancel}
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] px-4 text-xs font-semibold text-[var(--ma-ink)] hover:border-[var(--ma-primary)]"
          >
            Cancel
          </button>
        )}
      </div>
    </section>
  );
}

/**
 * Combined group cart panel showing per-participant contributions, individual
 * subtotals, authoritative Group total, real-time server events, reconnection
 * recovery, and role-appropriate footer controls (host checkout vs participant ready/leave).
 */
export function SharedGroupCartPanel({
  group,
  pendingContributionId,
  placingOrder = false,
  onQuantityChange,
  onToggleReady,
  onLeaveGroup,
  onRefreshGroup,
  onRequestCheckout,
  onApproveCheckout,
  onCancelCheckout,
  busy = false,
}: {
  group: GroupOrder;
  pendingContributionId?: string | null;
  placingOrder?: boolean;
  onQuantityChange?: (contributionId: string, nextQuantity: number) => void;
  onToggleReady?: (ready: boolean) => void;
  onLeaveGroup?: () => void;
  onRefreshGroup?: () => void;
  onRequestCheckout?: () => void;
  onApproveCheckout?: (
    confirmationId: string,
    highValueApproved: boolean,
  ) => void;
  onCancelCheckout?: () => void;
  busy?: boolean;
}) {
  const sections = groupContributionsByParticipant(
    group.participants,
    group.contributions,
  );
  const currentParticipant = group.participants.find((p) => p.isCurrentUser);
  const hostCanCheckout = canPerformHostCheckout(group);
  const remainingPaise = getRemainingGroupBudgetPaise(
    group.budgetPaise,
    group.totalPaise,
  );
  const allReady =
    group.participants.length > 0 && group.participants.every((p) => p.ready);

  return (
    <aside
      aria-label="Shared group cart"
      className="flex flex-col gap-3 rounded-[22px] border border-[var(--ma-border)] bg-[var(--ma-surface)] p-4 shadow-2xs"
    >
      {/* Panel header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--ma-primary-hover)]">
            <Users size={13} aria-hidden="true" />
            <span>Shared group cart</span>
          </p>
          <h2 className="ma-display mt-0.5 truncate text-lg font-semibold text-[var(--ma-ink)]">
            {group.groupName}
          </h2>
        </div>
        <span className="ma-nums shrink-0 rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ma-muted)]">
          Rev {group.revision.revision}
        </span>
      </div>

      {/* Reconnection / stale cart revision recovery */}
      {(group.connectionState !== "live" || group.revision.stale) && (
        <div
          role="status"
          className="flex items-start justify-between gap-2 rounded-xl border border-[#EAB965] bg-[var(--ma-turmeric-tint)] px-3 py-2 text-xs text-[var(--ma-turmeric-ink)]"
        >
          <div className="flex min-w-0 items-start gap-2">
            <WifiOff size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
            <p className="leading-snug">
              {group.connectionState === "reconnecting"
                ? "Reconnecting to live group updates…"
                : group.revision.summary ||
                  "Another participant updated the cart. Refresh to sync the latest total."}
            </p>
          </div>
          {onRefreshGroup && (
            <button
              type="button"
              disabled={busy}
              onClick={onRefreshGroup}
              className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full bg-[var(--ma-surface)] px-2.5 text-[11px] font-semibold text-[var(--ma-ink)]"
            >
              <RefreshCw size={11} aria-hidden="true" />
              <span>Sync</span>
            </button>
          )}
        </div>
      )}

      {/* Group completed state */}
      {group.status === "placed" && group.placedOrder && (
        <div className="space-y-1.5 rounded-xl border border-[#BFE2D1] bg-[var(--ma-cardamom-tint)] p-3 text-xs text-[var(--ma-cardamom)]">
          <p className="flex items-center gap-1.5 font-bold">
            <CheckCircle2 size={15} aria-hidden="true" />
            <span>Group order placed</span>
          </p>
          <p className="leading-snug text-[var(--ma-ink)]">
            Confirmed with <strong>{group.placedOrder.restaurantName}</strong> ·{" "}
            <span className="ma-nums font-bold">
              {rupees(group.placedOrder.totalPaise)}
            </span>
            {group.placedOrder.etaMinutes !== undefined
              ? ` · ~${group.placedOrder.etaMinutes} min`
              : ""}
          </p>
        </div>
      )}

      {/* Server-driven real-time activity feed (rendered ONLY when server events exist) */}
      {group.recentEvents.length > 0 && (
        <ul
          aria-label="Recent group updates"
          aria-live="polite"
          className="space-y-1 rounded-xl border border-[#EFE7DC] bg-[var(--ma-paper)] px-3 py-2 text-[11px] text-[var(--ma-muted)]"
        >
          {group.recentEvents.slice(0, 3).map((ev) => (
            <li
              key={ev.eventId}
              className="flex items-baseline justify-between gap-2"
            >
              <span className="min-w-0 break-words font-medium text-[var(--ma-ink)]">
                {sanitizeGroupEventMessage(ev.message)}
              </span>
              {ev.timestamp && (
                <span className="ma-nums shrink-0 text-[10px] text-[var(--ma-muted)]">
                  {ev.timestamp}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Host-only checkout review (if open) OR per-participant cart breakdown */}
      {group.checkoutSummary && hostCanCheckout ? (
        <GroupCheckoutReviewCard
          group={group}
          summary={group.checkoutSummary}
          placingOrder={placingOrder}
          onApprove={onApproveCheckout}
          onRefresh={onRequestCheckout}
          onCancel={onCancelCheckout}
        />
      ) : (
        <>
          {group.contributions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#DFD6C9] bg-[var(--ma-paper)] px-4 py-6 text-center text-xs text-[var(--ma-muted)]">
              <p className="font-semibold text-[var(--ma-ink)]">
                No dishes added to {group.groupName} yet
              </p>
              <p className="mt-1 leading-relaxed">
                Ask Genie for dishes or tap Add on any recommendation to build
                your group cart together.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {sections.map(({ participant, items }) => (
                <div
                  key={participant.participantId}
                  className="rounded-xl border border-[#EFE7DC] bg-[var(--ma-paper)] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-[var(--ma-ink)]">
                        {participant.displayName}
                        {participant.isCurrentUser ? " (You)" : ""}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          participant.ready
                            ? "bg-[var(--ma-cardamom-tint)] text-[var(--ma-cardamom)]"
                            : "bg-white text-[var(--ma-muted)]"
                        }`}
                      >
                        {participant.ready ? "Ready" : "Choosing"}
                      </span>
                      {participant.updatedRecently && (
                        <span className="shrink-0 rounded-full bg-[var(--ma-tint)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ma-primary-hover)]">
                          Updated
                        </span>
                      )}
                    </div>
                    <span className="ma-nums shrink-0 text-xs font-bold text-[var(--ma-ink)]">
                      {rupees(participant.subtotalPaise)}
                    </span>
                  </div>

                  {items.length > 0 ? (
                    <ul className="mt-2 divide-y divide-[#EAE2D6]">
                      {items.map((item) => {
                        const editable =
                          isParticipantEditableItem(group, item) &&
                          Boolean(onQuantityChange);
                        const isPending =
                          pendingContributionId === item.contributionId;

                        return (
                          <li
                            key={item.contributionId}
                            className="space-y-1 py-2 first:pt-1 last:pb-0"
                          >
                            <div className="flex items-start justify-between gap-2 text-xs">
                              <div className="flex min-w-0 flex-1 items-start gap-1.5">
                                <span className="mt-0.5 shrink-0">
                                  <DietaryMark kind={item.kind} />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1">
                                    <span
                                      className={`break-words font-semibold ${
                                        item.available &&
                                        item.eligibleForParticipant
                                          ? "text-[var(--ma-ink)]"
                                          : "text-[var(--ma-muted)] line-through"
                                      }`}
                                    >
                                      <span className="ma-nums text-[var(--ma-primary-hover)]">
                                        {item.quantity} ×
                                      </span>{" "}
                                      {item.dishName}
                                    </span>
                                    <JainBadge jain={item.jain} compact />
                                    {item.updatedRecently && (
                                      <span className="rounded-full bg-[var(--ma-tint)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ma-primary-hover)]">
                                        Updated
                                      </span>
                                    )}
                                  </div>
                                  {item.blockingReason && (
                                    <p className="mt-0.5 text-[11px] font-medium text-[var(--ma-error)]">
                                      {item.blockingReason}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <span className="ma-nums shrink-0 font-bold text-[var(--ma-ink)]">
                                {rupees(item.lineTotalPaise)}
                              </span>
                            </div>

                            {editable && (
                              <div className="flex items-center justify-end gap-1.5 pt-0.5">
                                <button
                                  type="button"
                                  disabled={busy || isPending}
                                  aria-label={`Decrease quantity of ${item.dishName}`}
                                  onClick={() =>
                                    onQuantityChange?.(
                                      item.contributionId,
                                      item.quantity - 1,
                                    )
                                  }
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--ma-border)] bg-[var(--ma-surface)] text-[var(--ma-ink)] hover:border-[var(--ma-primary)]"
                                >
                                  {item.quantity === 1 ? (
                                    <Trash2 size={12} aria-hidden="true" />
                                  ) : (
                                    <Minus size={12} aria-hidden="true" />
                                  )}
                                </button>
                                <span className="ma-nums min-w-5 text-center text-xs font-bold text-[var(--ma-ink)]">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  disabled={
                                    busy || isPending || !item.available
                                  }
                                  aria-label={`Increase quantity of ${item.dishName}`}
                                  onClick={() =>
                                    onQuantityChange?.(
                                      item.contributionId,
                                      item.quantity + 1,
                                    )
                                  }
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--ma-border)] bg-[var(--ma-surface)] text-[var(--ma-ink)] hover:border-[var(--ma-primary)]"
                                >
                                  <Plus size={12} aria-hidden="true" />
                                </button>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="mt-1 text-[11px] text-[var(--ma-muted)]">
                      Still browsing dishes
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Authoritative combined total & budget remaining */}
          <div className="space-y-1.5 border-t border-[#F2ECE3] pt-3">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-semibold text-[var(--ma-muted)]">
                Group total
              </span>
              <PriceDisplay paise={group.totalPaise} size="md" />
            </div>

            {group.budgetPaise && remainingPaise !== null && (
              <p
                className={`ma-nums text-xs font-semibold ${
                  remainingPaise < 0
                    ? "text-[var(--ma-error)]"
                    : "text-[var(--ma-cardamom)]"
                }`}
              >
                {remainingPaise < 0
                  ? `Over group budget by ${rupees(Math.abs(remainingPaise))} (cap ${rupees(group.budgetPaise)})`
                  : `${rupees(remainingPaise)} remaining of ${rupees(group.budgetPaise)} group budget`}
              </p>
            )}
          </div>

          {/* Role-specific action footer */}
          {group.status !== "placed" &&
            group.status !== "cancelled" &&
            group.status !== "expired" && (
              <div className="space-y-2 border-t border-[#F2ECE3] pt-3">
                {/* Participant ready toggle (both host & participants can mark ready) */}
                {currentParticipant &&
                  onToggleReady &&
                  group.status === "open" && (
                    <button
                      type="button"
                      disabled={busy}
                      aria-pressed={currentParticipant.ready}
                      onClick={() => onToggleReady(!currentParticipant.ready)}
                      className={`inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition-colors ${
                        currentParticipant.ready
                          ? "border-[#BFE2D1] bg-[var(--ma-cardamom-tint)] text-[var(--ma-cardamom)]"
                          : "border-[var(--ma-border)] bg-[var(--ma-paper)] text-[var(--ma-ink)] hover:border-[var(--ma-primary)]"
                      }`}
                    >
                      <Check size={13} aria-hidden="true" />
                      <span>
                        {currentParticipant.ready
                          ? "Marked ready · Tap to keep editing"
                          : "Mark my selections ready"}
                      </span>
                    </button>
                  )}

                {/* Host-only checkout review CTA */}
                {hostCanCheckout && onRequestCheckout && (
                  <button
                    type="button"
                    disabled={
                      busy ||
                      !group.restaurantOpen ||
                      group.contributions.length === 0 ||
                      (remainingPaise !== null && remainingPaise < 0)
                    }
                    onClick={onRequestCheckout}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full bg-[var(--ma-primary)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--ma-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ShieldCheck size={14} aria-hidden="true" />
                    <span>
                      {allReady
                        ? "Review combined checkout"
                        : "Review combined cart"}
                    </span>
                  </button>
                )}

                {/* Non-host participant guidance + Leave group (NEVER shows checkout controls) */}
                {!hostCanCheckout && (
                  <div className="space-y-2">
                    <p className="text-[11px] leading-snug text-[var(--ma-muted)]">
                      {group.status === "locked"
                        ? "Additions are locked while the host reviews the combined order."
                        : "Only the host can review and place the combined order."}
                    </p>
                    {group.permissions.canLeave && onLeaveGroup && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={onLeaveGroup}
                        className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] px-4 text-xs font-semibold text-[var(--ma-muted)] hover:border-[var(--ma-error)] hover:text-[var(--ma-error)]"
                      >
                        <LogOut size={13} aria-hidden="true" />
                        <span>Leave group</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
        </>
      )}
    </aside>
  );
}
