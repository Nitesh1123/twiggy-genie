"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { TwiggyWordmark } from "@/components/brand/twiggy-brand";
import { authenticate } from "./actions";

function isPositiveStatus(message: string) {
  return /check your inbox/i.test(message);
}

export function AccountForm({
  configured,
  failed,
}: {
  configured: boolean;
  failed: boolean;
}) {
  const [signup, setSignup] = useState(false);
  const [email, setEmail] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [message, action, pending] = useActionState(authenticate, "");

  const switchMode = (nextSignup: boolean) => {
    setDismissed(true);
    setShowPassword(false);
    setSignup(nextSignup);
  };

  const showMessage = Boolean(message && !dismissed && !pending);
  const positive = showMessage && isPositiveStatus(message);

  return (
    <div className="min-h-dvh bg-[var(--ma-paper)]">
      <header className="border-b border-[var(--ma-border)] bg-[#FFFDF9]">
        <div className="wrap flex min-h-[68px] items-center justify-between gap-3 sm:min-h-[76px]">
          <TwiggyWordmark href="/" size="md" />
          <Link
            href="/preferences"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-[var(--ma-muted)] transition-colors hover:bg-[var(--ma-paper)] hover:text-[var(--ma-ink)]"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Back to preferences</span>
          </Link>
        </div>
      </header>

      <main className="wrap login">
        <form
          action={action}
          onSubmit={() => setDismissed(false)}
          className="panel grid gap-5"
        >
          <div className="space-y-4">
            <div
              role="group"
              aria-label="Account mode"
              className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--ma-border)] bg-[var(--ma-paper)] p-1"
            >
              <button
                type="button"
                aria-pressed={!signup}
                disabled={pending}
                onClick={() => switchMode(false)}
                className={`min-h-11 rounded-lg text-sm font-semibold transition-colors ${
                  !signup
                    ? "bg-[var(--ma-surface)] text-[var(--ma-ink)] shadow-xs"
                    : "text-[var(--ma-muted)] hover:text-[var(--ma-ink)]"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                aria-pressed={signup}
                disabled={pending}
                onClick={() => switchMode(true)}
                className={`min-h-11 rounded-lg text-sm font-semibold transition-colors ${
                  signup
                    ? "bg-[var(--ma-surface)] text-[var(--ma-ink)] shadow-xs"
                    : "text-[var(--ma-muted)] hover:text-[var(--ma-ink)]"
                }`}
              >
                Create account
              </button>
            </div>

            <div>
              <h1>{signup ? "Create account" : "Sign in"}</h1>
              <p className="mt-1.5 text-sm text-[var(--ma-muted)]">
                {signup
                  ? "Save your dietary rules, allergens, address, and order budget privately."
                  : "Access your saved dietary profile across sessions."}
              </p>
            </div>
          </div>

          {failed && !dismissed && !message && (
            <div className="grid gap-2">
              <p
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-[#F5C2BE] bg-[var(--ma-error-tint)] px-3.5 py-3 text-sm font-medium text-[var(--ma-error)]"
              >
                <AlertCircle
                  size={17}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0"
                />
                <span>The confirmation link is invalid or expired.</span>
              </p>
              <p className="text-sm leading-relaxed text-[var(--ma-muted)]">
                A confirmation link works once. If it expired or was already
                used, sign in with your confirmed account or request a fresh
                link. Do not share confirmation links.
              </p>
            </div>
          )}

          {!configured && (
            <p
              role="status"
              className="rounded-xl border border-[#F2D399] bg-[var(--ma-turmeric-tint)] px-3.5 py-3 text-sm text-[var(--ma-turmeric-ink)]"
            >
              Accounts are unavailable in this local preview. You can still try
              preferences as a guest.
            </p>
          )}

          <input
            type="hidden"
            name="mode"
            value={signup ? "signup" : "login"}
          />

          <div className="grid gap-4">
            <label className="grid gap-1.5 text-sm font-semibold text-[var(--ma-ink)]">
              <span>Email address</span>
              <input
                className="ma-field"
                type="email"
                name="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                disabled={!configured}
              />
            </label>

            <div className="grid gap-1.5">
              <label
                htmlFor="auth-password"
                className="text-sm font-semibold text-[var(--ma-ink)]"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  className="ma-field pr-12"
                  name="password"
                  key={signup ? "signup" : "login"}
                  type={showPassword ? "text" : "password"}
                  autoComplete={signup ? "new-password" : "current-password"}
                  placeholder={
                    signup ? "At least 8 characters" : "Enter your password"
                  }
                  minLength={signup ? 8 : 1}
                  maxLength={256}
                  required
                  disabled={!configured}
                />
                <button
                  type="button"
                  disabled={!configured}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-1 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--ma-muted)] transition-colors hover:bg-[var(--ma-paper)] hover:text-[var(--ma-ink)]"
                >
                  {showPassword ? (
                    <EyeOff size={18} aria-hidden="true" />
                  ) : (
                    <Eye size={18} aria-hidden="true" />
                  )}
                </button>
              </div>
              {signup && (
                <small className="text-xs text-[var(--ma-muted)]">
                  Use at least 8 characters.
                </small>
              )}
            </div>
          </div>

          <button
            type="submit"
            className="primary"
            disabled={pending || !configured}
          >
            <span>
              {pending ? "Please wait…" : signup ? "Create account" : "Sign in"}
            </span>
            <ArrowRight size={18} aria-hidden="true" />
          </button>

          {showMessage && (
            <p
              role={positive ? "status" : "alert"}
              className={`flex items-start gap-2 rounded-xl border px-3.5 py-3 text-sm font-medium ${
                positive
                  ? "border-[#BEE3CE] bg-[var(--ma-cardamom-tint)] text-[var(--ma-cardamom)]"
                  : "border-[#F5C2BE] bg-[var(--ma-error-tint)] text-[var(--ma-error)]"
              }`}
            >
              {positive ? (
                <CheckCircle2
                  size={17}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0"
                />
              ) : (
                <AlertCircle
                  size={17}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0"
                />
              )}
              <span>{message}</span>
            </p>
          )}

          <div className="border-t border-[var(--ma-border)] pt-4 text-center">
            <button
              type="button"
              disabled={pending}
              onClick={() => switchMode(!signup)}
              className="inline-flex min-h-11 items-center justify-center rounded-lg px-3 text-sm font-semibold text-[var(--ma-primary)] underline-offset-4 hover:text-[var(--ma-primary-hover)] hover:underline"
            >
              {signup
                ? "Already registered? Sign in"
                : "New to Twiggy Genie? Create account"}
            </button>
          </div>
        </form>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-[var(--ma-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <Lock
              size={13}
              aria-hidden="true"
              className="text-[var(--ma-cardamom)]"
            />
            Private per-account storage
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck
              size={13}
              aria-hidden="true"
              className="text-[var(--ma-cardamom)]"
            />
            Dietary &amp; allergen guardrails enforced server-side
          </span>
        </div>
      </main>
    </div>
  );
}
