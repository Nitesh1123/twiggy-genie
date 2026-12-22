"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowDown,
  ChevronUp,
  LogIn,
  RefreshCw,
  ShoppingBag,
  X,
} from "lucide-react";
import { rupees } from "@/lib/preferences";
import {
  AppHeader,
  type AppHeaderNavItem,
} from "@/components/shell/app-header";
import { isCartScopedBanner } from "./adapters";
import { CartPanel } from "./cart-panel";
import {
  AssistantMessage,
  AssistantTurnSkeleton,
  EmptyConversationState,
  MessageComposer,
  UserMessage,
} from "./chat-thread";
import { PreferenceStrip } from "./indicators";
import type {
  ActivePreferenceSummary,
  CartItem,
  ChatTurn,
  ClarificationChoice,
  DeliverySummary,
  FeedbackAction,
  OrderPreviewSummary,
  PlacedOrderSummary,
  WorkspaceBanner,
} from "./types";

export interface MobileNavItem {
  label: string;
  href: string;
  active?: boolean;
  icon: React.ReactNode;
}

export interface ConversationalShellProps {
  preferences: ActivePreferenceSummary;
  turns: ChatTurn[];
  cartItems: CartItem[];
  /** Authoritative backend cart total in integer paise. */
  cartTotalPaise: number;
  cartRevision?: number;
  cartRestaurantName?: string;
  cartRestaurantOpen?: boolean;
  cartWarnings?: string[];
  cartUpdating?: boolean;
  cartMutationError?: string | null;
  cartFeedback?: WorkspaceBanner | null;
  pendingItemId?: string | null;
  orderPreview?: OrderPreviewSummary | null;
  placedOrder?: PlacedOrderSummary | null;
  placingOrder?: boolean;
  delivery?: DeliverySummary;
  banner?: WorkspaceBanner | null;
  awaitingReply?: boolean;
  streaming?: boolean;
  suggestions?: readonly string[];
  headerNav?: AppHeaderNavItem[];
  mobileNav?: MobileNavItem[];
  account?: boolean;
  signOutAction?: () => void | Promise<void>;
  onEditPreferences?: () => void;
  onSendMessage?: (text: string) => void;
  onStopStream?: () => void;
  onRetryTurn?: (turnId: string) => void;
  onRetryBanner?: () => void;
  onAddDish?: (dishId: string) => void;
  onDishQuantityChange?: (dishId: string, next: number) => void;
  onSelectRestaurant?: (restaurantId: string) => void;
  onCartQuantityChange?: (itemId: string, next: number) => void;
  onSubstituteItem?: (itemId: string) => void;
  onRefreshCart?: () => void;
  onDismissCartError?: () => void;
  onFeedbackAction?: (action: FeedbackAction) => void;
  onRequestPreview?: () => void;
  onCancelPreview?: () => void;
  onConfirmOrder?: (confirmationId: string, highValueApproved: boolean) => void;
  onTrackOrder?: (orderId: string) => void;
  onCancelOrder?: (orderId: string) => void;
  onRefreshOrder?: (orderId: string) => void;
  onSelectClarification?: (option: string) => void;
  onSelectClarificationChoice?: (choice: ClarificationChoice) => void;
  composerDisabled?: boolean;
  hinglishEnabled?: boolean;
  voiceEnabled?: boolean;
  onVoiceTrigger?: () => void;
  busy?: boolean;
  fixtureBanner?: string;
}

