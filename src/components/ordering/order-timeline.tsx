"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Bike,
  CheckCircle2,
  ChefHat,
  Circle,
  ClipboardCheck,
  Loader2,
  PackageCheck,
  RefreshCw,
  Wifi,
  WifiOff,
  XCircle,
} from "lucide-react";
import { EtaDisplay, PriceDisplay } from "./indicators";
import type {
  OrderLifecycleStatus,
  OrderTrackingData,
  TrackingConnectionState,
} from "./types";

const stages: {
  status: Exclude<OrderLifecycleStatus, "CANCELLED" | "FAILED">;
  label: string;
  icon: typeof ClipboardCheck;
}[] = [
  { status: "PLACED", label: "Placed", icon: ClipboardCheck },
  { status: "ACCEPTED", label: "Accepted", icon: CheckCircle2 },
  { status: "PREPARING", label: "Preparing", icon: ChefHat },
  { status: "OUT_FOR_DELIVERY", label: "Out for delivery", icon: Bike },
  { status: "DELIVERED", label: "Delivered", icon: PackageCheck },
];

const stageMeta: Record<
  OrderLifecycleStatus,
  { title: string; subtitle: string; tone: string }
> = {
  PLACED: {
    title: "Order placed",
    subtitle: "Sent to the restaurant for kitchen confirmation.",
    tone: "bg-[var(--ma-tint)] border-[#EED3BE]",
  },
  ACCEPTED: {
    title: "Kitchen accepted",
    subtitle: "The restaurant confirmed your order and queued preparation.",
    tone: "bg-[var(--ma-tint)] border-[#EED3BE]",
  },
  PREPARING: {
    title: "Preparing in kitchen",
    subtitle: "Your dishes are being cooked fresh before dispatch.",
    tone: "bg-[var(--ma-tint)] border-[#EED3BE]",
  },
  OUT_FOR_DELIVERY: {
    title: "Out for delivery",
    subtitle: "Packed at the restaurant and on the way to your address.",
    tone: "bg-[var(--ma-tint)] border-[#EED3BE]",
  },
  DELIVERED: {
    title: "Delivered",
    subtitle: "Your order has been marked delivered by the server.",
    tone: "bg-[var(--ma-cardamom-tint)] border-[#BFE2CE]",
  },
  CANCELLED: {
    title: "Order cancelled",
    subtitle: "This order was cancelled and will not be delivered.",
    tone: "bg-[var(--ma-error-tint)] border-[#F5C2BE]",
  },
  FAILED: {
    title: "Order could not complete",
    subtitle: "The restaurant or server could not complete this order.",
    tone: "bg-[var(--ma-error-tint)] border-[#F5C2BE]",
  },
};

/**
 * Original lightweight Masala Atelier SVG artwork strictly driven by real
 * server order status. Never fabricates GPS locations, driver details, or
 * artificial delivery progress. Zero SVG DOM IDs.
 */
