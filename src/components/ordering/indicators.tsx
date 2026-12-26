import {
  CheckCircle2,
  Clock,
  Flame,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Sprout,
  Star,
  Wallet,
  XCircle,
} from "lucide-react";
import { diets, rupees } from "@/lib/preferences";
export { resolveBudgetDisplay, type ResolvedBudgetDisplay } from "./recovery";
import type {
  ActiveBudgetScope,
  ActivePreferenceSummary,
  DishKind,
  PriceBand,
  SpiceLevel,
} from "./types";

const kindMeta: Record<
  "veg" | "egg" | "meat",
  { label: string; color: string; dot: string; triangle?: boolean }
> = {
  veg: {
    label: "Vegetarian",
    color: "border-[var(--ma-cardamom)] text-[var(--ma-cardamom)]",
    dot: "bg-[var(--ma-cardamom)]",
  },
  egg: {
    label: "Egg",
    color: "border-[var(--ma-turmeric)] text-[var(--ma-turmeric-ink)]",
    dot: "bg-[var(--ma-turmeric)]",
  },
  meat: {
    label: "Non-veg",
    color: "border-[var(--ma-error)] text-[var(--ma-error)]",
    dot: "bg-[var(--ma-error)]",
    triangle: true,
  },
};

const spiceLabels: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: "Mild",
  2: "Gentle",
  3: "Medium",
  4: "Spicy",
  5: "Fiery",
};

const commerceReasonText: Record<string, string> = {
  closed: "Restaurant is currently closed",
  outside_city: "Outside your selected delivery city",
  diet: "Does not match your dietary preference",
  allergen: "Lists an allergen you avoid",
  unknown_safety: "Incomplete allergen or diet information",
  budget: "Exceeds your active budget",
  price_changed: "Dish price changed since it was added",
  mixed_restaurants: "Cart can only hold items from one restaurant",
  quantity_limit: "Exceeds the maximum item quantity (99)",
  stale_cart: "Cart changed — refresh before retrying",
  empty_cart: "Add at least one item before previewing",
  confirmation_invalid: "Confirmation token is invalid",
  confirmation_expired: "Order preview expired — request a fresh preview",
  confirmation_used: "This confirmation was already used",
  extra_approval_required: "Orders above ₹2,000 require extra confirmation",
  preview_changed: "Cart or menu changed since preview — refresh preview",
  too_late: "Order can no longer be cancelled after kitchen preparation starts",
  profile_required: "Save your delivery profile before ordering",
};

export function formatCommerceReason(code: string) {
  return commerceReasonText[code] ?? code.replace(/_/g, " ");
}

export function formatAllergenLabel(allergen: string) {
  const normalized = allergen
    .trim()
    .toLowerCase()
    .replace(/[-_\s]+/g, " ");
  if (normalized === "milk" || normalized === "dairy") return "Dairy";
  if (normalized === "peanut" || normalized === "peanuts") return "Peanuts";
  if (normalized === "egg" || normalized === "eggs") return "Eggs";
  if (normalized === "tree nut" || normalized === "tree nuts")
    return "Tree Nuts";
  return normalized
    .split(" ")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function DietaryMark({
  kind,
  showLabel = false,
}: {
  kind: DishKind;
  showLabel?: boolean;
}) {
  if (!kind) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded border border-[var(--ma-border)] bg-[var(--ma-paper)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--ma-muted)]"
        aria-label="Diet information missing"
      >
        ?{showLabel && <span>Unverified</span>}
      </span>
    );
  }

  const normalized = kind === "nonveg" ? "meat" : kind;
  const meta = kindMeta[normalized];

  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 align-middle">
      <span
        role="img"
        aria-label={meta.label}
        className={`inline-flex h-[15px] w-[15px] items-center justify-center rounded-[3px] border ${meta.color} bg-white`}
      >
        {meta.triangle ? (
          <svg
            viewBox="0 0 10 10"
            width={8}
            height={8}
            aria-hidden="true"
            className="fill-[var(--ma-error)]"
          >
            <polygon points="5,1.2 9,8.5 1,8.5" />
          </svg>
        ) : (
          <span className={`h-[7px] w-[7px] rounded-full ${meta.dot}`} />
        )}
      </span>
      {showLabel && (
        <span className="text-xs font-semibold text-[var(--ma-muted)]">
          {meta.label}
        </span>
      )}
    </span>
  );
}

export function JainBadge({
  jain,
  compact = false,
}: {
  jain?: boolean | null;
  compact?: boolean;
}) {
  if (jain !== true) return null;

  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#BFE2CE] bg-[var(--ma-cardamom-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ma-cardamom)]">
      <Sprout size={12} aria-hidden="true" />
      <span>{compact ? "Jain" : "Jain-friendly"}</span>
    </span>
  );
}

