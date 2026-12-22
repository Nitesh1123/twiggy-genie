"use client";

import { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Loader2,
  PauseCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  ShoppingBag,
  SlidersHorizontal,
  Truck,
  UtensilsCrossed,
  Wrench,
  XCircle,
} from "lucide-react";
import {
  formatToolActivityLabel,
  getToolActivityCategory,
  pickPrimaryToolStep,
  sanitizeToolParameters,
} from "./adapters";
import type { ToolStepStatus, ToolTraceStep } from "./types";

const statusBadge: Record<ToolStepStatus, { label: string; cls: string }> = {
  running: {
    label: "Running",
    cls: "bg-[var(--ma-tint)] text-[var(--ma-primary-hover)]",
  },
  retrying: {
    label: "Retrying",
    cls: "bg-[var(--ma-turmeric-tint)] text-[var(--ma-turmeric-ink)]",
  },
  completed: {
    label: "Done",
    cls: "bg-[var(--ma-cardamom-tint)] text-[var(--ma-cardamom)]",
  },
  failed: {
    label: "Failed",
    cls: "bg-[var(--ma-error-tint)] text-[var(--ma-error)]",
  },
  interrupted: {
    label: "Interrupted",
    cls: "bg-[#EFEAE3] text-[var(--ma-muted)]",
  },
  blocked: {
    label: "Blocked",
    cls: "bg-[var(--ma-turmeric-tint)] text-[var(--ma-turmeric-ink)]",
  },
};

function ActivityIcon({
  toolName,
  status,
  preferCategory = false,
}: {
  toolName: string;
  status: ToolStepStatus;
  preferCategory?: boolean;
}) {
  if (status === "running") {
    return (
      <Loader2
        size={14}
        aria-hidden="true"
        className="shrink-0 animate-spin text-[var(--ma-primary)]"
      />
    );
  }
  if (status === "retrying") {
    return (
      <RefreshCw
        size={14}
        aria-hidden="true"
        className="shrink-0 animate-spin text-[var(--ma-turmeric)]"
      />
    );
  }
  if (status === "interrupted") {
    return (
      <PauseCircle
        size={14}
        aria-hidden="true"
        className="shrink-0 text-[var(--ma-muted)]"
      />
    );
  }
  if (status === "blocked") {
    return (
      <ShieldAlert
        size={14}
        aria-hidden="true"
        className="shrink-0 text-[var(--ma-turmeric)]"
      />
    );
  }
  if (status === "failed") {
    return (
      <XCircle
        size={14}
        aria-hidden="true"
        className="shrink-0 text-[var(--ma-error)]"
      />
    );
  }
  if (!preferCategory) {
    return (
      <CheckCircle2
        size={14}
        aria-hidden="true"
        className="shrink-0 text-[var(--ma-cardamom)]"
      />
    );
  }

  const category = getToolActivityCategory(toolName);
  const iconCls = "shrink-0 text-[var(--ma-primary)]";
  if (category === "search")
    return <Search size={14} aria-hidden="true" className={iconCls} />;
  if (category === "menu")
    return <UtensilsCrossed size={14} aria-hidden="true" className={iconCls} />;
  if (category === "preferences")
    return (
      <SlidersHorizontal size={14} aria-hidden="true" className={iconCls} />
    );
  if (category === "cart")
    return <ShoppingBag size={14} aria-hidden="true" className={iconCls} />;
  if (category === "confirmation")
    return <ClipboardCheck size={14} aria-hidden="true" className={iconCls} />;
  if (category === "tracking")
    return <Truck size={14} aria-hidden="true" className={iconCls} />;
  return <Wrench size={14} aria-hidden="true" className={iconCls} />;
}

/**
 * Collapsible transparent AI & MCP tool-activity disclosure backed strictly by
 * actual server events. Redacts sensitive parameter keys as defense in depth.
 */