function OrderStageArtwork({ status }: { status: OrderLifecycleStatus }) {
  return (
    <div
      aria-hidden="true"
      className="flex h-[68px] w-[108px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#ECE1D3] bg-[#FFFBF6]"
    >
      <svg
        viewBox="0 0 120 76"
        className="h-full w-full"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <ellipse cx="60" cy="65" rx="38" ry="6" fill="#E8DAC8" opacity="0.6" />

        {status === "PLACED" && (
          <>
            {/* Parchment order ticket */}
            <rect
              x="34"
              y="14"
              width="44"
              height="48"
              rx="6"
              fill="#FFFFFF"
              stroke="#D8C8B4"
              strokeWidth="2"
            />
            <line
              x1="43"
              y1="27"
              x2="68"
              y2="27"
              stroke="#C8431A"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <line
              x1="43"
              y1="36"
              x2="65"
              y2="36"
              stroke="#D6C6B2"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <line
              x1="43"
              y1="44"
              x2="60"
              y2="44"
              stroke="#D6C6B2"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* Brass genie seal */}
            <circle cx="80" cy="50" r="13" fill="#C8431A" />
            <path
              d="M80 41 L82.2 47.8 L89 50 L82.2 52.2 L80 59 L77.8 52.2 L71 50 L77.8 47.8 Z"
              fill="#FFF4EB"
            />
          </>
        )}

        {status === "ACCEPTED" && (
          <>
            {/* Kitchen ticket board */}
            <rect
              x="28"
              y="16"
              width="52"
              height="44"
              rx="7"
              fill="#FFFDF9"
              stroke="#D6C3AC"
              strokeWidth="2"
            />
            <rect x="44" y="12" width="20" height="8" rx="3" fill="#B7720B" />
            <line
              x1="38"
              y1="30"
              x2="68"
              y2="30"
              stroke="#C8B6A0"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <line
              x1="38"
              y1="39"
              x2="64"
              y2="39"
              stroke="#D9CAB8"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <line
              x1="38"
              y1="48"
              x2="56"
              y2="48"
              stroke="#D9CAB8"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* Cardamom verified seal */}
            <circle cx="82" cy="48" r="14" fill="#1F6B48" />
            <path
              d="M75.5 48.2 L80 52.6 L88.8 43.4"
              stroke="#ECF7F1"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}

        {status === "PREPARING" && (
          <>
            {/* Gentle rising steam wisps (reduced-motion safe) */}
            <path
              className="ma-steam"
              d="M48 24 C45 19, 51 15, 48 10"
              stroke="#C8431A"
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.72"
            />
            <path
              className="ma-steam ma-steam-delay"
              d="M60 22 C57 17, 63 13, 60 8"
              stroke="#D98B2B"
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.72"
            />
            <path
              className="ma-steam"
              d="M72 24 C69 19, 75 15, 72 10"
              stroke="#C8431A"
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.6"
            />
            {/* Brass cooking handi */}
            <path
              d="M34 38 C34 55, 45 62, 60 62 C75 62, 86 55, 86 38 Z"
              fill="#C8431A"
            />
            <path
              d="M36 46 C44 51, 76 51, 84 46"
              stroke="#F3C178"
              strokeWidth="2"
              opacity="0.75"
            />
            <ellipse cx="60" cy="38" rx="26" ry="5.5" fill="#E3A548" />
            <ellipse cx="60" cy="37.5" rx="22" ry="3.8" fill="#8C3114" />
            {/* Lid handle & rim */}
            <path
              d="M42 35 C47 28, 73 28, 78 35 Z"
              fill="#D4842A"
              stroke="#A44318"
              strokeWidth="1.2"
            />
            <circle cx="60" cy="27.5" r="3.2" fill="#B7720B" />
            {/* Warm flame embers beneath */}
            <path
              d="M49 65 Q52 59 55 65 Q60 57 65 65 Q68 59 71 65"
              stroke="#D96B27"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}

        {status === "OUT_FOR_DELIVERY" && (
          <>
            {/* Minimal parcel dispatch emblem — symbolic, no fake map */}
            <line
              x1="18"
              y1="61"
              x2="102"
              y2="61"
              stroke="#DFD2C2"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* Motion breeze lines */}
            <line
              x1="18"
              y1="34"
              x2="30"
              y2="34"
              stroke="#D9985A"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <line
              x1="22"
              y1="42"
              x2="31"
              y2="42"
              stroke="#E6BEA0"
              strokeWidth="2"
              strokeLinecap="round"
            />
            {/* Insulated terracotta parcel box */}
            <rect x="36" y="26" width="25" height="21" rx="4" fill="#C8431A" />
            <rect x="36" y="31" width="25" height="3.5" fill="#F3C178" />
            {/* Scooter silhouette */}
            <path
              d="M43 52 L74 52 L82 37 L90 37"
              stroke="#1C1917"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M66 52 L73 41 L82 41"
              stroke="#B7720B"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              cx="45"
              cy="55"
              r="7"
              fill="#FAF7F2"
              stroke="#1C1917"
              strokeWidth="3"
            />
            <circle
              cx="84"
              cy="55"
              r="7"
              fill="#FAF7F2"
              stroke="#1C1917"
              strokeWidth="3"
            />
            <circle cx="45" cy="55" r="2" fill="#C8431A" />
            <circle cx="84" cy="55" r="2" fill="#C8431A" />
          </>
        )}

        {status === "DELIVERED" && (
          <>
            {/* Warm delivery handi bag + cardamom ribbon */}
            <rect
              x="38"
              y="24"
              width="44"
              height="38"
              rx="6"
              fill="#FFF4EB"
              stroke="#C8431A"
              strokeWidth="2.2"
            />
            <path
              d="M50 24 C50 15, 70 15, 70 24"
              stroke="#B7720B"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <rect x="38" y="38" width="44" height="5" fill="#E9C8A6" />
            <circle cx="82" cy="50" r="13" fill="#1F6B48" />
            <path
              d="M76 50.2 L80.2 54.4 L88.2 45.8"
              stroke="#ECF7F1"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Small festive brass sparks */}
            <path
              d="M27 24 L28.4 27.6 L32 29 L28.4 30.4 L27 34 L25.6 30.4 L22 29 L25.6 27.6 Z"
              fill="#D98B2B"
            />
            <path
              d="M93 18 L94.2 21 L97 22.2 L94.2 23.4 L93 26.2 L91.8 23.4 L89 22.2 L91.8 21 Z"
              fill="#C8431A"
            />
          </>
        )}

        {status === "CANCELLED" && (
          <>
            <rect
              x="34"
              y="16"
              width="44"
              height="44"
              rx="6"
              fill="#FAF7F2"
              stroke="#D8C9BC"
              strokeWidth="2"
            />
            <line
              x1="44"
              y1="30"
              x2="68"
              y2="30"
              stroke="#D5C7BA"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <line
              x1="44"
              y1="39"
              x2="62"
              y2="39"
              stroke="#D5C7BA"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx="78" cy="48" r="14" fill="#B42318" />
            <path
              d="M73 43 L83 53 M83 43 L73 53"
              stroke="#FEF3F2"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          </>
        )}

        {status === "FAILED" && (
          <>
            <path
              d="M60 15 L88 59 H32 Z"
              fill="#FEF3F2"
              stroke="#B42318"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <line
              x1="60"
              y1="30"
              x2="60"
              y2="44"
              stroke="#B42318"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <circle cx="60" cy="51.5" r="2.2" fill="#B42318" />
          </>
        )}
      </svg>
    </div>
  );
}