export function SpiceLevelIndicator({
  level,
  compact = false,
}: {
  level?: SpiceLevel;
  compact?: boolean;
}) {
  if (!level) return null;
  const label = spiceLabels[level];

  return (
    <span
      role="img"
      aria-label={`Spice level ${level} of 5 (${label})`}
      title={`Spice level ${level}/5 · ${label}`}
      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#EFE2D5] bg-[var(--ma-paper)] px-2 py-0.5 text-[11px] font-medium text-[var(--ma-muted)]"
    >
      <Flame
        size={12}
        aria-hidden="true"
        className="text-[var(--ma-primary)]"
      />
      <span className="inline-flex items-center gap-0.5" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((step) => (
          <span
            key={step}
            className={`h-1.5 w-1.5 rounded-full ${
              step <= level ? "bg-[var(--ma-primary)]" : "bg-[#DFD7CC]"
            }`}
          />
        ))}
      </span>
      {!compact && (
        <span className="ml-0.5 font-semibold text-[var(--ma-ink)]">
          {label}
        </span>
      )}
    </span>
  );
}

export function PriceBandIndicator({ band }: { band?: PriceBand | null }) {
  if (!band) return null;

  return (
    <span
      aria-label={`Price tier ${band} of 4`}
      title={`Price tier ${band} of 4`}
      className="ma-nums inline-flex items-center text-xs font-bold tracking-tight"
    >
      {[1, 2, 3, 4].map((tier) => (
        <span
          key={tier}
          aria-hidden="true"
          className={tier <= band ? "text-[var(--ma-ink)]" : "text-[#D4CBC0]"}
        >
          ₹
        </span>
      ))}
    </span>
  );
}

export function RatingBadge({ rating }: { rating?: number | null }) {
  if (rating === null || rating === undefined || !Number.isFinite(rating)) {
    return null;
  }

  return (
    <span
      aria-label={`Rated ${rating.toFixed(1)} out of 5`}
      className="ma-nums inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--ma-turmeric-tint)] px-2 py-0.5 text-xs font-bold text-[var(--ma-turmeric-ink)]"
    >
      <Star
        size={12}
        aria-hidden="true"
        className="fill-[var(--ma-turmeric)] text-[var(--ma-turmeric)]"
      />
      <span>{rating.toFixed(1)}</span>
    </span>
  );
}

