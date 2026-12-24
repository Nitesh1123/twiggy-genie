"use client";

import { useId, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Languages,
  LogIn,
  Mic,
  MicOff,
  RefreshCw,
  RotateCcw,
  SendHorizontal,
  ShieldAlert,
  Sparkles,
  Square,
  Store,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from "lucide-react";
import { diets } from "@/lib/preferences";
import { HandiMark } from "@/components/brand/twiggy-brand";
import { DishRecommendationCard } from "./dish-card";
import { FoodArtwork } from "./food-artwork";
import { GenieSteps } from "./genie-steps";
import {
  DietaryMark,
  EtaDisplay,
  JainBadge,
  PriceDisplay,
  SpiceLevelIndicator,
} from "./indicators";
import { buildProfileAwareSuggestions } from "./recovery";
export { buildProfileAwareSuggestions } from "./recovery";
import { OrderTrackingTimeline } from "./order-timeline";
import { RestaurantSummaryCard } from "./restaurant-card";
import {
  isApprovalLikeTranscript,
  MAX_CHAT_MESSAGE_LENGTH,
  SPEECH_LOCALES,
} from "./speech";
import type { VoiceSessionController } from "./use-voice-session";
import type {
  ActivePreferenceSummary,
  ChatTurn,
  ClarificationChoice,
  FeedbackAction,
  WorkspaceBanner,
} from "./types";

export const DEFAULT_SUGGESTION_PROMPTS = [
  "What should I eat right now?",
  "What is the cheapest suitable option?",
  "Something ready in 30 minutes",
  "Help me choose",
] as const;

/**
 * Accessible recovery panel shown whenever initial workspace initialization
 * fails (503, 401/session expiry, network offline, interrupted init).
 * Never displays "Ready" or interactive-looking starter suggestions while
 * ordering controls are unavailable.
 */
export function WorkspaceUnavailableState({
  preferences,
  banner,
  retrying = false,
  onRetry,
  onEditPreferences,
}: {
  preferences: ActivePreferenceSummary;
  banner: WorkspaceBanner;
  retrying?: boolean;
  onRetry?: () => void;
  onEditPreferences?: () => void;
}) {
  const isSession = banner.kind === "session_expired";
  const isOffline = banner.kind === "network_offline";
  const isInterrupted =
    banner.code === "interrupted" || banner.kind === "warning";

  const statusPill = isSession
    ? "Session expired"
    : isOffline
      ? "Offline"
      : isInterrupted
        ? "Connection interrupted"
        : "Service unavailable";

  const heading = isSession
    ? "Sign in again to continue ordering"
    : isOffline
      ? "You appear to be offline"
      : isInterrupted
        ? "Your ordering session didn’t finish loading"
        : "Ordering service is temporarily unavailable";

  const guidance = isSession
    ? "Your session timed out. Sign in again to reload your saved preferences, cart, and order updates."
    : isOffline
      ? "Reconnect to the internet and retry. Your saved preferences stay intact and anything you typed remains preserved."
      : "Your saved preferences and cart are safe. Retry to reconnect once the ordering service responds, or review your saved preferences in the meantime.";

  return (
    <section
      role="alert"
      aria-label="Workspace recovery"
      className="ma-enter rounded-[22px] border border-[#F0C8C4] bg-[var(--ma-surface)] px-5 py-6 shadow-2xs sm:px-8 sm:py-8"
    >
      <div className="space-y-4">
        <div className="inline-flex items-center gap-2">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--ma-error-tint)] text-[var(--ma-error)]">
            {isOffline ? (
              <WifiOff size={18} aria-hidden="true" />
            ) : (
              <AlertCircle size={18} aria-hidden="true" />
            )}
          </span>
          <span className="rounded-full border border-[#F0B4AF] bg-[var(--ma-error-tint)] px-3 py-1 text-[11px] font-semibold text-[var(--ma-error)]">
            {statusPill} · {preferences.city}
          </span>
        </div>

        <div className="space-y-1.5">
          <h1 className="ma-display text-2xl font-semibold leading-tight tracking-[-0.02em] text-[var(--ma-ink)] sm:text-[28px]">
            {banner.title || heading}
          </h1>
          <p className="max-w-[56ch] text-sm leading-relaxed text-[var(--ma-muted)]">
            {banner.message || guidance}
          </p>
          {banner.detail && (
            <p className="ma-nums max-w-[56ch] text-xs leading-relaxed text-[var(--ma-muted)]">
              {banner.detail}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {isSession ? (
            <Link
              href={banner.actionHref || "/login"}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--ma-primary)] px-5 text-xs font-semibold text-white transition-colors hover:bg-[var(--ma-primary-hover)]"
            >
              <LogIn size={14} aria-hidden="true" />
              <span>{banner.actionLabel || "Sign in"}</span>
            </Link>
          ) : (
            onRetry && (
              <button
                type="button"
                disabled={retrying}
                onClick={onRetry}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--ma-primary)] px-5 text-xs font-semibold text-white transition-colors hover:bg-[var(--ma-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw
                  size={14}
                  aria-hidden="true"
                  className={retrying ? "animate-spin" : ""}
                />
                <span>{retrying ? "Retrying…" : "Try again"}</span>
              </button>
            )
          )}

          {onEditPreferences && (
            <button
              type="button"
              onClick={onEditPreferences}
              className="inline-flex min-h-11 items-center rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] px-4 text-xs font-semibold text-[var(--ma-ink)] transition-colors hover:border-[var(--ma-primary)] hover:text-[var(--ma-primary)]"
            >
              Review preferences
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

export function EmptyConversationState({
  preferences,
  suggestions,
  onSelectSuggestion,
  disabled = false,
  initializing = false,
}: {
  preferences: ActivePreferenceSummary;
  suggestions?: readonly string[];
  onSelectSuggestion?: (prompt: string) => void;
  disabled?: boolean;
  initializing?: boolean;
}) {
  const effectiveSuggestions =
    suggestions && suggestions.length > 0
      ? suggestions
      : buildProfileAwareSuggestions(preferences);

  return (
    <section
      aria-label="Start a conversation with Twiggy Genie"
      className="ma-enter rounded-[22px] border border-[var(--ma-border)] bg-[var(--ma-surface)] px-5 py-6 shadow-2xs sm:px-8 sm:py-8"
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="inline-flex items-center gap-2">
              <HandiMark size={38} className="rounded-xl shadow-xs" />
              <span className="rounded-full border border-[#EFD6C1] bg-[var(--ma-tint)] px-3 py-1 text-[11px] font-semibold text-[var(--ma-primary-hover)]">
                {initializing
                  ? `Connecting in ${preferences.city}…`
                  : `Ready in ${preferences.city}`}
              </span>
            </div>
            <h1 className="ma-display pt-1 text-2xl font-semibold leading-tight tracking-[-0.025em] text-[var(--ma-ink)] sm:text-[32px]">
              What are we craving in{" "}
              <em className="italic font-medium text-[var(--ma-primary)]">
                {preferences.city}
              </em>
              ?
            </h1>
            <p className="max-w-[54ch] text-sm leading-relaxed text-[var(--ma-muted)] sm:text-[15px]">
              Ask naturally for dishes, delivery speed, or substitutions. Genie
              applies your{" "}
              <strong className="font-semibold text-[var(--ma-ink)]">
                {diets[preferences.diet]}
              </strong>{" "}
              and{" "}
              <strong className="ma-nums font-semibold text-[var(--ma-ink)]">
                ₹{preferences.budgetRupees.toLocaleString("en-IN")}
              </strong>{" "}
              preferences automatically and always asks before placing an order.
            </p>
          </div>

          <div
            aria-hidden="true"
            className="hidden shrink-0 items-center gap-2 sm:flex"
          >
            <FoodArtwork category="biryani" className="h-14 w-14" />
            <FoodArtwork category="dosa" className="h-14 w-14" />
            <FoodArtwork category="chaat" className="h-14 w-14" />
          </div>
        </div>

        <div className="w-full border-t border-[#F2ECE3] pt-4">
          <p className="mb-2.5 text-xs font-semibold uppercase tracking-[0.05em] text-[var(--ma-muted)]">
            Try asking
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {effectiveSuggestions.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={disabled || !onSelectSuggestion}
                onClick={() => onSelectSuggestion?.(prompt)}
                className="group flex min-h-12 items-center justify-between gap-2 rounded-xl border border-[#E7D5C4] bg-[var(--ma-tint)] px-4 py-2.5 text-left text-sm font-semibold text-[var(--ma-primary-hover)] transition-colors hover:border-[var(--ma-primary)] hover:bg-[#FFE9D8] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="inline-flex min-w-0 items-center gap-2">
                  <Sparkles
                    size={14}
                    aria-hidden="true"
                    className="shrink-0 text-[var(--ma-primary)]"
                  />
                  <span className="break-words">{prompt}</span>
                </span>
                <ChevronRight
                  size={15}
                  aria-hidden="true"
                  className="shrink-0 opacity-65 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100"
                />
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function AssistantTurnSkeleton() {
  return (
    <div
      role="status"
      aria-label="Genie is preparing a reply"
      className="ma-enter flex items-start gap-3"
    >
      <div className="mt-0.5 shrink-0">
        <HandiMark size={30} className="rounded-lg" />
      </div>
      <div className="min-w-0 flex-1 space-y-2.5 rounded-2xl rounded-tl-md border border-[var(--ma-border)] bg-[var(--ma-surface)] p-4">
        <div className="ma-skeleton h-4 w-4/5 rounded-md" />
        <div className="ma-skeleton h-4 w-3/5 rounded-md" />
      </div>
    </div>
  );
}

export function UserMessage({ turn }: { turn: ChatTurn }) {
  return (
    <div className="ma-enter flex justify-end">
      <div className="max-w-[88%] rounded-2xl rounded-br-md bg-[var(--ma-ink)] px-4 py-3 text-sm leading-relaxed text-[#FAF7F2] shadow-2xs sm:max-w-[78%]">
        <p className="break-words whitespace-pre-wrap">{turn.content}</p>
        {turn.timestamp && (
          <time className="mt-1 block text-right text-[11px] text-[#BFB6AC]">
            {turn.timestamp}
          </time>
        )}
      </div>
    </div>
  );
}

export interface AssistantSpeechProps {
  supported: boolean;
  speakingTurnId: string | null;
  muted: boolean;
  onSpeak: (turn: ChatTurn) => void;
  onStop: () => void;
}

export function AssistantMessage({
  turn,
  remainingBudgetPaise,
  pendingDishId,
  speechOutput,
  onAddDish,
  onDishQuantityChange,
  onSelectRestaurant,
  onSelectClarification,
  onSelectClarificationChoice,
  onFeedbackAction,
  onRetryTurn,
  onCancelOrder,
  onRefreshOrder,
  busy = false,
}: {
  turn: ChatTurn;
  remainingBudgetPaise?: number;
  pendingDishId?: string | null;
  speechOutput?: AssistantSpeechProps;
  onAddDish?: (dishId: string) => void;
  onDishQuantityChange?: (dishId: string, nextQty: number) => void;
  onSelectRestaurant?: (restaurantId: string) => void;
  onSelectClarification?: (option: string) => void;
  onSelectClarificationChoice?: (choice: ClarificationChoice) => void;
  onFeedbackAction?: (action: FeedbackAction) => void;
  onRetryTurn?: (turnId: string) => void;
  onCancelOrder?: (orderId: string) => void;
  onRefreshOrder?: (orderId: string) => void;
  busy?: boolean;
}) {
  const interrupted = turn.status === "interrupted";
  const failed = turn.status === "error";
  const hasClarificationChoices = Boolean(
    turn.clarificationChoices && turn.clarificationChoices.length > 0,
  );
  const hasVisibleBody = Boolean(
    turn.content ||
    turn.cartNotice ||
    turn.errorMessage ||
    interrupted ||
    failed ||
    (turn.clarificationOptions && turn.clarificationOptions.length > 0) ||
    hasClarificationChoices,
  );
  const hasRichAttachment = Boolean(
    (turn.restaurants && turn.restaurants.length > 0) ||
    (turn.recommendations && turn.recommendations.length > 0) ||
    turn.orderTracking,
  );
  const isSilentCompletedTurn =
    !turn.streaming && !hasVisibleBody && !hasRichAttachment;

  return (
    <div className="ma-enter flex items-start gap-3">
      <div className="mt-0.5 shrink-0">
        <HandiMark size={30} className="rounded-lg" />
      </div>
      <div className="min-w-0 flex-1 space-y-3">
        {turn.toolSteps && turn.toolSteps.length > 0 && (
          <GenieSteps steps={turn.toolSteps} />
        )}

        {(hasVisibleBody || isSilentCompletedTurn) && (
          <div className="rounded-2xl rounded-tl-md border border-[var(--ma-border)] bg-[var(--ma-surface)] px-4 py-3.5 text-sm leading-relaxed text-[var(--ma-ink)] shadow-2xs">
            {turn.content && (
              <p className="break-words whitespace-pre-wrap">
                {turn.content}
                {turn.streaming && (
                  <span
                    aria-label="Generating response"
                    className="ml-1 inline-block h-4 w-1.5 animate-pulse rounded-xs bg-[var(--ma-primary)] align-middle"
                  />
                )}
              </p>
            )}

            {turn.cartNotice && (
              <p
                role="status"
                className="mt-2.5 flex items-center gap-2 rounded-xl border border-[#C3E5D2] bg-[var(--ma-cardamom-tint)] px-3 py-2 text-xs font-semibold text-[var(--ma-cardamom)]"
              >
                <CheckCircle2
                  size={15}
                  aria-hidden="true"
                  className="shrink-0"
                />
                <span>{turn.cartNotice}</span>
              </p>
            )}

            {(failed ||
              interrupted ||
              turn.errorMessage ||
              isSilentCompletedTurn) && (
              <div
                role="alert"
                className="mt-2.5 space-y-2.5 rounded-xl border border-[#F5C2BE] bg-[var(--ma-error-tint)] px-3 py-2.5 text-xs font-medium text-[var(--ma-error)]"
              >
                <div className="flex items-start gap-1.5">
                  <AlertCircle
                    size={15}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0"
                  />
                  <span className="break-words leading-relaxed">
                    {turn.errorMessage ??
                      (interrupted
                        ? "Response stopped before finishing. Check your cart before retrying."
                        : isSilentCompletedTurn
                          ? "No response details were returned. Check your cart or try again."
                          : "Something went wrong while answering.")}
                  </span>
                </div>
                {(onRetryTurn ||
                  (turn.recoveryActions &&
                    turn.recoveryActions.length > 0)) && (
                  <div className="flex flex-wrap gap-2 pl-5">
                    {turn.recoveryActions?.map((action) => (
                      <button
                        key={`${action.id}-${action.label}`}
                        type="button"
                        disabled={busy}
                        onClick={() => onFeedbackAction?.(action)}
                        className="inline-flex min-h-10 items-center gap-1 rounded-full border border-[#F0B4AF] bg-white px-3 text-xs font-semibold text-[var(--ma-error)] hover:bg-[#FFF5F4]"
                      >
                        <span>{action.label}</span>
                      </button>
                    ))}
                    {onRetryTurn &&
                      !turn.recoveryActions?.some((a) => a.id === "retry") && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onRetryTurn(turn.id)}
                          className="inline-flex min-h-10 items-center gap-1 rounded-full border border-[#F0B4AF] bg-white px-3 text-xs font-semibold text-[var(--ma-error)] hover:bg-[#FFF5F4]"
                        >
                          <RotateCcw size={12} aria-hidden="true" />
                          <span>Retry</span>
                        </button>
                      )}
                  </div>
                )}
              </div>
            )}

            {!(
              failed ||
              interrupted ||
              turn.errorMessage ||
              isSilentCompletedTurn
            ) &&
              turn.recoveryActions &&
              turn.recoveryActions.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {turn.recoveryActions.map((action) => (
                    <button
                      key={`${action.id}-${action.label}`}
                      type="button"
                      disabled={busy}
                      onClick={() => onFeedbackAction?.(action)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#E7C6B2] bg-[var(--ma-tint)] px-3.5 text-xs font-semibold text-[var(--ma-primary-hover)] transition-colors hover:border-[var(--ma-primary)] hover:bg-[#FFE8D8]"
                    >
                      <span>{action.label}</span>
                    </button>
                  ))}
                </div>
              )}

            {hasClarificationChoices && (
              <div
                role="group"
                aria-label="Choose one matching option"
                className={`mt-3 grid gap-2.5 ${
                  turn.clarificationChoices!.length > 1 ? "sm:grid-cols-2" : ""
                }`}
              >
                {turn.clarificationChoices!.map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    disabled={
                      busy ||
                      (!onSelectClarificationChoice && !onSelectClarification)
                    }
                    onClick={() => {
                      if (onSelectClarificationChoice) {
                        onSelectClarificationChoice(choice);
                      } else {
                        onSelectClarification?.(choice.prompt ?? choice.label);
                      }
                    }}
                    className="group flex min-h-11 min-w-0 flex-col justify-between gap-2 rounded-xl border border-[#E7C6B2] bg-[var(--ma-tint)] p-3 text-left transition-colors hover:border-[var(--ma-primary)] hover:bg-[#FFE9D9]"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="flex min-w-0 items-start gap-1.5 text-sm font-bold leading-snug text-[var(--ma-ink)]">
                          {choice.kind !== undefined && (
                            <span className="mt-0.5 shrink-0">
                              <DietaryMark kind={choice.kind} />
                            </span>
                          )}
                          <span className="break-words">{choice.label}</span>
                        </span>
                        {choice.pricePaise !== undefined && (
                          <PriceDisplay
                            paise={choice.pricePaise}
                            size="sm"
                            className="shrink-0"
                          />
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {choice.variant && (
                          <span className="rounded-full border border-[#E6CEB9] bg-white px-2 py-0.5 text-[11px] font-semibold text-[var(--ma-ink)]">
                            {choice.variant}
                          </span>
                        )}
                        <SpiceLevelIndicator level={choice.spiceLevel} />
                        <JainBadge jain={choice.jain} compact />
                      </div>

                      {(choice.restaurantName ||
                        choice.etaMinutes !== undefined) && (
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--ma-muted)]">
                          {choice.restaurantName && (
                            <span className="inline-flex min-w-0 items-center gap-1">
                              <Store
                                size={12}
                                aria-hidden="true"
                                className="shrink-0"
                              />
                              <span className="truncate">
                                {choice.restaurantName}
                              </span>
                            </span>
                          )}
                          {choice.etaMinutes !== undefined && (
                            <EtaDisplay
                              etaMinutes={choice.etaMinutes}
                              compact
                            />
                          )}
                        </div>
                      )}

                      {choice.highlights && choice.highlights.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {choice.highlights.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-white/85 px-2 py-0.5 text-[11px] font-medium text-[var(--ma-muted)]"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      {choice.note && (
                        <p className="break-words text-xs leading-snug text-[var(--ma-muted)]">
                          {choice.note}
                        </p>
                      )}
                    </div>

                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ma-primary-hover)] group-hover:text-[var(--ma-primary)]">
                      <span>Select this option</span>
                      <ChevronRight size={13} aria-hidden="true" />
                    </span>
                  </button>
                ))}
              </div>
            )}

            {turn.clarificationOptions &&
              turn.clarificationOptions.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {turn.clarificationOptions.map((option) => (
                    <button
                      key={option}
                      type="button"
                      disabled={busy || !onSelectClarification}
                      onClick={() => onSelectClarification?.(option)}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#E7C6B2] bg-[var(--ma-tint)] px-3.5 text-left text-xs font-semibold text-[var(--ma-primary-hover)] transition-colors hover:border-[var(--ma-primary)] hover:bg-[#FFE8D8]"
                    >
                      <Sparkles
                        size={13}
                        aria-hidden="true"
                        className="shrink-0"
                      />
                      <span>{option}</span>
                    </button>
                  ))}
                </div>
              )}

            {(turn.timestamp ||
              (speechOutput && !turn.streaming && Boolean(turn.content))) && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                {turn.timestamp ? (
                  <time className="text-[11px] text-[var(--ma-muted)]">
                    {turn.timestamp}
                  </time>
                ) : (
                  <span />
                )}

                {speechOutput && !turn.streaming && Boolean(turn.content) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {speechOutput.speakingTurnId === turn.id ? (
                      <>
                        <span
                          role="status"
                          className="inline-flex items-center gap-1 rounded-full bg-[var(--ma-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ma-primary-hover)]"
                        >
                          <span
                            aria-hidden="true"
                            className="inline-flex h-3 items-end gap-0.5"
                          >
                            <span className="ma-voice-bar h-2 w-0.5 rounded-full bg-[var(--ma-primary)]" />
                            <span className="ma-voice-bar ma-voice-bar-2 h-3 w-0.5 rounded-full bg-[var(--ma-primary)]" />
                            <span className="ma-voice-bar ma-voice-bar-3 h-2 w-0.5 rounded-full bg-[var(--ma-primary)]" />
                          </span>
                          <span>Speaking</span>
                        </span>
                        <button
                          type="button"
                          onClick={speechOutput.onStop}
                          aria-label="Stop speaking reply"
                          className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[#E7C6B2] bg-[var(--ma-tint)] px-2.5 text-[11px] font-semibold text-[var(--ma-primary-hover)] transition-colors hover:border-[var(--ma-primary)]"
                        >
                          <Square
                            size={11}
                            aria-hidden="true"
                            className="fill-current"
                          />
                          <span>Stop</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => speechOutput.onSpeak(turn)}
                          aria-label="Replay assistant reply"
                          className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] px-2.5 text-[11px] font-semibold text-[var(--ma-muted)] transition-colors hover:border-[var(--ma-primary)] hover:text-[var(--ma-ink)]"
                        >
                          <RotateCcw size={11} aria-hidden="true" />
                          <span>Replay</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => speechOutput.onSpeak(turn)}
                        aria-label={
                          !speechOutput.supported
                            ? "Spoken replies unavailable in this browser"
                            : speechOutput.muted
                              ? "Spoken replies muted"
                              : "Read assistant reply aloud"
                        }
                        className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] px-2.5 text-[11px] font-semibold text-[var(--ma-muted)] transition-colors hover:border-[#D9C7B4] hover:text-[var(--ma-ink)]"
                      >
                        {speechOutput.muted || !speechOutput.supported ? (
                          <VolumeX size={12} aria-hidden="true" />
                        ) : (
                          <Volume2 size={12} aria-hidden="true" />
                        )}
                        <span>
                          {!speechOutput.supported
                            ? "Audio unavailable"
                            : speechOutput.muted
                              ? "Muted"
                              : "Listen"}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {turn.restaurants && turn.restaurants.length > 0 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {turn.restaurants.map((restaurant) => (
              <RestaurantSummaryCard
                key={restaurant.restaurantId}
                restaurant={restaurant}
                onSelect={onSelectRestaurant}
                disabled={busy}
              />
            ))}
          </div>
        )}

        {turn.recommendations && turn.recommendations.length > 0 && (
          <div
            className={`grid grid-cols-1 gap-3 ${
              turn.recommendations.length > 1 ? "sm:grid-cols-2" : "max-w-xl"
            }`}
          >
            {turn.recommendations.map((dish) => (
              <DishRecommendationCard
                key={dish.id}
                dish={dish}
                remainingBudgetPaise={remainingBudgetPaise}
                onAdd={onAddDish}
                onQuantityChange={onDishQuantityChange}
                busy={busy}
                pending={pendingDishId === dish.id}
              />
            ))}
          </div>
        )}

        {turn.orderTracking && (
          <OrderTrackingTimeline
            order={turn.orderTracking}
            onCancel={onCancelOrder}
            onRefresh={onRefreshOrder}
            busy={busy}
          />
        )}
      </div>
    </div>
  );
}

export function MessageComposer({
  value,
  onValueChange,
  onSend,
  onStop,
  streaming = false,
  disabled = false,
  placeholder = "Ask Genie for a dish…",
  voiceEnabled = true,
  hinglishEnabled = true,
  hasPendingPreview = false,
  voice,
  onVoiceTrigger,
}: {
  value?: string;
  onValueChange?: (next: string) => void;
  onSend?: (message: string) => void;
  onStop?: () => void;
  streaming?: boolean;
  disabled?: boolean;
  placeholder?: string;
  voiceEnabled?: boolean;
  hinglishEnabled?: boolean;
  hasPendingPreview?: boolean;
  voice?: VoiceSessionController;
  onVoiceTrigger?: () => void;
}) {
  const composerId = useId();
  const voiceSelectId = useId();
  const [uncontrolledText, setUncontrolledText] = useState("");
  const text = value !== undefined ? value : uncontrolledText;
  const setText = (next: string) => {
    if (onValueChange) onValueChange(next);
    else setUncontrolledText(next);
  };

  const isListening = voice?.status === "listening";
  const showReviewBanner =
    voice?.status === "review" && Boolean(text.trim()) && !isListening;
  const approvalCaution =
    showReviewBanner &&
    (hasPendingPreview || isApprovalLikeTranscript(text)) &&
    isApprovalLikeTranscript(text);

  function submitMessage() {
    const trimmed = text.trim();
    if (!trimmed || disabled || streaming || !onSend) return;
    if (isListening) voice?.cancelListening();
    else voice?.clearInputState();
    onSend(trimmed);
    setText("");
  }

  function handleMicClick() {
    if (disabled || streaming || !voiceEnabled) return;
    if (voice) {
      if (voice.status === "listening") voice.stopListening();
      else voice.startListening();
      return;
    }
    onVoiceTrigger?.();
  }

  const micLabel = !voiceEnabled
    ? "Voice input disabled"
    : isListening
      ? "Stop voice recording"
      : voice && !voice.recognitionSupported
        ? "Voice input unavailable in this browser"
        : `Start voice input (${voice?.locale ?? "en-IN"})`;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submitMessage();
      }}
      className={`rounded-2xl border bg-[var(--ma-surface)] p-1.5 shadow-sm transition-colors sm:p-2 ${
        isListening
          ? "border-[var(--ma-primary)] ring-2 ring-[#C8431A]/15"
          : "border-[var(--ma-border)] focus-within:border-[var(--ma-primary)]"
      }`}
    >
      {/* Inline listening state with subtle waveform, interim text & explicit controls */}
      {voice && isListening && (
        <div
          role="status"
          aria-live="polite"
          className="ma-enter mb-2 rounded-xl border border-[#ECCAB0] bg-[var(--ma-tint)] px-3 py-2.5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2 font-semibold text-[var(--ma-primary-hover)]">
              <span
                aria-hidden="true"
                className="inline-flex h-4 items-end gap-0.5"
              >
                <span className="ma-voice-bar h-2 w-1 rounded-full bg-[var(--ma-primary)]" />
                <span className="ma-voice-bar ma-voice-bar-2 h-4 w-1 rounded-full bg-[var(--ma-primary)]" />
                <span className="ma-voice-bar ma-voice-bar-3 h-3 w-1 rounded-full bg-[var(--ma-primary)]" />
                <span className="ma-voice-bar ma-voice-bar-4 h-2.5 w-1 rounded-full bg-[var(--ma-primary)]" />
              </span>
              <span>Listening ({voice.locale})…</span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={voice.stopListening}
                className="inline-flex min-h-10 items-center gap-1 rounded-full bg-[var(--ma-primary)] px-3 text-xs font-semibold text-white transition-colors hover:bg-[var(--ma-primary-hover)]"
              >
                <Square size={11} aria-hidden="true" className="fill-current" />
                <span>Stop</span>
              </button>
              <button
                type="button"
                onClick={voice.cancelListening}
                className="inline-flex min-h-10 items-center gap-1 rounded-full border border-[#DEC4AE] bg-white px-3 text-xs font-semibold text-[var(--ma-ink)] transition-colors hover:bg-[var(--ma-paper)]"
              >
                <X size={13} aria-hidden="true" />
                <span>Cancel</span>
              </button>
            </div>
          </div>

          {voice.interimTranscript ? (
            <p className="mt-1.5 break-words rounded-lg bg-white/80 px-2.5 py-1.5 text-xs italic text-[var(--ma-ink)]">
              “{voice.interimTranscript}”
            </p>
          ) : (
            <p className="mt-1 text-[11px] text-[var(--ma-muted)]">
              Speak naturally — your transcript will appear below to review or
              edit before sending.
            </p>
          )}

          <p className="mt-1.5 text-[11px] leading-snug text-[var(--ma-muted)]">
            Your browser may send speech audio to its recognition service.
            Twiggy Genie never stores audio.
          </p>
        </div>
      )}

      {/* Editable transcript ready strip — explicit Send required */}
      {showReviewBanner && (
        <div
          role="status"
          aria-live="polite"
          className="ma-enter mb-2 flex flex-wrap items-start justify-between gap-2 rounded-xl border border-[#C3E5D2] bg-[var(--ma-cardamom-tint)] px-3 py-2 text-xs text-[var(--ma-cardamom)]"
        >
          <div className="min-w-0 flex-1 space-y-1">
            <p className="flex items-center gap-1.5 font-semibold">
              <CheckCircle2 size={14} aria-hidden="true" className="shrink-0" />
              <span>
                Voice transcript added below — edit if needed, then press Send.
              </span>
            </p>
            {approvalCaution && (
              <p className="flex items-start gap-1.5 text-[11px] font-medium text-[var(--ma-turmeric-ink)]">
                <ShieldAlert
                  size={13}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0 text-[var(--ma-turmeric)]"
                />
                <span>
                  Voice never auto-approves orders. Review your summary and
                  click Approve &amp; place explicitly.
                </span>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setText("");
              voice?.clearInputState();
            }}
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-[#B0DAC2] bg-white px-2.5 text-[11px] font-semibold text-[var(--ma-ink)] hover:bg-[var(--ma-paper)]"
          >
            <X size={12} aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>
      )}

      {/* Voice recognition error / permission denied / unsupported recovery */}
      {voice?.error && !isListening && (
        <div
          role="alert"
          className={`ma-enter mb-2 flex flex-wrap items-start justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
            voice.error.kind === "unsupported" || voice.error.kind === "empty"
              ? "border-[#EED299] bg-[var(--ma-turmeric-tint)] text-[var(--ma-turmeric-ink)]"
              : "border-[#F5C2BE] bg-[var(--ma-error-tint)] text-[var(--ma-error)]"
          }`}
        >
          <p className="flex min-w-0 flex-1 items-start gap-1.5 font-medium leading-relaxed">
            <AlertCircle
              size={14}
              aria-hidden="true"
              className="mt-0.5 shrink-0"
            />
            <span className="break-words">{voice.error.message}</span>
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            {voice.error.canRetry && (
              <button
                type="button"
                disabled={disabled || streaming}
                onClick={voice.startListening}
                className="inline-flex min-h-9 items-center gap-1 rounded-full border border-current/25 bg-white px-2.5 text-[11px] font-semibold hover:bg-black/[0.02]"
              >
                <RotateCcw size={11} aria-hidden="true" />
                <span>Try again</span>
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss voice notice"
              onClick={voice.clearInputState}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-current/75 hover:bg-black/5 hover:text-current"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Speech synthesis notice (unsupported synthesis / muted hint) */}
      {voice?.speechOutputNotice && (
        <div
          role="status"
          className="ma-enter mb-2 flex items-center justify-between gap-2 rounded-xl border border-[#EED299] bg-[var(--ma-turmeric-tint)] px-3 py-1.5 text-xs font-medium text-[var(--ma-turmeric-ink)]"
        >
          <span>{voice.speechOutputNotice}</span>
          <button
            type="button"
            aria-label="Dismiss audio notice"
            onClick={voice.clearSpeechOutputNotice}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-current/75 hover:bg-black/5"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="flex items-end gap-1.5 sm:gap-2">
        <label className="sr-only" htmlFor={composerId}>
          Message Twiggy Genie
        </label>
        <textarea
          id={composerId}
          rows={1}
          maxLength={MAX_CHAT_MESSAGE_LENGTH}
          value={text}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submitMessage();
            }
          }}
          placeholder={isListening ? "Listening… or type here" : placeholder}
          className="max-h-32 min-h-11 flex-1 resize-none bg-transparent px-2.5 py-2.5 text-base leading-snug text-[var(--ma-ink)] placeholder:text-[#7C756D] outline-none sm:px-3 sm:text-sm"
        />

        <button
          type="button"
          disabled={!voiceEnabled || disabled || streaming}
          onClick={handleMicClick}
          title={micLabel}
          aria-label={micLabel}
          aria-pressed={isListening}
          className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${
            isListening
              ? "border-[var(--ma-primary)] bg-[var(--ma-primary)] text-white hover:bg-[var(--ma-primary-hover)]"
              : voice && !voice.recognitionSupported
                ? "border-dashed border-[var(--ma-border)] bg-[var(--ma-paper)] text-[var(--ma-muted)] hover:border-[#CFC6B8] hover:text-[var(--ma-ink)]"
                : "border-[var(--ma-border)] bg-[var(--ma-paper)] text-[var(--ma-ink)] hover:border-[var(--ma-primary)] hover:bg-[var(--ma-tint)] hover:text-[var(--ma-primary-hover)]"
          }`}
        >
          {isListening ? (
            <MicOff size={18} aria-hidden="true" />
          ) : (
            <Mic size={18} aria-hidden="true" />
          )}
        </button>

        {streaming && onStop ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop response"
            className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--ma-ink)] px-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#3A3531]"
          >
            <Square size={14} aria-hidden="true" className="fill-current" />
            <span className="hidden sm:inline">Stop</span>
          </button>
        ) : (
          <button
            type="submit"
            disabled={disabled || streaming || !text.trim() || !onSend}
            aria-label="Send message"
            className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--ma-primary)] px-3.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--ma-primary-hover)]"
          >
            <span className="hidden sm:inline">Send</span>
            <SendHorizontal size={17} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Restrained voice language & opt-in spoken-reply controls */}
      <div className="ma-keyboard-hide mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#F3ECE3] px-1.5 pt-1.5 text-[11px] text-[var(--ma-muted)]">
        <div className="flex flex-wrap items-center gap-2">
          {voice && voiceEnabled ? (
            <div
              role="group"
              aria-label="Voice input language"
              className="inline-flex items-center gap-0.5 rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] p-0.5"
            >
              {SPEECH_LOCALES.map((loc) => {
                const active = voice.locale === loc.code;
                return (
                  <button
                    key={loc.code}
                    type="button"
                    aria-pressed={active}
                    title={loc.hint}
                    onClick={() => voice.setLocale(loc.code)}
                    className={`min-h-7 rounded-full px-2 text-[11px] font-semibold transition-colors ${
                      active
                        ? "bg-[var(--ma-surface)] text-[var(--ma-ink)] shadow-2xs"
                        : "text-[var(--ma-muted)] hover:text-[var(--ma-ink)]"
                    }`}
                  >
                    {loc.shortLabel}
                  </button>
                );
              })}
            </div>
          ) : (
            <span className="inline-flex items-center gap-1">
              <Languages size={12} aria-hidden="true" />
              <span>
                {hinglishEnabled
                  ? "English (India) & Hindi"
                  : "Typed ordering active"}
              </span>
            </span>
          )}
          <span className="hidden sm:inline">
            Server enforces diet, allergen, and budget rules on every message.
          </span>
        </div>

        {voice && voiceEnabled && (
          <div className="flex flex-wrap items-center gap-1.5">
            {voice.speakingTurnId && (
              <button
                type="button"
                onClick={voice.stopSpeaking}
                className="inline-flex min-h-7 items-center gap-1 rounded-full bg-[var(--ma-tint)] px-2.5 text-[11px] font-semibold text-[var(--ma-primary-hover)] hover:bg-[#FFE6D3]"
              >
                <Square size={10} aria-hidden="true" className="fill-current" />
                <span>Stop audio</span>
              </button>
            )}

            <button
              type="button"
              aria-pressed={voice.autoSpeak}
              onClick={voice.toggleAutoSpeak}
              title={
                voice.synthesisSupported
                  ? "Opt in to speak completed assistant replies aloud"
                  : "Spoken replies unavailable in this browser"
              }
              className={`inline-flex min-h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition-colors ${
                voice.autoSpeak
                  ? "border-[var(--ma-primary)] bg-[var(--ma-tint)] text-[var(--ma-primary-hover)]"
                  : "border-[var(--ma-border)] bg-[var(--ma-paper)] text-[var(--ma-muted)] hover:text-[var(--ma-ink)]"
              }`}
            >
              <Volume2 size={12} aria-hidden="true" />
              <span>
                {voice.autoSpeak ? "Auto-read: On" : "Auto-read: Off"}
              </span>
            </button>

            {voice.synthesisSupported && (
              <button
                type="button"
                aria-pressed={voice.muted}
                aria-label={
                  voice.muted ? "Unmute spoken replies" : "Mute spoken replies"
                }
                onClick={voice.toggleMute}
                className={`inline-flex min-h-7 items-center gap-1 rounded-full border px-2 text-[11px] font-semibold transition-colors ${
                  voice.muted
                    ? "border-[#EAB965] bg-[var(--ma-turmeric-tint)] text-[var(--ma-turmeric-ink)]"
                    : "border-[var(--ma-border)] bg-[var(--ma-paper)] text-[var(--ma-muted)] hover:text-[var(--ma-ink)]"
                }`}
              >
                {voice.muted ? (
                  <VolumeX size={12} aria-hidden="true" />
                ) : (
                  <Volume2 size={12} aria-hidden="true" />
                )}
                <span>{voice.muted ? "Muted" : "Mute"}</span>
              </button>
            )}

            {voice.autoSpeak &&
              voice.synthesisSupported &&
              voice.availableVoices.length > 0 && (
                <>
                  <label className="sr-only" htmlFor={voiceSelectId}>
                    Spoken reply voice
                  </label>
                  <select
                    id={voiceSelectId}
                    value={voice.selectedVoiceURI}
                    onChange={(e) => voice.setSelectedVoiceURI(e.target.value)}
                    className="max-w-[150px] truncate rounded-full border border-[var(--ma-border)] bg-[var(--ma-paper)] px-2 py-1 text-[11px] font-medium text-[var(--ma-ink)] outline-none focus:border-[var(--ma-primary)]"
                  >
                    <option value="">Auto ({voice.locale})</option>
                    {voice.availableVoices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </>
              )}
          </div>
        )}
      </div>
    </form>
  );
}
