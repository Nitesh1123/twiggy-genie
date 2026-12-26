"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Minus,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShoppingBag,
  Store,
  Trash2,
  X,
} from "lucide-react";
import { rupees } from "@/lib/preferences";
import {
  DietaryMark,
  EtaDisplay,
  JainBadge,
  PriceDisplay,
  resolveBudgetDisplay,
} from "./indicators";
import type {
  ActiveBudgetScope,
  CartItem,
  DeliverySummary,
  FeedbackAction,
  OrderPreviewSummary,
  PlacedOrderSummary,
  WorkspaceBanner,
} from "./types";

export function QuantityControl({
  label,
  quantity,
  onChange,
  disabled = false,
  pending = false,
}: {
  label: string;
  quantity: number;
  onChange: (next: number) => void;
  disabled?: boolean;
  pending?: boolean;
}) {
  return (
    <div className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] p-0.5">
      <button
        type="button"
        disabled={disabled || pending}
        aria-label={quantity <= 1 ? `Remove ${label}` : `Decrease ${label}`}
        onClick={() => onChange(quantity - 1)}
        className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--ma-ink)] transition-colors hover:bg-white sm:h-9 sm:w-9"
      >
        {quantity <= 1 ? (
          <Trash2
            size={14}
            aria-hidden="true"
            className="text-[var(--ma-error)]"
          />
        ) : (
          <Minus size={14} aria-hidden="true" />
        )}
      </button>
      <span className="ma-nums min-w-[2ch] text-center text-sm font-bold text-[var(--ma-ink)]">
        {pending ? (
          <Loader2
            size={14}
            aria-label="Updating quantity"
            className="mx-auto animate-spin text-[var(--ma-primary)]"
          />
        ) : (
          quantity
        )}
      </span>
      <button
        type="button"
        disabled={disabled || pending}
        aria-label={`Increase ${label}`}
        onClick={() => onChange(quantity + 1)}
        className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--ma-ink)] transition-colors hover:bg-white sm:h-9 sm:w-9"
      >
        <Plus size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