function WorkspaceAlertBanner({
  banner,
  onRetry,
  onAction,
  onDismiss,
  busy,
}: {
  banner: WorkspaceBanner;
  onRetry?: () => void;
  onAction?: (action: FeedbackAction) => void;
  onDismiss?: () => void;
  busy?: boolean;
}) {
  const isError =
    banner.kind === "provider_error" ||
    banner.kind === "session_expired" ||
    banner.kind === "network_offline" ||
    banner.code === "budget";

  return (
    <div
      role="alert"
      className={`ma-enter flex flex-wrap items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
        isError
          ? "border-[#F5C2BE] bg-[var(--ma-error-tint)] text-[var(--ma-error)]"
          : "border-[#F0CA82] bg-[var(--ma-turmeric-tint)] text-[var(--ma-turmeric-ink)]"
      }`}
    >
      <div className="flex min-w-[min(100%,280px)] flex-1 items-start gap-2.5">
        <AlertCircle size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
        <div className="min-w-0 space-y-0.5">
          <p className="font-bold">{banner.title}</p>
          <p className="break-words text-xs leading-relaxed">
            {banner.message}
          </p>
          {banner.detail && (
            <p className="ma-nums break-words text-xs leading-relaxed opacity-95">
              {banner.detail}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {banner.actionHref && banner.actionLabel && (
          <Link
            href={banner.actionHref}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--ma-ink)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#3A3531]"
          >
            <LogIn size={14} aria-hidden="true" />
            <span>{banner.actionLabel}</span>
          </Link>
        )}
        {banner.actions
          ?.filter((a) => a.id !== "sign_in")
          .map((action) => (
            <button
              key={`${action.id}-${action.label}`}
              type="button"
              disabled={
                busy && action.id !== "dismiss" && action.id !== "keep_cart"
              }
              onClick={() => onAction?.(action)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-current/25 bg-white px-3.5 text-xs font-semibold hover:bg-black/[0.02]"
            >
              {(action.id === "retry" ||
                action.id === "refresh_cart" ||
                action.id === "refresh_preview") && (
                <RefreshCw size={13} aria-hidden="true" />
              )}
              <span>{action.label}</span>
            </button>
          ))}
        {banner.canRetry &&
          onRetry &&
          !banner.actions?.some((a) => a.id === "retry") && (
            <button
              type="button"
              disabled={busy}
              onClick={onRetry}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-current/25 bg-white px-4 text-xs font-semibold hover:bg-black/[0.02]"
            >
              <RefreshCw size={13} aria-hidden="true" />
              <span>Try again</span>
            </button>
          )}
        {onDismiss &&
          banner.kind !== "session_expired" &&
          !banner.actions?.some(
            (a) => a.id === "dismiss" || a.id === "keep_cart",
          ) && (
            <button
              type="button"
              aria-label="Dismiss alert"
              onClick={onDismiss}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-current/75 hover:bg-black/5 hover:text-current"
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
      </div>
    </div>
  );
}

export function ConversationalShell({
  preferences,
  turns,
  cartItems,
  cartTotalPaise,
  cartRevision,
  cartRestaurantName,
  cartRestaurantOpen = true,
  cartWarnings,
  cartUpdating = false,
  cartMutationError = null,
  cartFeedback = null,
  pendingItemId = null,
  orderPreview,
  placedOrder,
  placingOrder = false,
  delivery,
  banner = null,
  awaitingReply = false,
  streaming = false,
  suggestions,
  headerNav,
  mobileNav,
  account = false,
  signOutAction,
  onEditPreferences,
  onSendMessage,
  onStopStream,
  onRetryTurn,
  onRetryBanner,
  onAddDish,
  onDishQuantityChange,
  onSelectRestaurant,
  onCartQuantityChange,
  onSubstituteItem,
  onRefreshCart,
  onDismissCartError,
  onFeedbackAction,
  onRequestPreview,
  onCancelPreview,
  onConfirmOrder,
  onTrackOrder,
  onCancelOrder,
  onRefreshOrder,
  onSelectClarification,
  onSelectClarificationChoice,
  composerDisabled = false,
  hinglishEnabled = false,
  voiceEnabled = false,
  onVoiceTrigger,
  busy = false,
  fixtureBanner,
}: ConversationalShellProps) {
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [hasUnseenBelow, setHasUnseenBelow] = useState(false);
  const [dismissedBanner, setDismissedBanner] =
    useState<WorkspaceBanner | null>(null);

  const threadEndRef = useRef<HTMLDivElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  const cartTriggerRef = useRef<HTMLButtonElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const isNearBottomRef = useRef(true);
  const followLatestRef = useRef(false);
  const prevScrollYRef = useRef(0);

  const lastTurn = turns[turns.length - 1];
  const lastTurnKey = lastTurn
    ? `${turns.length}:${lastTurn.id}:${lastTurn.streaming ? "1" : "0"}:${lastTurn.content.length}:${lastTurn.recommendations?.length ?? 0}:${lastTurn.clarificationChoices?.length ?? 0}:${Boolean(lastTurn.orderTracking)}`
    : "";
  const prevLastTurnKeyRef = useRef(lastTurnKey);

  function markFollowLatest() {
    followLatestRef.current = true;
    setHasUnseenBelow(false);
  }

  const handleSendMessage = onSendMessage
    ? (text: string) => {
        markFollowLatest();
        onSendMessage(text);
      }
    : undefined;
  const handleSelectClarification = onSelectClarification
    ? (opt: string) => {
        markFollowLatest();
        onSelectClarification(opt);
      }
    : undefined;
  const handleSelectClarificationChoice = onSelectClarificationChoice
    ? (choice: ClarificationChoice) => {
        markFollowLatest();
        onSelectClarificationChoice(choice);
      }
    : undefined;
  const handleAddDish = onAddDish
    ? (dishId: string) => {
        markFollowLatest();
        onAddDish(dishId);
      }
    : undefined;
  const handleSelectRestaurant = onSelectRestaurant
    ? (restaurantId: string) => {
        markFollowLatest();
        onSelectRestaurant(restaurantId);
      }
    : undefined;
  const handleSubstituteItem = onSubstituteItem
    ? (itemId: string) => {
        markFollowLatest();
        onSubstituteItem(itemId);
      }
    : undefined;

  const activeBanner = banner && banner !== dismissedBanner ? banner : null;
  const effectiveCartFeedback =
    cartFeedback ??
    (activeBanner && isCartScopedBanner(activeBanner) ? activeBanner : null);
  const drawerFeedback = cartFeedback ?? activeBanner;
  const liveAnnouncement = effectiveCartFeedback
    ? `${effectiveCartFeedback.title}. ${effectiveCartFeedback.message} ${effectiveCartFeedback.detail ?? ""}`.trim()
    : activeBanner
      ? `${activeBanner.title}. ${activeBanner.message} ${activeBanner.detail ?? ""}`.trim()
      : (cartMutationError ?? "");

  function dismissActiveAlerts() {
    if (banner) setDismissedBanner(banner);
    onDismissCartError?.();
  }

  function handleFeedbackAction(action: FeedbackAction) {
    if (action.id === "dismiss" || action.id === "keep_cart") {
      dismissActiveAlerts();
      return;
    }
    if (onFeedbackAction) {
      onFeedbackAction(action);
      return;
    }
    if (action.id === "edit_budget" || action.id === "edit_preferences") {
      onEditPreferences?.();
      return;
    }
    if (action.id === "refresh_cart") {
      onRefreshCart?.();
      return;
    }
    if (action.id === "refresh_preview") {
      onRequestPreview?.();
      return;
    }
    if (action.id === "retry") {
      onRetryBanner?.();
      return;
    }
    if (action.id === "fresh_search" && action.prompt) {
      setCartDrawerOpen(false);
      markFollowLatest();
      onSendMessage?.(action.prompt);
    }
  }

  const budgetPaise = Math.round(preferences.budgetRupees * 100);
  const remainingBudgetPaise = budgetPaise - cartTotalPaise;
  const itemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const effectiveDelivery: DeliverySummary = delivery ?? {
    city: preferences.city,
    address: preferences.address,
  };
  const showMobileCartBar =
    itemCount > 0 ||
    Boolean(orderPreview) ||
    Boolean(placedOrder) ||
    Boolean(cartMutationError) ||
    Boolean(effectiveCartFeedback);

  // Track user's scroll position so background turns never hijack a reader reviewing history.
  useEffect(() => {
    prevScrollYRef.current = window.scrollY;
    function handleScroll() {
      const currentY = window.scrollY;
      if (currentY < prevScrollYRef.current - 12) {
        followLatestRef.current = false;
      }
      prevScrollYRef.current = currentY;
      const distanceFromBottom =
        document.documentElement.scrollHeight - (currentY + window.innerHeight);
      const nearBottom = distanceFromBottom <= 140;
      isNearBottomRef.current = nearBottom;
      if (nearBottom) setHasUnseenBelow(false);
    }
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    const prevKey = prevLastTurnKeyRef.current;
    if (lastTurnKey === prevKey) return;
    prevLastTurnKeyRef.current = lastTurnKey;
    if (!lastTurnKey) return;

    const hydratedFromEmpty = prevKey === "";
    if (
      followLatestRef.current ||
      isNearBottomRef.current ||
      hydratedFromEmpty
    ) {
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      const behavior: ScrollBehavior =
        reduced || hydratedFromEmpty ? "auto" : "smooth";
      const scrollToEnd = () =>
        threadEndRef.current?.scrollIntoView({ behavior, block: "end" });
      scrollToEnd();
      const raf = window.requestAnimationFrame(() => {
        scrollToEnd();
        if (lastTurn?.role === "assistant" && !lastTurn.streaming) {
          followLatestRef.current = false;
          isNearBottomRef.current = true;
        }
      });
      return () => window.cancelAnimationFrame(raf);
    }

    // Schedule cleanly via microtask so effect never loops synchronously.
    queueMicrotask(() => setHasUnseenBelow(true));
  }, [lastTurnKey, lastTurn?.role, lastTurn?.streaming]);

  useEffect(() => {
    if (!activeBanner || cartDrawerOpen || effectiveCartFeedback) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    bannerRef.current?.scrollIntoView({
      behavior: reduced ? "auto" : "smooth",
      block: "nearest",
    });
  }, [activeBanner, cartDrawerOpen, effectiveCartFeedback]);

  // Accessible Escape-key closing and focus return for mobile cart drawer.
  useEffect(() => {
    if (!cartDrawerOpen) return;
    drawerCloseRef.current?.focus();
    const trigger = cartTriggerRef.current;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setCartDrawerOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      trigger?.focus();
    };
  }, [cartDrawerOpen]);

  const renderCartPanel = (panelFeedback: WorkspaceBanner | null) => (
    <CartPanel
      restaurantName={cartRestaurantName}
      restaurantOpen={cartRestaurantOpen}
      revision={cartRevision}
      items={cartItems}
      totalPaise={cartTotalPaise}
      warnings={cartWarnings}
      budgetPaise={budgetPaise}
      delivery={effectiveDelivery}
      preview={orderPreview}
      placedOrder={placedOrder}
      updating={cartUpdating}
      pendingItemId={pendingItemId}
      placingOrder={placingOrder}
      mutationError={cartMutationError}
      feedback={panelFeedback}
      onQuantityChange={onCartQuantityChange}
      onSubstituteItem={handleSubstituteItem}
      onRefreshCart={onRefreshCart}
      onDismissError={dismissActiveAlerts}
      onFeedbackAction={handleFeedbackAction}
      onRequestPreview={onRequestPreview}
      onCancelPreview={onCancelPreview}
      onConfirmOrder={onConfirmOrder}
      onTrackOrder={onTrackOrder}
      busy={busy}
    />
  );

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--ma-paper)]">
      <div
        role="status"
        aria-live="assertive"
        aria-atomic="true"
        className="sr-only"
      >
        {liveAnnouncement}
      </div>
      <AppHeader
        account={account}
        signOutAction={signOutAction}
        navItems={headerNav}
        statusLabel={
          preferences.accountMode === "account"
            ? "Private account"
            : "Guest mode"
        }
      />

      {fixtureBanner && (
        <div
          role="status"
          className="border-b border-[#F1D296] bg-[var(--ma-turmeric-tint)] px-4 py-2 text-center text-xs font-semibold text-[var(--ma-turmeric-ink)]"
        >
          {fixtureBanner}
        </div>
      )}

      <main className="mx-auto w-[min(1240px,94%)] flex-1 py-4 pb-44 lg:py-6 lg:pb-10">
        <div className="mb-4 space-y-3">
          <PreferenceStrip
            summary={preferences}
            onEditPreferences={onEditPreferences}
          />
          {activeBanner && (
            <div
              ref={bannerRef}
              className={
                effectiveCartFeedback
                  ? "scroll-mt-24 lg:hidden"
                  : "scroll-mt-24"
              }
            >
              <WorkspaceAlertBanner
                banner={activeBanner}
                onRetry={onRetryBanner}
                onAction={handleFeedbackAction}
                onDismiss={dismissActiveAlerts}
                busy={busy}
              />
            </div>
          )}
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_350px] xl:grid-cols-[minmax(0,1fr)_380px] xl:gap-8">
          <section
            aria-label="Conversation with Twiggy Genie"
            className="flex min-w-0 flex-col gap-4"
          >
            {turns.length === 0 ? (
              <EmptyConversationState
                preferences={preferences}
                suggestions={suggestions}
                onSelectSuggestion={handleSendMessage}
                disabled={
                  composerDisabled || busy || banner?.kind === "session_expired"
                }
              />
            ) : (
              <div
                aria-live="polite"
                aria-relevant="additions"
                className="space-y-4"
              >
                {turns.map((turn) =>
                  turn.role === "user" ? (
                    <UserMessage key={turn.id} turn={turn} />
                  ) : (
                    <AssistantMessage
                      key={turn.id}
                      turn={turn}
                      remainingBudgetPaise={remainingBudgetPaise}
                      pendingDishId={pendingItemId}
                      onAddDish={handleAddDish}
                      onDishQuantityChange={onDishQuantityChange}
                      onSelectRestaurant={handleSelectRestaurant}
                      onSelectClarification={handleSelectClarification}
                      onSelectClarificationChoice={
                        handleSelectClarificationChoice
                      }
                      onFeedbackAction={handleFeedbackAction}
                      onRetryTurn={onRetryTurn}
                      onCancelOrder={onCancelOrder}
                      onRefreshOrder={onRefreshOrder}
                      busy={busy}
                    />
                  ),
                )}
                {awaitingReply && <AssistantTurnSkeleton />}
              </div>
            )}

            <div
              ref={threadEndRef}
              className="h-1 scroll-mb-44 lg:scroll-mb-40"
            />

            {/* Desktop sticky composer + jump-to-latest control */}
            <div className="hidden lg:sticky lg:bottom-0 lg:z-10 lg:block lg:bg-gradient-to-t lg:from-[var(--ma-paper)] lg:via-[var(--ma-paper)] lg:to-transparent lg:pb-4 lg:pt-4">
              {hasUnseenBelow && (
                <div className="mb-2.5 flex justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      setHasUnseenBelow(false);
                      threadEndRef.current?.scrollIntoView({
                        behavior: "smooth",
                        block: "end",
                      });
                    }}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--ma-border)] bg-[var(--ma-surface)] px-4 text-xs font-semibold text-[var(--ma-ink)] shadow-sm hover:border-[var(--ma-primary)] hover:text-[var(--ma-primary)]"
                  >
                    <span>Jump to latest</span>
                    <ArrowDown size={14} aria-hidden="true" />
                  </button>
                </div>
              )}
              <MessageComposer
                onSend={handleSendMessage}
                onStop={onStopStream}
                streaming={streaming}
                hinglishEnabled={hinglishEnabled}
                voiceEnabled={voiceEnabled}
                onVoiceTrigger={onVoiceTrigger}
                disabled={
                  composerDisabled || busy || banner?.kind === "session_expired"
                }
              />
            </div>
          </section>

          {/* Desktop persistent live cart */}
          <div className="hidden lg:sticky lg:top-24 lg:block lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:pr-0.5">
            {renderCartPanel(effectiveCartFeedback)}
          </div>
        </div>
      </main>

      {/* Mobile & Tablet docked composer + compact cart bar + optional bottom nav */}
      <div
        className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--ma-border)] bg-[#FFFDF9]/98 shadow-[0_-4px_20px_rgba(28,25,23,0.06)] lg:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {hasUnseenBelow && (
          <div className="pointer-events-none absolute -top-13 inset-x-0 flex justify-center">
            <button
              type="button"
              onClick={() => {
                setHasUnseenBelow(false);
                threadEndRef.current?.scrollIntoView({
                  behavior: "smooth",
                  block: "end",
                });
              }}
              className="pointer-events-auto inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--ma-border)] bg-[var(--ma-surface)] px-4 text-xs font-semibold text-[var(--ma-ink)] shadow-md hover:border-[var(--ma-primary)] hover:text-[var(--ma-primary)]"
            >
              <span>Jump to latest</span>
              <ArrowDown size={14} aria-hidden="true" />
            </button>
          </div>
        )}
        <div className="wrap space-y-2 py-2">
          {showMobileCartBar && (
            <button
              ref={cartTriggerRef}
              type="button"
              aria-expanded={cartDrawerOpen}
              onClick={() => setCartDrawerOpen(true)}
              className={`flex min-h-11 w-full items-center justify-between rounded-xl px-3.5 text-xs font-semibold text-white shadow-2xs transition-colors ${
                effectiveCartFeedback || cartMutationError
                  ? "bg-[var(--ma-error)] hover:bg-[#911B12]"
                  : orderPreview
                    ? "bg-[var(--ma-ink)] hover:bg-[#332F2B]"
                    : "bg-[var(--ma-primary)] hover:bg-[var(--ma-primary-hover)]"
              }`}
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                {effectiveCartFeedback || cartMutationError ? (
                  <AlertCircle
                    size={16}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                ) : (
                  <ShoppingBag
                    size={16}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                )}
                <span className="ma-nums truncate">
                  {effectiveCartFeedback
                    ? `${effectiveCartFeedback.title} · ${itemCount > 0 ? rupees(cartTotalPaise) : "View details"}`
                    : cartMutationError
                      ? `Cart alert · ${rupees(cartTotalPaise)}`
                      : orderPreview
                        ? `Approval ready · ${rupees(orderPreview.totalPaise)}`
                        : placedOrder && itemCount === 0
                          ? `Order confirmed · ${rupees(placedOrder.totalPaise)}`
                          : `${itemCount} ${itemCount === 1 ? "item" : "items"} · ${rupees(cartTotalPaise)}`}
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1">
                <span>
                  {effectiveCartFeedback || cartMutationError
                    ? "Details"
                    : orderPreview
                      ? "Review"
                      : placedOrder && itemCount === 0
                        ? "Order details"
                        : "View cart"}
                </span>
                <ChevronUp size={15} aria-hidden="true" />
              </span>
            </button>
          )}

          <MessageComposer
            onSend={handleSendMessage}
            onStop={onStopStream}
            streaming={streaming}
            hinglishEnabled={hinglishEnabled}
            voiceEnabled={voiceEnabled}
            onVoiceTrigger={onVoiceTrigger}
            disabled={
              composerDisabled || busy || banner?.kind === "session_expired"
            }
          />
        </div>

        {mobileNav && mobileNav.length > 0 && (
          <nav
            aria-label="Mobile navigation"
            className="grid border-t border-[var(--ma-border)] bg-[#FFFDF9]"
            style={{
              gridTemplateColumns: `repeat(${mobileNav.length}, minmax(0, 1fr))`,
            }}
          >
            {mobileNav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
                  item.active
                    ? "text-[var(--ma-primary)]"
                    : "text-[var(--ma-muted)]"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            ))}
          </nav>
        )}
      </div>

      {/* Responsive mobile/tablet cart drawer */}
      {cartDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cart and checkout drawer"
          className="fixed inset-0 z-40 flex items-end bg-black/45 lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCartDrawerOpen(false);
          }}
        >
          <div className="ma-sheet-enter max-h-[90dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl bg-[var(--ma-paper)] p-3.5 pb-8 shadow-2xl sm:p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-[0.05em] text-[var(--ma-muted)]">
                Cart &amp; Checkout
              </span>
              <button
                ref={drawerCloseRef}
                type="button"
                aria-label="Close cart drawer"
                onClick={() => setCartDrawerOpen(false)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--ma-border)] bg-[var(--ma-surface)] text-[var(--ma-ink)]"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            {renderCartPanel(drawerFeedback)}
          </div>
        </div>
      )}
    </div>
  );
}