function ConnectionBadge({
  state,
  lastSyncedLabel,
  onRefresh,
  busy,
}: {
  state?: TrackingConnectionState;
  lastSyncedLabel?: string;
  onRefresh?: () => void;
  busy?: boolean;
}) {
  if (!state) return null;

  if (state === "live") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ma-cardamom-tint)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ma-cardamom)]">
        <Wifi size={12} aria-hidden="true" />
        <span>Live updates</span>
      </span>
    );
  }

  if (state === "reconnecting") {
    return (
      <span
        role="status"
        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ma-turmeric-tint)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ma-turmeric-ink)]"
      >
        <Loader2 size={12} aria-hidden="true" className="animate-spin" />
        <span>Reconnecting…</span>
      </span>
    );
  }

  if (state === "stale" || state === "error") {
    return (
      <div
        role="status"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
          state === "error"
            ? "border-[#F5C2BE] bg-[var(--ma-error-tint)] text-[var(--ma-error)]"
            : "border-[#F0CA82] bg-[var(--ma-turmeric-tint)] text-[var(--ma-turmeric-ink)]"
        }`}
      >
        <span className="flex items-center gap-1.5">
          {state === "error" ? (
            <WifiOff size={14} aria-hidden="true" />
          ) : (
            <AlertTriangle size={14} aria-hidden="true" />
          )}
          <span>
            {state === "error"
              ? "Order updates disconnected."
              : lastSyncedLabel
                ? `Status last updated ${lastSyncedLabel} — may be out of date.`
                : "Order status may be out of date."}
          </span>
        </span>
        {onRefresh && (
          <button
            type="button"
            disabled={busy}
            onClick={onRefresh}
            className="inline-flex min-h-9 items-center gap-1 rounded-full border border-current/25 bg-white px-3 text-xs font-semibold hover:bg-black/[0.02]"
          >
            <RefreshCw size={12} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ma-paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--ma-muted)]">
      <span>
        {lastSyncedLabel ? `Updated ${lastSyncedLabel}` : "Server synced"}
      </span>
    </span>
  );
}

/**
 * In-chat or standalone live order tracking component strictly backed by server
 * status events — never simulates order progression locally.
 */
export function OrderTrackingTimeline({
  order,
  onCancel,
  onRefresh,
  busy = false,
}: {
  order: OrderTrackingData;
  onCancel?: (orderId: string) => void;
  onRefresh?: (orderId: string) => void;
  busy?: boolean;
}) {
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  const cancelled = order.currentStatus === "CANCELLED";
  const failed = order.currentStatus === "FAILED";
  const terminal = cancelled || failed || order.currentStatus === "DELIVERED";
  const currentIndex = stages.findIndex(
    (stage) => stage.status === order.currentStatus,
  );
  const eventMap = new Map(order.events.map((e) => [e.status, e]));
  const currentEvent = eventMap.get(order.currentStatus);
  const meta = stageMeta[order.currentStatus];
  const shortRef = order.orderId.slice(0, 8).toUpperCase();
  const showBannerConnection =
    order.connectionState === "stale" || order.connectionState === "error";

  return (
    <section
      aria-label={`Order ${shortRef} tracking`}
      className="ma-enter rounded-[22px] border border-[var(--ma-border)] bg-[var(--ma-surface)] p-5 shadow-2xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--ma-border)] pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--ma-muted)]">
              Order #{shortRef}
            </p>
            {!showBannerConnection && !terminal && (
              <ConnectionBadge
                state={order.connectionState}
                lastSyncedLabel={order.lastSyncedLabel}
              />
            )}
          </div>
          <h3 className="ma-display mt-0.5 break-words text-lg font-semibold text-[var(--ma-ink)]">
            {order.restaurantName}
          </h3>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <PriceDisplay paise={order.totalPaise} size="md" />
          {!terminal && order.etaMinutes !== undefined && (
            <EtaDisplay etaMinutes={order.etaMinutes} compact />
          )}
        </div>
      </div>

      {/* Stage-driven visual hero strip */}
      <div
        role={cancelled ? "status" : failed ? "alert" : undefined}
        className={`mt-4 flex flex-wrap items-center gap-3.5 rounded-2xl border p-3.5 ${meta.tone}`}
      >
        <OrderStageArtwork status={order.currentStatus} />
        <div className="min-w-[min(100%,180px)] flex-1 space-y-0.5">
          <p className="text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--ma-muted)]">
            Current server status
          </p>
          <p
            className={`ma-display text-lg font-semibold leading-tight ${
              cancelled || failed
                ? "text-[var(--ma-error)]"
                : order.currentStatus === "DELIVERED"
                  ? "text-[var(--ma-cardamom)]"
                  : "text-[var(--ma-ink)]"
            }`}
          >
            {meta.title}
          </p>
          <p className="text-xs leading-relaxed text-[var(--ma-muted)]">
            {failed && order.failureReason
              ? order.failureReason
              : currentEvent?.note || meta.subtitle}
          </p>
          {currentEvent?.timestamp && (
            <p className="ma-nums pt-0.5 text-[11px] font-medium text-[var(--ma-muted)]">
              {cancelled
                ? `Cancelled at ${currentEvent.timestamp}`
                : `Updated ${currentEvent.timestamp}`}
            </p>
          )}
        </div>
      </div>

      {showBannerConnection && !terminal && (
        <div className="mt-3.5">
          <ConnectionBadge
            state={order.connectionState}
            lastSyncedLabel={order.lastSyncedLabel}
            onRefresh={onRefresh ? () => onRefresh(order.orderId) : undefined}
            busy={busy}
          />
        </div>
      )}

      {!cancelled && !failed && (
        <ol className="mt-5">
          {stages.map((stage, index) => {
            const Icon = stage.icon;
            const done =
              index < currentIndex || order.currentStatus === "DELIVERED";
            const active =
              index === currentIndex && order.currentStatus !== "DELIVERED";
            const event = eventMap.get(stage.status);
            const isLast = index === stages.length - 1;

            return (
              <li
                key={stage.status}
                aria-current={active ? "step" : undefined}
                className="relative flex items-start gap-3 pb-4 last:pb-0"
              >
                {!isLast && (
                  <span
                    aria-hidden="true"
                    className={`absolute left-[15px] top-9 bottom-0 w-[2px] rounded-full ${
                      done ? "bg-[var(--ma-cardamom)]" : "bg-[#E7E1D8]"
                    }`}
                  />
                )}
                <span
                  aria-hidden="true"
                  className={`relative z-1 mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${
                    done
                      ? "border-[var(--ma-cardamom)] bg-[var(--ma-cardamom-tint)] text-[var(--ma-cardamom)]"
                      : active
                        ? "ma-status-ring border-[var(--ma-primary)] bg-[var(--ma-tint)] text-[var(--ma-primary)]"
                        : "border-[var(--ma-border)] bg-[var(--ma-paper)] text-[#9B938A]"
                  }`}
                >
                  {done || active ? <Icon size={16} /> : <Circle size={14} />}
                </span>
                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <p
                      className={`text-sm font-semibold ${
                        active
                          ? "text-[var(--ma-primary-hover)]"
                          : done
                            ? "text-[var(--ma-ink)]"
                            : "text-[var(--ma-muted)]"
                      }`}
                    >
                      {stage.label}
                    </p>
                    {event?.timestamp && (
                      <time className="ma-nums shrink-0 text-xs text-[var(--ma-muted)]">
                        {event.timestamp}
                      </time>
                    )}
                  </div>
                  {event?.note && (
                    <p className="mt-0.5 text-xs text-[var(--ma-muted)]">
                      {event.note}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {((order.canCancel && !terminal && onCancel) ||
        (onRefresh && !terminal && !showBannerConnection)) && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ma-border)] pt-4">
          {order.canCancel && !terminal && onCancel ? (
            confirmingCancel ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setConfirmingCancel(false);
                    onCancel(order.orderId);
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--ma-error)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#911C13]"
                >
                  {busy ? (
                    <Loader2
                      size={13}
                      aria-hidden="true"
                      className="animate-spin"
                    />
                  ) : (
                    <XCircle size={14} aria-hidden="true" />
                  )}
                  <span>Confirm cancellation</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmingCancel(false)}
                  className="inline-flex min-h-11 items-center rounded-xl border border-[var(--ma-border)] bg-[var(--ma-paper)] px-3.5 text-xs font-semibold text-[var(--ma-ink)]"
                >
                  Keep order
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmingCancel(true)}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#F2C3BF] bg-[var(--ma-error-tint)] px-4 text-xs font-semibold text-[var(--ma-error)] transition-colors hover:bg-[#FDE4E2]"
              >
                Cancel order
              </button>
            )
          ) : (
            <span />
          )}

          {onRefresh && !terminal && !showBannerConnection && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onRefresh(order.orderId)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--ma-border)] bg-[var(--ma-paper)] px-3.5 text-xs font-semibold text-[var(--ma-muted)] transition-colors hover:text-[var(--ma-ink)]"
            >
              <RefreshCw size={13} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