export function CartItemRow({
  item,
  onQuantityChange,
  onSubstitute,
  disabled = false,
  pending = false,
}: {
  item: CartItem;
  onQuantityChange?: (itemId: string, next: number) => void;
  onSubstitute?: (itemId: string) => void;
  disabled?: boolean;
  pending?: boolean;
}) {
  return (
    <li
      className={`flex items-start justify-between gap-3 py-3 transition-opacity ${
        pending ? "opacity-70" : ""
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          {item.kind !== undefined && (
            <span className="mt-0.5 shrink-0">
              <DietaryMark kind={item.kind} />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="break-words text-sm font-semibold leading-snug text-[var(--ma-ink)]">
                {item.name}
              </p>
              <JainBadge jain={item.jain} compact />
            </div>
            {item.substitutedFrom && (
              <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ma-cardamom)]">
                <ArrowLeftRight size={11} aria-hidden="true" />
                <span>Replaced {item.substitutedFrom}</span>
              </p>
            )}
          </div>
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--ma-muted)]">
          <PriceDisplay paise={item.unitPricePaise * item.quantity} size="sm" />
          {item.quantity > 1 && (
            <span className="ma-nums text-[11px]">
              ({rupees(item.unitPricePaise)} each)
            </span>
          )}
          {item.allergensNote && <span>· {item.allergensNote}</span>}
        </div>

        {onSubstitute && (
          <button
            type="button"
            disabled={disabled || pending}
            onClick={() => onSubstitute(item.itemId)}
            className="mt-1 inline-flex min-h-10 items-center gap-1 text-xs font-semibold text-[var(--ma-primary)] hover:underline"
          >
            <ArrowLeftRight size={12} aria-hidden="true" />
            <span>Swap item</span>
          </button>
        )}
      </div>

      {onQuantityChange ? (
        <QuantityControl
          label={item.name}
          quantity={item.quantity}
          disabled={disabled}
          pending={pending}
          onChange={(next) => onQuantityChange(item.itemId, next)}
        />
      ) : (
        <span className="ma-nums shrink-0 rounded-full bg-[var(--ma-paper)] px-2.5 py-1 text-xs font-bold text-[var(--ma-ink)]">
          ×{item.quantity}
        </span>
      )}
    </li>
  );
}

function useExpiryCountdown(expiresAtIso?: string) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!expiresAtIso) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [expiresAtIso]);

  if (!expiresAtIso) return null;
  const remainingSec = Math.max(
    0,
    Math.floor((new Date(expiresAtIso).getTime() - now) / 1000),
  );
  return {
    expired: remainingSec <= 0,
    formatted: `${Math.floor(remainingSec / 60)}:${String(remainingSec % 60).padStart(2, "0")}`,
  };
}

export function HighValueConfirmation({
  totalPaise,
  checked,
  onChange,
  disabled = false,
}: {
  totalPaise: number;
  checked: boolean;
  onChange: (approved: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="region"
      aria-label="Additional high-value order approval"
      className="rounded-xl border border-[#EAB965] bg-[var(--ma-turmeric-tint)] p-3.5 text-xs text-[var(--ma-turmeric-ink)]"
    >
      <div className="flex items-start gap-2">
        <ShieldAlert
          size={16}
          aria-hidden="true"
          className="mt-0.5 shrink-0 text-[var(--ma-turmeric)]"
        />
        <div className="space-y-1">
          <p className="font-bold">Additional approval required above ₹2,000</p>
          <p className="leading-relaxed">
            Your verified order total is{" "}
            <strong className="ma-nums">{rupees(totalPaise)}</strong>. Confirm
            explicitly before submitting to the restaurant.
          </p>
        </div>
      </div>

      <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-[#EBD2A3] bg-white px-3 py-2 font-semibold text-[var(--ma-ink)]">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4 shrink-0 accent-[var(--ma-primary)]"
        />
        <span>
          I approve placing this {rupees(totalPaise)} order above ₹2,000.
        </span>
      </label>
    </div>
  );
}

export function OrderPreviewCard({
  preview,
  cartRevision,
  delivery,
  onConfirmOrder,
  onCancelPreview,
  onRefreshPreview,
  placing = false,
  busy = false,
}: {
  preview: OrderPreviewSummary;
  cartRevision?: number;
  delivery?: DeliverySummary;
  onConfirmOrder?: (confirmationId: string, highValueApproved: boolean) => void;
  onCancelPreview?: () => void;
  onRefreshPreview?: () => void;
  placing?: boolean;
  busy?: boolean;
}) {
  const [highValueApproved, setHighValueApproved] = useState(false);
  const countdown = useExpiryCountdown(preview.expiresAtIso);
  const expired = countdown?.expired ?? false;
  const cartChanged =
    cartRevision !== undefined && cartRevision !== preview.revision;
  const effectiveDelivery = preview.delivery ?? delivery;
  const isHighValueFirstStage =
    preview.approvalPhase === "confirm" &&
    (preview.requiresHighValueConfirmation || preview.totalPaise > 200_000);
  const needsExtraCheckbox =
    preview.approvalPhase === "extra" ||
    (preview.approvalPhase === undefined &&
      preview.requiresHighValueConfirmation);
  const blockedByHighValue = needsExtraCheckbox && !highValueApproved;
  const canPlace =
    !expired &&
    !cartChanged &&
    !busy &&
    !placing &&
    !blockedByHighValue &&
    Boolean(onConfirmOrder);

  return (
    <section
      aria-label="Order approval summary"
      className="ma-enter space-y-3.5 rounded-2xl border border-[#E5BEA0] bg-[var(--ma-tint)] p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--ma-primary)]">
            Awaiting your approval
          </p>
          <h3 className="break-words text-sm font-bold text-[var(--ma-ink)]">
            {preview.restaurantName}
          </h3>
        </div>
        {countdown && (
          <span
            className={`ma-nums inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
              expired
                ? "bg-[var(--ma-error-tint)] text-[var(--ma-error)]"
                : "border border-[#EAD3BF] bg-white text-[var(--ma-ink)]"
            }`}
          >
            <Clock size={12} aria-hidden="true" />
            <span>
              {expired ? "Preview expired" : `Expires ${countdown.formatted}`}
            </span>
          </span>
        )}
      </div>

      {/* Exact items & quantities summary */}
      <ul className="divide-y divide-[#EBD5C2] rounded-xl border border-[#ECD6C2] bg-white/85 px-3 py-1 text-xs">
        {preview.items.map((item) => (
          <li
            key={item.itemId}
            className="flex items-baseline justify-between gap-2 py-2"
          >
            <span className="min-w-0 flex-1 break-words font-medium text-[var(--ma-ink)]">
              <span className="ma-nums mr-1.5 font-bold text-[var(--ma-primary-hover)]">
                {item.quantity}×
              </span>
              {item.name}
            </span>
            <PriceDisplay
              paise={item.unitPricePaise * item.quantity}
              size="sm"
              className="shrink-0"
            />
          </li>
        ))}
      </ul>

      {effectiveDelivery && (
        <div className="flex items-start gap-2 rounded-xl bg-white/75 px-3 py-2 text-xs text-[var(--ma-muted)]">
          <MapPin
            size={14}
            aria-hidden="true"
            className="mt-0.5 shrink-0 text-[var(--ma-primary)]"
          />
          <span className="break-words">
            Deliver to{" "}
            <strong className="font-semibold text-[var(--ma-ink)]">
              {effectiveDelivery.address
                ? `${effectiveDelivery.address}, ${effectiveDelivery.city}`
                : effectiveDelivery.city}
            </strong>
          </span>
        </div>
      )}

      {preview.warnings && preview.warnings.length > 0 && (
        <ul
          role="alert"
          className="space-y-1 rounded-xl border border-[#F0CA82] bg-[var(--ma-turmeric-tint)] px-3 py-2 text-xs font-medium text-[var(--ma-turmeric-ink)]"
        >
          {preview.warnings.map((warning) => (
            <li key={warning} className="flex items-start gap-1.5">
              <AlertTriangle
                size={13}
                aria-hidden="true"
                className="mt-0.5 shrink-0 text-[var(--ma-turmeric)]"
              />
              <span>{warning}</span>
            </li>
          ))}
        </ul>
      )}

      {cartChanged && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-[#F0CA82] bg-[var(--ma-turmeric-tint)] px-3 py-2.5 text-xs font-semibold text-[var(--ma-turmeric-ink)]"
        >
          <AlertTriangle
            size={15}
            aria-hidden="true"
            className="mt-0.5 shrink-0 text-[var(--ma-turmeric)]"
          />
          <span>
            Your cart changed after this preview was generated. Refresh the
            order summary to verify the latest total.
          </span>
        </p>
      )}

      <div className="flex items-center justify-between border-y border-[#E9D1BC] py-2.5 text-sm">
        <span className="font-semibold text-[var(--ma-muted)]">
          Verified total
        </span>
        <div className="flex items-center gap-3">
          {preview.etaMinutes !== undefined && (
            <EtaDisplay etaMinutes={preview.etaMinutes} compact />
          )}
          <PriceDisplay paise={preview.totalPaise} size="lg" />
        </div>
      </div>

      {isHighValueFirstStage && !expired && !cartChanged && (
        <p className="flex items-start gap-2 rounded-xl border border-[#EAB965] bg-[var(--ma-turmeric-tint)] px-3 py-2.5 text-xs font-medium text-[var(--ma-turmeric-ink)]">
          <ShieldAlert
            size={15}
            aria-hidden="true"
            className="mt-0.5 shrink-0 text-[var(--ma-turmeric)]"
          />
          <span>
            Orders above ₹2,000 require a second confirmation step. Review the
            summary below, then continue to extra approval.
          </span>
        </p>
      )}

      {needsExtraCheckbox && !expired && !cartChanged && (
        <HighValueConfirmation
          totalPaise={preview.totalPaise}
          checked={highValueApproved}
          onChange={setHighValueApproved}
          disabled={busy || placing}
        />
      )}

      <div className="grid gap-2">
        {expired || cartChanged ? (
          <button
            type="button"
            onClick={onRefreshPreview}
            disabled={busy || placing || !onRefreshPreview}
            className="primary"
          >
            <RefreshCw size={16} aria-hidden="true" />
            <span>
              {expired
                ? "Preview expired · Refresh summary"
                : "Cart changed · Refresh summary"}
            </span>
          </button>
        ) : (
          <button
            type="button"
            disabled={!canPlace}
            onClick={() =>
              onConfirmOrder?.(
                preview.confirmationId,
                needsExtraCheckbox ? highValueApproved : false,
              )
            }
            className="primary"
          >
            {placing ? (
              <Loader2 size={18} aria-hidden="true" className="animate-spin" />
            ) : (
              <CheckCircle2 size={18} aria-hidden="true" />
            )}
            <span>
              {placing
                ? "Placing order…"
                : isHighValueFirstStage
                  ? "Continue to extra approval"
                  : `Approve & place · ${rupees(preview.totalPaise)}`}
            </span>
          </button>
        )}

        {onCancelPreview && (
          <button
            type="button"
            disabled={busy || placing}
            onClick={onCancelPreview}
            className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-[#DFC7B4] bg-white px-4 text-xs font-semibold text-[var(--ma-ink)] transition-colors hover:bg-[var(--ma-paper)]"
          >
            <X size={14} aria-hidden="true" />
            <span>Cancel preview &amp; edit cart</span>
          </button>
        )}
      </div>
    </section>
  );
}

export function OrderConfirmationCard({
  order,
  onTrackOrder,
}: {
  order: PlacedOrderSummary;
  onTrackOrder?: (orderId: string) => void;
}) {
  const shortRef = order.orderId.slice(0, 8).toUpperCase();

  return (
    <section
      aria-label="Order placed successfully"
      className="ma-enter space-y-3 rounded-2xl border border-[#BFE2CE] bg-[var(--ma-cardamom-tint)] p-4 text-[var(--ma-cardamom)]"
    >
      <div className="flex items-start gap-2.5">
        <CheckCircle2
          size={20}
          aria-hidden="true"
          className="mt-0.5 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-[0.05em]">
            Order confirmed · #{shortRef}
          </p>
          <p className="mt-0.5 break-words text-sm font-bold text-[var(--ma-ink)]">
            {order.restaurantName}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#CBE6D6] pt-2.5 text-xs text-[var(--ma-muted)]">
        <PriceDisplay paise={order.totalPaise} size="md" />
        <div className="flex items-center gap-3">
          {order.itemCount !== undefined && (
            <span className="ma-nums font-medium">
              {order.itemCount} {order.itemCount === 1 ? "item" : "items"}
            </span>
          )}
          {order.etaMinutes !== undefined && (
            <EtaDisplay etaMinutes={order.etaMinutes} compact />
          )}
        </div>
      </div>

      {onTrackOrder && (
        <button
          type="button"
          onClick={() => onTrackOrder(order.orderId)}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[var(--ma-cardamom)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#175438]"
        >
          View live tracking
        </button>
      )}
    </section>
  );
}

export interface CartPanelProps {
  restaurantName?: string;
  restaurantOpen?: boolean;
  revision?: number;
  items: CartItem[];
  /** Authoritative backend cart total in integer paise. */
  totalPaise: number;
  warnings?: string[];
  budgetPaise?: number;
  budgetScope?: ActiveBudgetScope | null;
  delivery?: DeliverySummary;
  preview?: OrderPreviewSummary | null;
  placedOrder?: PlacedOrderSummary | null;
  updating?: boolean;
  pendingItemId?: string | null;
  placingOrder?: boolean;
  mutationError?: string | null;
  /** Persistent structured rejection/error feedback displayed directly inside CartPanel & Mobile Drawer. */
  feedback?: WorkspaceBanner | null;
  onQuantityChange?: (itemId: string, next: number) => void;
  onSubstituteItem?: (itemId: string) => void;
  onRefreshCart?: () => void;
  onDismissError?: () => void;
  onFeedbackAction?: (action: FeedbackAction) => void;
  onRequestPreview?: () => void;
  onCancelPreview?: () => void;
  onConfirmOrder?: (confirmationId: string, highValueApproved: boolean) => void;
  onTrackOrder?: (orderId: string) => void;
  busy?: boolean;
}

export function CartPanel({
  restaurantName,
  restaurantOpen = true,
  revision,
  items,
  totalPaise,
  warnings = [],
  budgetPaise,
  budgetScope = null,
  delivery,
  preview,
  placedOrder,
  updating = false,
  pendingItemId = null,
  placingOrder = false,
  mutationError = null,
  feedback = null,
  onQuantityChange,
  onSubstituteItem,
  onRefreshCart,
  onDismissError,
  onFeedbackAction,
  onRequestPreview,
  onCancelPreview,
  onConfirmOrder,
  onTrackOrder,
  busy = false,
}: CartPanelProps) {
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const resolvedBudget =
    budgetPaise !== undefined || budgetScope
      ? resolveBudgetDisplay(
          budgetPaise ?? budgetScope?.profileBudgetPaise ?? 0,
          totalPaise,
          budgetScope,
        )
      : null;
  const remainingPaise = resolvedBudget?.remainingPaise;
  const overBudget = resolvedBudget?.overBudget ?? false;
  const budgetPct = resolvedBudget?.pct ?? 0;
  const isClosed = restaurantOpen === false;
  const disableMutations = busy || updating || placingOrder;

  const isBudgetAlert =
    feedback?.code === "budget" ||
    Boolean(
      feedback &&
      !feedback.code &&
      /budget/i.test(`${feedback.title} ${feedback.message}`),
    );
  const messageAlreadyShowsTotal = Boolean(
    feedback?.message && feedback.message.includes(rupees(totalPaise)),
  );
  const derivedCartStateLine =
    feedback?.detail ??
    (isBudgetAlert && items.length > 0 && !messageAlreadyShowsTotal
      ? remainingPaise !== undefined && remainingPaise >= 0 && resolvedBudget
        ? `Your cart is still ${rupees(totalPaise)} (${rupees(remainingPaise)} left in your ${rupees(resolvedBudget.activeLimitPaise)} budget).`
        : `Your cart is still ${rupees(totalPaise)}.`
      : undefined);

  return (
    <aside
      aria-label="Live cart and checkout"
      aria-busy={disableMutations || undefined}
      className="min-w-0 rounded-[22px] border border-[var(--ma-border)] bg-[var(--ma-surface)] p-4 shadow-xs sm:p-5"
    >
      <div className="flex items-start justify-between gap-2 border-b border-[var(--ma-border)] pb-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ma-tint)] text-[var(--ma-primary)]">
            <ShoppingBag size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="ma-display text-lg font-semibold leading-tight text-[var(--ma-ink)]">
              Your cart
            </h2>
            {restaurantName && (
              <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-[var(--ma-muted)]">
                <Store size={12} aria-hidden="true" className="shrink-0" />
                <span className="truncate">{restaurantName}</span>
              </p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {updating && (
            <Loader2
              size={14}
              aria-label="Updating cart"
              className="animate-spin text-[var(--ma-primary)]"
            />
          )}
          <span className="ma-nums rounded-full bg-[var(--ma-paper)] px-2.5 py-1 text-xs font-bold text-[var(--ma-ink)]">
            {itemCount} {itemCount === 1 ? "item" : "items"}
          </span>
        </div>
      </div>

      {(feedback || mutationError) && (
        <div
          role="alert"
          aria-live="assertive"
          className={`ma-enter mt-3.5 space-y-2.5 rounded-xl border px-3.5 py-3 text-xs ${
            feedback?.kind === "warning" && !isBudgetAlert
              ? "border-[#EAB965] bg-[var(--ma-turmeric-tint)] text-[var(--ma-turmeric-ink)]"
              : "border-[#F5C2BE] bg-[var(--ma-error-tint)] text-[var(--ma-error)]"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-start gap-2">
              {feedback?.kind === "warning" && !isBudgetAlert ? (
                <AlertTriangle
                  size={15}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0 text-[var(--ma-turmeric)]"
                />
              ) : (
                <AlertCircle
                  size={15}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0"
                />
              )}
              <div className="min-w-0 space-y-1">
                {feedback?.title && (
                  <p className="font-bold leading-snug">{feedback.title}</p>
                )}
                <p className="break-words font-medium leading-relaxed">
                  {feedback?.message ?? mutationError}
                </p>
                {derivedCartStateLine && (
                  <p className="ma-nums break-words leading-relaxed opacity-95">
                    {derivedCartStateLine}
                  </p>
                )}
              </div>
            </div>
            {onDismissError && (
              <button
                type="button"
                aria-label="Dismiss cart alert"
                onClick={onDismissError}
                className="-mr-1 -mt-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-current/75 transition-colors hover:bg-black/5 hover:text-current"
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2 pl-5">
            {feedback?.actions && feedback.actions.length > 0 ? (
              feedback.actions.map((action) =>
                action.href ? (
                  <Link
                    key={`${action.id}-${action.label}`}
                    href={action.href}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[var(--ma-ink)] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#3A3531]"
                  >
                    <span>{action.label}</span>
                  </Link>
                ) : (
                  <button
                    key={`${action.id}-${action.label}`}
                    type="button"
                    disabled={
                      disableMutations &&
                      action.id !== "dismiss" &&
                      action.id !== "keep_cart"
                    }
                    onClick={() => {
                      if (
                        action.id === "dismiss" ||
                        action.id === "keep_cart"
                      ) {
                        onDismissError?.();
                        return;
                      }
                      onFeedbackAction?.(action);
                    }}
                    className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors ${
                      action.id === "dismiss" || action.id === "keep_cart"
                        ? "border border-current/20 bg-white/70 text-[var(--ma-ink)] hover:bg-white"
                        : "border border-current/30 bg-white text-current hover:bg-white/90"
                    }`}
                  >
                    {action.id === "refresh_cart" ||
                    action.id === "refresh_preview" ||
                    action.id === "retry" ? (
                      <RefreshCw size={12} aria-hidden="true" />
                    ) : null}
                    <span>{action.label}</span>
                  </button>
                ),
              )
            ) : (
              <>
                {onRefreshCart && (
                  <button
                    type="button"
                    disabled={disableMutations}
                    onClick={onRefreshCart}
                    className="inline-flex min-h-10 items-center gap-1 rounded-full border border-current/30 bg-white px-3 text-xs font-semibold text-current hover:bg-white/90"
                  >
                    <RefreshCw size={12} aria-hidden="true" />
                    <span>Refresh cart</span>
                  </button>
                )}
                {onDismissError && (
                  <button
                    type="button"
                    onClick={onDismissError}
                    className="inline-flex min-h-10 items-center rounded-full px-3 text-xs font-semibold text-[var(--ma-ink)] hover:bg-black/5"
                  >
                    Dismiss
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {isClosed && items.length > 0 && (
        <div
          role="alert"
          className="mt-3.5 flex items-start gap-2 rounded-xl border border-[#F5C2BE] bg-[var(--ma-error-tint)] px-3.5 py-2.5 text-xs font-semibold text-[var(--ma-error)]"
        >
          <AlertCircle
            size={15}
            aria-hidden="true"
            className="mt-0.5 shrink-0"
          />
          <span>
            This restaurant is currently closed. Checkout is unavailable until
            it reopens or you choose an open kitchen.
          </span>
        </div>
      )}

      {warnings.length > 0 && !preview && (
        <ul
          role="status"
          className="mt-3.5 space-y-1 rounded-xl border border-[#F0CA82] bg-[var(--ma-turmeric-tint)] px-3 py-2.5 text-xs font-medium text-[var(--ma-turmeric-ink)]"
        >
          {warnings.map((w) => (
            <li key={w} className="flex items-start gap-1.5">
              <AlertTriangle
                size={13}
                aria-hidden="true"
                className="mt-0.5 shrink-0 text-[var(--ma-turmeric)]"
              />
              <span>{w}</span>
            </li>
          ))}
        </ul>
      )}

      {placedOrder && (
        <div className="mt-4">
          <OrderConfirmationCard
            order={placedOrder}
            onTrackOrder={onTrackOrder}
          />
        </div>
      )}

      {items.length === 0 ? (
        !placedOrder && (
          <div className="mt-4 rounded-2xl border border-dashed border-[#E2D8CA] bg-[var(--ma-paper)] px-4 py-6 text-center">
            <span className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#ECD8C6] bg-[var(--ma-tint)] text-[var(--ma-primary)]">
              <ShoppingBag size={20} aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-semibold text-[var(--ma-ink)]">
              Your cart is empty
            </p>
            <p className="mx-auto mt-1 max-w-[28ch] text-xs leading-relaxed text-[var(--ma-muted)]">
              Recommendations stay in chat until you add them. Tap Add on a dish
              or ask Genie to start building an order.
            </p>
            <p className="mt-3 border-t border-[#EAE2D6] pt-2.5 text-[11px] font-medium text-[var(--ma-muted)]">
              Nothing is placed until you approve the verified order summary.
            </p>
          </div>
        )
      ) : (
        <div className="mt-3 space-y-4">
          <ul className="divide-y divide-[#F1EBE2]">
            {items.map((item) => (
              <CartItemRow
                key={item.itemId}
                item={item}
                onQuantityChange={onQuantityChange}
                onSubstitute={onSubstituteItem}
                disabled={disableMutations}
                pending={pendingItemId === item.itemId}
              />
            ))}
          </ul>

          {resolvedBudget && (
            <div className="space-y-1.5 rounded-xl bg-[var(--ma-paper)] p-3">
              <div className="ma-nums flex items-center justify-between gap-2 text-xs font-semibold">
                <span className="text-[var(--ma-muted)]">
                  {resolvedBudget.hasNarrowerChatLimit
                    ? `${resolvedBudget.limitLabel} (${rupees(resolvedBudget.activeLimitPaise)})`
                    : "Budget check"}
                </span>
                <span
                  className={
                    overBudget
                      ? "text-[var(--ma-error)]"
                      : "text-[var(--ma-cardamom)]"
                  }
                >
                  {overBudget
                    ? `${rupees(Math.abs(remainingPaise!))} over ${resolvedBudget.hasNarrowerChatLimit ? "limit" : "budget"}`
                    : `${rupees(remainingPaise!)} remaining`}
                </span>
              </div>
              {resolvedBudget.hasNarrowerChatLimit && (
                <p className="ma-nums text-[11px] text-[var(--ma-muted)]">
                  Saved profile budget {rupees(resolvedBudget.savedBudgetPaise)}{" "}
                  · Narrower conversational limit active
                </p>
              )}
              <div className="h-2 overflow-hidden rounded-full bg-[#E8E0D4]">
                <div
                  className={`h-full rounded-full transition-all ${
                    overBudget
                      ? "bg-[var(--ma-error)]"
                      : "bg-[var(--ma-cardamom)]"
                  }`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-[var(--ma-border)] pt-3">
            <div>
              <span className="text-sm font-semibold text-[var(--ma-muted)]">
                Cart total
              </span>
              {totalPaise > 200_000 && !preview && (
                <p className="text-[11px] font-medium text-[var(--ma-turmeric-ink)]">
                  Extra approval required above ₹2,000
                </p>
              )}
            </div>
            <PriceDisplay paise={totalPaise} size="lg" />
          </div>

          {preview ? (
            <OrderPreviewCard
              preview={preview}
              cartRevision={revision}
              delivery={delivery}
              onConfirmOrder={onConfirmOrder}
              onCancelPreview={onCancelPreview}
              onRefreshPreview={onRequestPreview}
              placing={placingOrder}
              busy={busy || updating}
            />
          ) : (
            <button
              type="button"
              disabled={disableMutations || isClosed || !onRequestPreview}
              onClick={onRequestPreview}
              className="primary"
            >
              {updating ? (
                <>
                  <Loader2
                    size={16}
                    aria-hidden="true"
                    className="animate-spin"
                  />
                  <span>Updating cart…</span>
                </>
              ) : isClosed ? (
                <span>Restaurant closed</span>
              ) : (
                <span>Review order summary</span>
              )}
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