export function GenieSteps({
  steps,
  defaultExpanded = false,
}: {
  steps: ToolTraceStep[];
  defaultExpanded?: boolean;
}) {
  const [open, setOpen] = useState(defaultExpanded);

  if (!steps.length) return null;

  const primaryStep = pickPrimaryToolStep(steps);
  const headline = formatToolActivityLabel(
    primaryStep.toolName,
    primaryStep.status,
    primaryStep.label,
  );
  const totalMs = steps.reduce((acc, s) => acc + (s.durationMs ?? 0), 0);
  const hasRunning = steps.some(
    (s) => s.status === "running" || s.status === "retrying",
  );
  const hasFailed = steps.some((s) => s.status === "failed");
  const hasBlocked = steps.some((s) => s.status === "blocked");

  return (
    <div
      className={`rounded-xl border text-xs transition-colors ${
        hasFailed
          ? "border-[#F1C8C4] bg-[#FFF9F8]"
          : hasBlocked
            ? "border-[#EED299] bg-[var(--ma-turmeric-tint)]"
            : hasRunning
              ? "border-[#ECD2BE] bg-[var(--ma-tint)]"
              : "border-[var(--ma-border)] bg-[var(--ma-paper)]"
      }`}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-left transition-colors hover:bg-black/[0.025]"
      >
        <span className="flex min-w-0 items-center gap-2 font-semibold text-[var(--ma-ink)]">
          <ActivityIcon
            toolName={primaryStep.toolName}
            status={primaryStep.status}
            preferCategory
          />
          <span className="truncate">{headline}</span>
          {steps.length > 1 && (
            <span className="ma-nums shrink-0 rounded-full border border-[var(--ma-border)] bg-white/85 px-2 py-0.5 text-[11px] font-medium text-[var(--ma-muted)]">
              {steps.length} steps
            </span>
          )}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--ma-muted)]">
          {totalMs > 0 && <span className="ma-nums">{totalMs} ms</span>}
          <span className="hidden text-[11px] font-semibold text-[var(--ma-muted)] sm:inline">
            {open ? "Hide" : "Trace"}
          </span>
          <span className="sr-only">
            {open
              ? "Hide MCP tool execution details"
              : "Inspect MCP tool execution details"}
          </span>
          {open ? (
            <ChevronDown size={15} aria-hidden="true" />
          ) : (
            <ChevronRight size={15} aria-hidden="true" />
          )}
        </span>
      </button>

      {open && (
        <div className="border-t border-[var(--ma-border)] px-3.5 pb-2 pt-2">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ma-muted)]">
            <span className="font-semibold uppercase tracking-[0.04em]">
              Sanitized MCP tool activity
            </span>
            <span className="ma-nums">
              {steps.length} {steps.length === 1 ? "call" : "calls"} recorded
            </span>
          </div>

          <ol className="divide-y divide-[var(--ma-border)]">
            {steps.map((step) => {
              const safeParams = sanitizeToolParameters(step.parameters);
              const paramEntries = Object.entries(safeParams);
              const badge = statusBadge[step.status];
              const friendlyLabel = formatToolActivityLabel(
                step.toolName,
                step.status,
                step.label,
              );

              return (
                <li key={step.id} className="py-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                      <ActivityIcon
                        toolName={step.toolName}
                        status={step.status}
                      />
                      <span className="font-semibold leading-snug text-[var(--ma-ink)]">
                        {friendlyLabel}
                      </span>
                      <code className="shrink-0 rounded border border-[var(--ma-border)] bg-white px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ma-muted)]">
                        {step.toolName}
                      </code>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                      {step.durationMs !== undefined && (
                        <span className="ma-nums text-[11px] text-[var(--ma-muted)]">
                          {step.durationMs} ms
                        </span>
                      )}
                    </div>
                  </div>

                  {step.summary && (
                    <p className="mt-1 break-words pl-6 text-[12px] leading-relaxed text-[var(--ma-muted)]">
                      {step.summary}
                    </p>
                  )}

                  {paramEntries.length > 0 && (
                    <dl className="mt-1.5 flex flex-wrap gap-1.5 pl-6">
                      {paramEntries.map(([k, v]) => (
                        <div
                          key={k}
                          className="inline-flex max-w-full items-center gap-1 rounded-md border border-[var(--ma-border)] bg-white px-2 py-0.5 text-[11px]"
                        >
                          <dt className="text-[var(--ma-muted)]">{k}:</dt>
                          <dd className="truncate font-medium text-[var(--ma-ink)]">
                            {String(v)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}