export function PriceDisplay({
  paise,
  size = "md",
  className = "",
}: {
  paise: number;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const sizeClass =
    size === "sm"
      ? "text-sm font-semibold"
      : size === "lg"
        ? "text-lg font-bold"
        : "text-base font-bold";

  return (
    <span
      className={`ma-nums tracking-[-0.02em] text-[var(--ma-ink)] ${sizeClass} ${className}`}
    >
      {rupees(paise)}
    </span>
  );
}

export function EtaDisplay({
  etaMinutes,
  prepMinutes,
  travelMinutes,
  distanceKm,
  estimatedDistance = false,
  compact = false,
}: {
  etaMinutes: number;
  prepMinutes?: number;
  travelMinutes?: number;
  distanceKm?: number;
  estimatedDistance?: boolean;
  compact?: boolean;
}) {
  const breakdownParts: string[] = [];
  if (prepMinutes !== undefined && travelMinutes !== undefined) {
    breakdownParts.push(`${prepMinutes}m prep + ${travelMinutes}m travel`);
  }
  if (distanceKm !== undefined) {
    breakdownParts.push(
      estimatedDistance
        ? `est. ${distanceKm.toFixed(1)} km`
        : `${distanceKm.toFixed(1)} km`,
    );
  }
  const breakdown = breakdownParts.join(" · ") || undefined;

  return (
    <span
      title={breakdown}
      className="ma-nums inline-flex items-center gap-1 text-xs font-medium text-[var(--ma-muted)]"
    >
      <Clock
        size={13}
        aria-hidden="true"
        className="text-[var(--ma-primary)]"
      />
      <span>{etaMinutes} min</span>
      {estimatedDistance && (
        <span className="rounded bg-[var(--ma-paper)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ma-muted)]">
          est.
        </span>
      )}
      {!compact && breakdown && (
        <span className="text-[11px] text-[#7D766E]">({breakdown})</span>
      )}
    </span>
  );
}

export function EligibilityBadges({
  eligible,
  matches,
  exclusions,
  layout = "pills",
}: {
  eligible: boolean;
  matches: string[];
  exclusions: string[];
  layout?: "pills" | "list";
}) {
  const items = eligible ? matches : exclusions;
  if (!items.length) return null;

  if (layout === "list") {
    return (
      <ul className="mt-2 space-y-1">
        {items.map((reason) => (
          <li
            key={reason}
            className={`flex items-start gap-1.5 text-xs leading-relaxed ${
              eligible
                ? "text-[var(--ma-cardamom)]"
                : "font-medium text-[var(--ma-error)]"
            }`}
          >
            {eligible ? (
              <CheckCircle2
                size={14}
                aria-hidden="true"
                className="mt-0.5 shrink-0"
              />
            ) : (
              <XCircle
                size={14}
                aria-hidden="true"
                className="mt-0.5 shrink-0"
              />
            )}
            <span>{reason}</span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul className="mt-2 flex flex-wrap gap-1.5">
      {items.map((reason) => (
        <li
          key={reason}
          className={`inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium sm:px-2.5 sm:text-xs ${
            eligible
              ? "bg-[var(--ma-cardamom-tint)] text-[var(--ma-cardamom)]"
              : "bg-[var(--ma-error-tint)] text-[var(--ma-error)]"
          }`}
        >
          {eligible ? (
            <CheckCircle2 size={13} aria-hidden="true" className="shrink-0" />
          ) : (
            <XCircle size={13} aria-hidden="true" className="shrink-0" />
          )}
          <span className="break-words">{reason}</span>
        </li>
      ))}
    </ul>
  );
}

export function PreferenceStrip({
  summary,
  budgetScope,
  onEditPreferences,
}: {
  summary: ActivePreferenceSummary;
  budgetScope?: ActiveBudgetScope | null;
  onEditPreferences?: () => void;
}) {
  const allergenText =
    summary.allergens.length > 0
      ? `Avoid ${summary.allergens.map(formatAllergenLabel).join(", ")}`
      : "No allergens selected";
  const savedBudgetPaise =
    budgetScope?.profileBudgetPaise ?? Math.round(summary.budgetRupees * 100);
  const hasNarrowerLimit = Boolean(
    budgetScope?.conversationLimitPaise !== null &&
    budgetScope?.conversationLimitPaise !== undefined &&
    budgetScope.conversationLimitPaise > 0 &&
    budgetScope.conversationLimitPaise < savedBudgetPaise,
  );
  const limitLabel = budgetScope?.limitSourceLabel?.trim() || "Chat limit";

  return (
    <div
      role="region"
      aria-label="Active dietary preferences"
      className="flex items-start justify-between gap-2.5 rounded-2xl border border-[var(--ma-border)] bg-[var(--ma-surface)] px-3.5 py-2.5 text-xs shadow-2xs sm:items-center"
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1 text-[var(--ma-ink)]">
        <span className="inline-flex items-center gap-1 font-semibold">
          <MapPin
            size={14}
            aria-hidden="true"
            className="text-[var(--ma-primary)]"
          />
          {summary.city}
        </span>
        <span aria-hidden="true" className="text-[#D4CBC0]">
          ·
        </span>
        <span className="inline-flex items-center gap-1 font-semibold text-[var(--ma-cardamom)]">
          <ShieldCheck size={14} aria-hidden="true" />
          {diets[summary.diet]}
        </span>
        <span aria-hidden="true" className="text-[#D4CBC0]">
          ·
        </span>
        <span className="inline-flex items-center gap-1 text-[var(--ma-muted)]">
          {summary.allergens.length > 0 && (
            <ShieldAlert
              size={14}
              aria-hidden="true"
              className="text-[var(--ma-turmeric)]"
            />
          )}
          {allergenText}
        </span>
        <span aria-hidden="true" className="text-[#D4CBC0]">
          ·
        </span>
        <span className="ma-nums inline-flex items-center gap-1 font-semibold">
          <Wallet
            size={14}
            aria-hidden="true"
            className="text-[var(--ma-primary)]"
          />
          {hasNarrowerLimit
            ? `Saved ${rupees(savedBudgetPaise)}`
            : rupees(savedBudgetPaise)}
        </span>
        {hasNarrowerLimit && budgetScope?.conversationLimitPaise && (
          <span className="ma-nums inline-flex items-center gap-1 rounded-full border border-[#EAB965] bg-[var(--ma-turmeric-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ma-turmeric-ink)]">
            <span>
              {limitLabel} {rupees(budgetScope.conversationLimitPaise)}
            </span>
            {budgetScope.remainingAllowancePaise !== null &&
              budgetScope.remainingAllowancePaise !== undefined && (
                <span className="opacity-90">
                  ·{" "}
                  {budgetScope.remainingAllowancePaise < 0
                    ? `${rupees(Math.abs(budgetScope.remainingAllowancePaise))} over`
                    : `${rupees(budgetScope.remainingAllowancePaise)} left`}
                </span>
              )}
          </span>
        )}
        {!hasNarrowerLimit &&
          budgetScope?.remainingAllowancePaise !== null &&
          budgetScope?.remainingAllowancePaise !== undefined &&
          budgetScope.remainingAllowancePaise < 0 && (
            <span className="ma-nums inline-flex items-center rounded-full bg-[var(--ma-error-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ma-error)]">
              {rupees(Math.abs(budgetScope.remainingAllowancePaise))} over
              budget
            </span>
          )}
        {budgetScope?.itemLimitPaise !== null &&
          budgetScope?.itemLimitPaise !== undefined &&
          budgetScope.itemLimitPaise > 0 && (
            <span className="ma-nums inline-flex items-center rounded-full border border-[#EAB965] bg-[var(--ma-turmeric-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ma-turmeric-ink)]">
              Per-dish max {rupees(budgetScope.itemLimitPaise)}
            </span>
          )}
      </div>

      {onEditPreferences && (
        <button
          type="button"
          onClick={onEditPreferences}
          className="inline-flex min-h-9 shrink-0 items-center rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] px-3 text-xs font-semibold text-[var(--ma-ink)] transition-colors hover:border-[var(--ma-primary)] hover:text-[var(--ma-primary)]"
        >
          Edit
        </button>
      )}
    </div>
  );
}
