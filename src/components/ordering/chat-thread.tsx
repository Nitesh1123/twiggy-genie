"use client";

import { useId, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Languages,
  Mic,
  RotateCcw,
  SendHorizontal,
  Sparkles,
  Square,
  Store,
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
import { OrderTrackingTimeline } from "./order-timeline";
import { RestaurantSummaryCard } from "./restaurant-card";
import type {
  ActivePreferenceSummary,
  ChatTurn,
  ClarificationChoice,
  FeedbackAction,
} from "./types";

export const DEFAULT_SUGGESTION_PROMPTS = [
  "Spicy veg under ₹300",
  "Something ready in 30 minutes",
  "Jain-friendly dinner",
  "Help me choose",
] as const;

export function EmptyConversationState({
  preferences,
  suggestions = DEFAULT_SUGGESTION_PROMPTS,
  onSelectSuggestion,
  disabled = false,
}: {
  preferences: ActivePreferenceSummary;
  suggestions?: readonly string[];
  onSelectSuggestion?: (prompt: string) => void;
  disabled?: boolean;
}) {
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
                Ready in {preferences.city}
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
            {suggestions.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={disabled || !onSelectSuggestion}
                onClick={() => onSelectSuggestion?.(prompt)}
                className="group flex min-h-12 items-center justify-between gap-2 rounded-xl border border-[#E7D5C4] bg-[var(--ma-tint)] px-4 py-2.5 text-left text-sm font-semibold text-[var(--ma-primary-hover)] transition-colors hover:border-[var(--ma-primary)] hover:bg-[#FFE9D8]"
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

export function AssistantMessage({
  turn,
  remainingBudgetPaise,
  pendingDishId,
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

            {turn.timestamp && (
              <time className="mt-2 block text-[11px] text-[var(--ma-muted)]">
                {turn.timestamp}
              </time>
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
  onSend,
  onStop,
  streaming = false,
  disabled = false,
  placeholder = "Ask Genie for a dish…",
  voiceEnabled = false,
  hinglishEnabled = false,
  onVoiceTrigger,
}: {
  onSend?: (message: string) => void;
  onStop?: () => void;
  streaming?: boolean;
  disabled?: boolean;
  placeholder?: string;
  voiceEnabled?: boolean;
  hinglishEnabled?: boolean;
  onVoiceTrigger?: () => void;
}) {
  const composerId = useId();
  const [text, setText] = useState("");

  function submitMessage() {
    const trimmed = text.trim();
    if (!trimmed || disabled || streaming || !onSend) return;
    onSend(trimmed);
    setText("");
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submitMessage();
      }}
      className="rounded-2xl border border-[var(--ma-border)] bg-[var(--ma-surface)] p-1.5 shadow-sm transition-colors focus-within:border-[var(--ma-primary)] sm:p-2"
    >
      <div className="flex items-end gap-1.5 sm:gap-2">
        <label className="sr-only" htmlFor={composerId}>
          Message Twiggy Genie
        </label>
        <textarea
          id={composerId}
          rows={1}
          value={text}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submitMessage();
            }
          }}
          placeholder={placeholder}
          className="max-h-32 min-h-11 flex-1 resize-none bg-transparent px-2.5 py-2.5 text-base leading-snug text-[var(--ma-ink)] placeholder:text-[#7C756D] outline-none sm:px-3 sm:text-sm"
        />

        <button
          type="button"
          disabled={!voiceEnabled || disabled}
          onClick={onVoiceTrigger}
          title={
            voiceEnabled
              ? "Voice ordering"
              : "Voice ordering becomes available when audio input is connected"
          }
          aria-label={
            voiceEnabled ? "Start voice input" : "Voice input unavailable yet"
          }
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--ma-border)] bg-[var(--ma-paper)] text-[var(--ma-muted)] transition-colors hover:text-[var(--ma-ink)]"
        >
          <Mic size={18} aria-hidden="true" />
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

      <div className="ma-keyboard-hide mt-1.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#F3ECE3] px-2 pt-1.5 text-[11px] text-[var(--ma-muted)]">
        <span>
          Server enforces diet, allergen, and budget rules on every change.
        </span>
        <span className="inline-flex items-center gap-1">
          <Languages size={12} aria-hidden="true" />
          <span>
            {hinglishEnabled ? "English & Hinglish active" : "Hinglish planned"}
          </span>
        </span>
      </div>
    </form>
  );
}
