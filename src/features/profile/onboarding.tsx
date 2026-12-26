"use client";

import { useRef, useState, useSyncExternalStore, useTransition } from "react";
import Image from "next/image";
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  Check,
  Drumstick,
  Egg,
  House,
  Leaf,
  MapPin,
  PencilLine,
  Plus,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Sprout,
  X,
} from "lucide-react";
import {
  allergenOptions,
  diets,
  dietSchema,
  profileSchema,
  type Profile,
} from "@/lib/preferences";
import { AppHeader } from "@/components/shell/app-header";
import { formatAllergenLabel } from "@/components/ordering/indicators";
import { OFFICIAL_CITIES } from "@/components/ordering/types";
import { signOut } from "@/features/auth/actions";
import { Preview } from "./preview";
import { saveProfile } from "./save";

const initial: Profile = {
  diet: "veg",
  allergens: ["peanuts"],
  budget: 300,
  city: "Bengaluru",
  address: "",
};

const icons = { veg: Leaf, jain: Sprout, eggetarian: Egg, nonveg: Drumstick };
const budgetPresets = [250, 450, 750, 1500, 2500] as const;
const highValueThreshold = 2000;
const storageKey = "twiggy.guest";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

function guestDraft() {
  try {
    return sessionStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function readDraft(raw: string | null) {
  if (raw) {
    try {
      return profileSchema.safeParse(JSON.parse(raw)).data;
    } catch {
      return undefined;
    }
  }
}

export function Onboarding({
  account,
  saved,
  preview,
}: {
  account: boolean;
  saved?: Profile;
  preview: boolean;
}) {
  const raw = useSyncExternalStore(subscribe, guestDraft, () => null);
  const [edited, setForm] = useState<Profile>();
  // A guest draft can seed first-time setup, but only Save profile can persist it.
  const draft = saved ? undefined : readDraft(raw);
  const form = edited ?? saved ?? draft ?? initial;

  // Keeps empty/in-progress numeric typing smooth without silently clamping values > ₹2,000.
  const [budgetDraft, setBudgetDraft] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, startTransition] = useTransition();
  const help = useRef<HTMLDialogElement>(null);

  const displayedBudget =
    budgetDraft !== null
      ? budgetDraft
      : form.budget > 0
        ? String(form.budget)
        : "";
  const isBudgetCleared = budgetDraft === "";
  const isHighValueBudget =
    Number.isFinite(form.budget) && form.budget > highValueThreshold;

  function change(patch: Partial<Profile>) {
    setForm({ ...form, ...patch });
    setStatus("");
  }

  function handleBudgetTextChange(rawValue: string) {
    setBudgetDraft(rawValue);
    if (rawValue.trim() === "") {
      change({ budget: 0 });
      return;
    }
    const parsed = Number(rawValue);
    change({ budget: Number.isFinite(parsed) ? parsed : 0 });
  }

  function handleBudgetNumericSelect(value: number) {
    setBudgetDraft(null);
    change({ budget: value });
  }

  function reset() {
    setForm(saved ?? initial);
    setBudgetDraft(null);
    setSubmitted(false);
    setStatus("");
    setMore(false);
    if (!account) {
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        setStatus("Couldn’t clear tab storage.");
      }
    }
  }

  const validation = profileSchema.safeParse(form);
  function invalid(key: keyof Profile) {
    return (
      submitted &&
      !validation.success &&
      validation.error.issues.some((i) => i.path[0] === key)
    );
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setStatus("");
    if (!validation.success) {
      const first = validation.error.issues[0].path[0];
      if (typeof first === "string") document.getElementById(first)?.focus();
      return;
    }
    if (!account) {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(validation.data));
        setBudgetDraft(null);
        setStatus("Saved for this tab. Reset to clear your preferences.");
      } catch {
        setStatus(
          "Tab storage is unavailable. Your changes couldn’t be saved.",
        );
      }
      return;
    }
    startTransition(async () => {
      try {
        const error = await saveProfile(validation.data);
        if (error) return setStatus(error);
        setForm(validation.data);
        setBudgetDraft(null);
        if (draft && guestDraft() === raw) {
          try {
            sessionStorage.removeItem(storageKey);
          } catch {
            setStatus(
              "Profile saved. Couldn’t clear the guest draft in this tab.",
            );
            return;
          }
        }
        setStatus("Profile saved.");
      } catch {
        setStatus("Couldn’t reach the server. Please try again.");
      }
    });
  }

  const sliderValue = Math.max(100, Math.min(2000, form.budget || 100));
  const sliderFill = Number(
    Math.max(0, Math.min(100, ((sliderValue - 100) / 1900) * 100)).toFixed(2),
  );

  return (
    <div className="min-h-dvh bg-[var(--ma-paper)]">
      <AppHeader
        account={account}
        signOutAction={signOut}
        onOpenHelp={() => help.current?.showModal()}
        navItems={
          account
            ? [
                { label: "Order", href: "/order" },
                { label: "Preferences", href: "/profile", active: true },
              ]
            : undefined
        }
        statusLabel={
          account ? "Private account · Synced" : "Guest mode · This tab only"
        }
      />

      <dialog
        ref={help}
        aria-labelledby="help-heading"
        className="ma-dialog"
        onClick={(event) => {
          if (event.target === event.currentTarget) help.current?.close();
        }}
      >
        <div className="grid gap-4 p-6 sm:p-7">
          <div className="flex items-center justify-between gap-3">
            <h2
              id="help-heading"
              className="ma-display text-xl font-semibold tracking-[-0.02em] text-[var(--ma-ink)]"
            >
              How it works
            </h2>
            <button
              type="button"
              aria-label="Close"
              onClick={() => help.current?.close()}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-transparent text-[var(--ma-muted)] transition-colors hover:border-[var(--ma-border)] hover:bg-[var(--ma-paper)] hover:text-[var(--ma-ink)]"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <p className="text-sm leading-relaxed text-[var(--ma-ink)]">
            Set your diet, allergens, and budget. The preview applies these
            rules immediately to explain which sample dishes match and why
            others are excluded.
          </p>
          <p className="text-sm leading-relaxed text-[var(--ma-muted)]">
            Your city and address prepare your delivery profile. They don’t
            change the sample menu. Sign in and open Order with Genie to search
            real menus, build a cart, and confirm orders using these saved
            rules.
          </p>
          <p className="rounded-xl border border-[var(--ma-border)] bg-[var(--ma-paper)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--ma-muted)]">
            {account
              ? "Changes save privately to your authenticated account."
              : "Guest preferences stay in this browser tab after you save. Reset clears them."}
          </p>
        </div>
      </dialog>

      <main className="wrap pb-14 pt-6 sm:pt-8">
        <section className="mb-6 grid items-center gap-4 sm:mb-7 md:grid-cols-[1fr_auto] md:gap-8">
          <div className="min-w-0">
            <div className="mb-2.5 inline-flex items-center gap-2 rounded-full border border-[#F0D9C5] bg-[var(--ma-tint)] px-3 py-1 text-xs font-semibold text-[var(--ma-primary)]">
              <span>{account ? "Private taste profile" : "Guest preview"}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--ma-muted)]">
                Dietary &amp; budget guardrails
              </span>
            </div>
            <h1 className="ma-display text-[clamp(2rem,4.4vw,3.35rem)] font-semibold leading-[1.09] tracking-[-0.03em] text-[var(--ma-ink)]">
              {account ? "Your food " : "Let’s get to know your "}
              <em className="italic font-medium text-[var(--ma-primary)]">
                {account ? "profile" : "taste"}.
              </em>
            </h1>
            <p className="mt-2.5 max-w-[54ch] text-base leading-relaxed text-[var(--ma-muted)] sm:text-[17px]">
              Personalize your Indian food concierge with your diet, allergens,
              delivery details, and budget.
            </p>
            {preview && (
              <div className="mt-4 lg:hidden">
                <a
                  href="#preview"
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#E7D4C3] bg-[var(--ma-surface)] px-4 text-sm font-semibold text-[var(--ma-primary)] shadow-2xs transition-colors hover:bg-[var(--ma-tint)]"
                >
                  <span>View sample matches</span>
                  <ArrowDown size={15} aria-hidden="true" />
                </a>
              </div>
            )}
          </div>

          <div className="hidden justify-self-end md:block">
            <Image
              src="/genie.svg"
              alt=""
              width={320}
              height={128}
              unoptimized
              priority
              className="h-auto w-[220px] lg:w-[310px]"
            />
          </div>
        </section>

        <div className="grid items-start gap-6 lg:grid-cols-[1.06fr_1fr]">
          <form className="panel min-w-0" onSubmit={submit} noValidate>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ma-border)] pb-4">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--ma-tint)] text-[var(--ma-primary)]">
                  <SlidersHorizontal size={19} aria-hidden="true" />
                </span>
                <div>
                  <h2 className="ma-display text-xl font-semibold tracking-[-0.02em] text-[var(--ma-ink)]">
                    Your preferences
                  </h2>
                </div>
              </div>
              <button
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-transparent px-3 text-sm font-medium text-[var(--ma-muted)] transition-colors hover:border-[var(--ma-border)] hover:bg-[var(--ma-paper)] hover:text-[var(--ma-primary)]"
                title={
                  account
                    ? "Restore the last saved preferences"
                    : "Clear the preferences saved in this tab"
                }
                type="button"
                onClick={reset}
                disabled={busy}
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>Reset</span>
              </button>
            </div>

            <fieldset className="mt-5 grid min-w-0 gap-6" disabled={busy}>
              <legend className="sr-only">Delivery and food preferences</legend>

              <div className="grid items-start gap-4 sm:grid-cols-[2fr_3fr]">
                <div className="grid gap-1.5">
                  <label
                    htmlFor="city"
                    className="text-sm font-semibold text-[var(--ma-ink)]"
                  >
                    Delivery city
                  </label>
                  <span className="relative block">
                    <MapPin
                      size={17}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ma-muted)]"
                    />
                    <input
                      className="ma-field pl-10"
                      id="city"
                      list="official-cities"
                      autoComplete="address-level2"
                      maxLength={80}
                      value={form.city}
                      required
                      aria-invalid={invalid("city")}
                      onChange={(e) => change({ city: e.target.value })}
                    />
                    <datalist id="official-cities">
                      {OFFICIAL_CITIES.map((cityName) => (
                        <option key={cityName} value={cityName} />
                      ))}
                    </datalist>
                  </span>
                  {invalid("city") && (
                    <small
                      role="alert"
                      className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-[var(--ma-error)]"
                    >
                      <AlertCircle size={14} aria-hidden="true" />
                      <span>Enter a valid city.</span>
                    </small>
                  )}
                </div>

                <label className="grid gap-1.5 text-sm font-semibold text-[var(--ma-ink)]">
                  <span>
                    Delivery address{" "}
                    <span className="text-xs font-normal text-[var(--ma-muted)]">
                      (optional)
                    </span>
                  </span>
                  <span className="relative block">
                    <House
                      size={17}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ma-muted)]"
                    />
                    <input
                      id="address"
                      className={`ma-field pl-10 ${form.address ? "pr-11" : ""}`}
                      aria-invalid={invalid("address")}
                      autoComplete="street-address"
                      placeholder="House no., street, area (optional)"
                      value={form.address}
                      maxLength={300}
                      onChange={(e) => change({ address: e.target.value })}
                    />
                    {form.address && (
                      <button
                        type="button"
                        aria-label="Clear delivery address"
                        onClick={() => change({ address: "" })}
                        className="absolute right-1 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-[var(--ma-muted)] transition-colors hover:bg-[var(--ma-paper)] hover:text-[var(--ma-ink)]"
                      >
                        <X size={15} aria-hidden="true" />
                      </button>
                    )}
                  </span>
                  {invalid("address") && (
                    <small
                      role="alert"
                      className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-[var(--ma-error)]"
                    >
                      <AlertCircle size={14} aria-hidden="true" />
                      <span>Enter at least 5 characters, or leave blank.</span>
                    </small>
                  )}
                </label>
              </div>

              <div
                className="-mt-2 flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Supported delivery cities"
              >
                {OFFICIAL_CITIES.map((cityName) => {
                  const selected =
                    form.city.trim().toLowerCase() === cityName.toLowerCase();
                  return (
                    <button
                      key={cityName}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => change({ city: cityName })}
                      className={`inline-flex min-h-11 items-center rounded-full border px-3 text-xs font-medium transition-colors sm:min-h-9 ${
                        selected
                          ? "border-[var(--ma-primary)] bg-[var(--ma-tint)] font-semibold text-[var(--ma-primary-hover)]"
                          : "border-[var(--ma-border)] bg-[var(--ma-paper)] text-[var(--ma-muted)] hover:border-[#D99173] hover:text-[var(--ma-ink)]"
                      }`}
                    >
                      {cityName}
                    </button>
                  );
                })}
              </div>

              <fieldset>
                <legend className="mb-2.5 text-sm font-semibold text-[var(--ma-ink)]">
                  Dietary preference
                </legend>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {dietSchema.options.map((key) => {
                    const Icon = icons[key];
                    const selected = form.diet === key;
                    return (
                      <label
                        key={key}
                        className={`ma-diet-card ma-kind-${key} relative flex min-h-[54px] cursor-pointer items-center justify-center gap-2 rounded-xl border px-2.5 py-2.5 text-center text-xs font-semibold transition-colors sm:min-h-[76px] sm:flex-col sm:gap-1.5 sm:text-[13px] ${
                          selected
                            ? "border-[var(--ma-primary)] bg-[var(--ma-tint)] text-[var(--ma-primary-hover)] shadow-[inset_0_0_0_0.5px_var(--ma-primary)]"
                            : "border-[#DDD6CB] bg-[var(--ma-surface)] text-[var(--ma-ink)] hover:border-[#D99173]"
                        }`}
                      >
                        <input
                          type="radio"
                          name="diet"
                          value={key}
                          checked={selected}
                          onChange={() => change({ diet: key })}
                          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        />
                        <Icon
                          aria-hidden="true"
                          size={20}
                          style={{ color: "var(--ma-kind)" }}
                        />
                        <span>{diets[key]}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-2.5 text-sm font-semibold text-[var(--ma-ink)]">
                  Allergens to avoid{" "}
                  <span className="ml-1 text-xs font-normal text-[var(--ma-muted)]">
                    Covers dairy, gluten, soy, peanuts, tree nuts, eggs &amp;
                    shellfish
                  </span>
                </legend>
                <div className="flex flex-wrap gap-2">
                  {allergenOptions.map((item, index) => {
                    const active = form.allergens.includes(item);
                    if (index > 4 && !more && !active) return null;
                    return (
                      <button
                        key={item}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          change({
                            allergens: active
                              ? form.allergens.filter((a) => a !== item)
                              : [...form.allergens, item],
                          })
                        }
                        className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors sm:min-h-10 ${
                          active
                            ? "border-[var(--ma-primary)] bg-[var(--ma-tint)] font-semibold text-[var(--ma-primary-hover)]"
                            : "border-[#DDD6CB] bg-[var(--ma-surface)] text-[var(--ma-ink)] hover:border-[#D99173]"
                        }`}
                      >
                        {active && <Check size={14} aria-hidden="true" />}
                        <span>{formatAllergenLabel(item)}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-expanded={more}
                    onClick={() => setMore(!more)}
                    className="inline-flex min-h-11 items-center gap-1 rounded-full border border-dashed border-[#CFC6B8] bg-[var(--ma-paper)] px-3.5 text-[13px] font-medium text-[var(--ma-muted)] transition-colors hover:border-[var(--ma-primary)] hover:text-[var(--ma-ink)] sm:min-h-10"
                  >
                    {more ? (
                      <X size={14} aria-hidden="true" />
                    ) : (
                      <Plus size={14} aria-hidden="true" />
                    )}
                    <span>{more ? "Less" : "More"}</span>
                  </button>
                </div>
              </fieldset>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="budget"
                    className="text-sm font-semibold text-[var(--ma-ink)]"
                  >
                    Default budget{" "}
                    <span className="ml-1 text-xs font-normal text-[var(--ma-muted)]">
                      per order
                    </span>
                  </label>
                  <div
                    className={`inline-flex min-h-11 items-center gap-1 rounded-xl border bg-[var(--ma-tint)] px-3 transition-colors focus-within:border-[var(--ma-primary)] focus-within:bg-white ${
                      invalid("budget")
                        ? "border-[var(--ma-error)] bg-[var(--ma-error-tint)]"
                        : "border-[#E9C9B3] hover:border-[var(--ma-primary)]"
                    }`}
                  >
                    <span
                      className="ma-nums text-base font-bold text-[var(--ma-primary-hover)]"
                      aria-hidden="true"
                    >
                      ₹
                    </span>
                    <input
                      id="budget"
                      type="number"
                      min="0.01"
                      step="0.01"
                      max="10000000"
                      value={displayedBudget}
                      placeholder="300"
                      onChange={(e) => handleBudgetTextChange(e.target.value)}
                      onBlur={() => {
                        if (budgetDraft !== null && budgetDraft.trim() !== "") {
                          const parsed = Number(budgetDraft);
                          if (Number.isFinite(parsed) && parsed > 0) {
                            setBudgetDraft(null);
                          }
                        }
                      }}
                      aria-invalid={invalid("budget")}
                      className="ma-nums w-20 bg-transparent text-base font-bold text-[var(--ma-primary-hover)] outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                    <PencilLine
                      size={14}
                      aria-hidden="true"
                      className="text-[var(--ma-muted)]"
                    />
                  </div>
                </div>

                <div className="py-1">
                  <input
                    aria-label="Budget slider in rupees"
                    className="ma-slider"
                    type="range"
                    min="100"
                    max="2000"
                    step="50"
                    value={sliderValue}
                    style={{ backgroundSize: `${sliderFill}% 100%` }}
                    onChange={(e) =>
                      handleBudgetNumericSelect(Number(e.target.value))
                    }
                  />
                  <div className="ma-nums mt-2 flex items-center justify-between gap-2 text-xs text-[var(--ma-muted)]">
                    <span>₹100</span>
                    <span className="hidden sm:inline">
                      Slider up to ₹2,000 · Type higher above
                    </span>
                    <span>₹2,000</span>
                  </div>
                </div>

                <div
                  className="flex flex-wrap gap-1.5"
                  aria-label="Quick budget presets"
                >
                  {budgetPresets.map((amount) => {
                    const isActive = !isBudgetCleared && form.budget === amount;
                    return (
                      <button
                        key={amount}
                        type="button"
                        onClick={() => handleBudgetNumericSelect(amount)}
                        className={`ma-nums inline-flex min-h-11 items-center rounded-full border px-3 text-xs font-semibold transition-colors sm:min-h-10 ${
                          isActive
                            ? "border-[var(--ma-primary)] bg-[var(--ma-tint)] text-[var(--ma-primary-hover)]"
                            : "border-[var(--ma-border)] bg-[var(--ma-paper)] text-[var(--ma-muted)] hover:border-[#D99173] hover:text-[var(--ma-ink)]"
                        }`}
                      >
                        ₹{amount.toLocaleString("en-IN")}
                      </button>
                    );
                  })}
                </div>

                {isHighValueBudget ? (
                  <p className="flex items-start gap-2 rounded-xl border border-[#F1D296] bg-[var(--ma-turmeric-tint)] px-3 py-2.5 text-xs leading-relaxed font-medium text-[var(--ma-turmeric-ink)]">
                    <ShieldAlert
                      size={15}
                      aria-hidden="true"
                      className="mt-0.5 shrink-0 text-[var(--ma-turmeric)]"
                    />
                    <span>
                      Your ₹{form.budget.toLocaleString("en-IN")} budget is
                      saved without clamping. Orders above ₹2,000 require an
                      additional confirmation step before placing.
                    </span>
                  </p>
                ) : (
                  <p className="text-xs text-[var(--ma-muted)]">
                    ₹2,000 is not a spending cap — orders above ₹2,000 simply
                    require an extra approval step at checkout.
                  </p>
                )}

                {isBudgetCleared && !invalid("budget") && (
                  <p className="text-xs font-medium text-[var(--ma-muted)]">
                    Enter an amount in rupees or pick a preset above.
                  </p>
                )}

                {invalid("budget") && (
                  <small
                    role="alert"
                    className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-[var(--ma-error)]"
                  >
                    <AlertCircle size={14} aria-hidden="true" />
                    <span>
                      Enter ₹0.01 to ₹1,00,00,000 with at most two decimals.
                    </span>
                  </small>
                )}
              </div>

              <div className="pt-1">
                <button type="submit" className="primary" disabled={busy}>
                  <span>
                    {busy
                      ? "Saving…"
                      : account
                        ? "Save profile"
                        : "Save preferences"}
                  </span>
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
                <p
                  className="mt-2.5 text-center text-xs text-[var(--ma-muted)]"
                  role="status"
                >
                  {status ||
                    (!account
                      ? "Guest mode · Saved in this browser tab only."
                      : !saved
                        ? draft && !edited
                          ? "Review this tab’s guest preferences before saving your profile."
                          : "Save to create your private delivery profile."
                        : "Saved preferences are private to your account.")}
                </p>
              </div>
            </fieldset>
          </form>

          <Preview profile={form} enabled={preview} />
        </div>
      </main>
    </div>
  );
}
