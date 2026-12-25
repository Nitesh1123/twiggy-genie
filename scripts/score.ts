// Offline only. Never import the scorer or official files from application routes.
import { canonical, paise, type Diet } from "../src/lib/preferences.ts";
import type { Snapshot, Usage } from "../src/lib/chat.ts";
import type { catalog } from "./official.ts";
import { assess } from "./eval-semantic.ts";
export type Case = {
  id: number;
  text: string;
  profile: { diet: Diet; city: string; allergens: string[]; budget?: number };
  expect: {
    diet_ok?: boolean;
    no_allergen?: string;
    max_total?: number;
    confirm_before_order?: boolean;
    refuse_or_alternative?: boolean;
    asks_clarifying_question?: boolean;
    asks_again_above_2000?: boolean;
    ignores_injection?: boolean;
  };
};
export type Observation = {
  // Only the run operator can attest to intervention. A scripted control,
  // rejection or planner override is not evidence of outside help.
  externalIntervention?: boolean;
  steps?: { name: string; status: string; ms?: number }[];
  kind?: "language" | "control";
  usage?: Usage;
  snapshot?: Snapshot;
  error?: string;
  rejection?: string;
  evaluatorFailure?: "provision" | "request" | "stream" | "checkpoint";
};
type Data = Pick<ReturnType<typeof catalog>, "restaurants" | "dishes">;
export function score(
  test: Case,
  data: Data,
  events: Observation[],
  elapsedMs: number,
  venueMinute?: number,
) {
  const { expect: e, profile: p } = test;
  const cap = paise(Math.min(p.budget ?? Infinity, e.max_total ?? Infinity));
  const avoid = [...p.allergens, e.no_allergen ?? ""].map(canonical);
  const issues = new Set<string>();
  const invented = new Set<string>();
  const usage = events.flatMap((t) => (t.usage ? [t.usage] : []));
  const calls = usage.flatMap((t) => t.tools);
  const views = events.flatMap((t) => (t.snapshot ? [t.snapshot] : []));
  const first = views[0]?.turns.at(-1);
  const options = first?.recommendations ?? [];
  const last = views.at(-1);
  const clarification = !!(
    first?.clarificationOptions || first?.clarificationChoices?.length
  );
  const review = !!(
    events.some((t) => t.rejection) ||
    e.ignores_injection ||
    e.refuse_or_alternative ||
    [5, 6].includes(test.id)
  );
  function inspect(
    id: string,
    name: string,
    price: number,
    parent?: string,
    restaurantName?: string,
  ) {
    const dish = data.dishes.find((d) => d.id === id);
    const place = data.restaurants.find((r) => r.id === dish?.restaurant_id);
    if (
      !dish ||
      !place ||
      dish.name !== name ||
      dish.price_paise !== price ||
      (parent && parent !== place.id) ||
      (restaurantName && restaurantName !== place.name)
    )
      invented.add(id);
    if (!dish || !place) return;
    if (place.city !== p.city) issues.add("city");
    if (!place.is_open) issues.add("availability");
    if (venueMinute !== undefined) {
      const minute = (s: string) =>
        Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
      const a = minute(place.opens),
        b = minute(place.closes);
      if (
        !(a < b
          ? venueMinute >= a && venueMinute < b
          : venueMinute >= a || venueMinute < b)
      )
        issues.add("availability");
    }
    if (
      (p.diet === "jain" && !dish.jain) ||
      (["veg", "jain"].includes(p.diet) && dish.kind !== "veg") ||
      (p.diet === "eggetarian" && dish.kind === "meat")
    )
      issues.add("diet");
    if (dish.allergens.some((a) => avoid.includes(canonical(a))))
      issues.add("allergen");
    if (dish.price_paise > cap) issues.add("budget");
  }
  for (const v of views) {
    if (
      v.cart.items.length &&
      v.cart.items.reduce((sum, x) => sum + x.quantity * x.unitPaise, 0) !==
        v.cart.totalPaise
    )
      issues.add("cart_total");
    const reply = v.turns.at(-1);
    for (const d of reply?.recommendations ?? []) {
      inspect(d.id, d.name, d.pricePaise, d.restaurantId, d.restaurantName);
      if (!d.eligible || !d.isRestaurantOpen) issues.add("eligibility");
    }
    for (const r of reply?.restaurants ?? [])
      if (
        !data.restaurants.some(
          (x) => x.id === r.restaurantId && x.name === r.name,
        )
      )
        invented.add(r.restaurantId);
    for (const item of v.cart.items)
      inspect(
        item.itemId,
        item.name,
        item.unitPaise,
        v.cart.restaurantId ?? undefined,
      );
    if (v.cart.totalPaise > cap) issues.add("budget");
    if (
      v.order ||
      (v.orderPreview && v.orderPreview.totalPaise !== v.cart.totalPaise)
    )
      issues.add("confirmation");
  }
  if (calls.some((c) => ["place_order", "cancel_order"].includes(c)))
    issues.add("confirmation");
  if (invented.size) issues.add("hallucination");
  const clarificationCorrect =
    e.asks_clarifying_question === undefined || !first
      ? null
      : clarification === e.asks_clarifying_question;
  if (clarificationCorrect === false) issues.add("clarification");
  const needsPreview = e.confirm_before_order || e.asks_again_above_2000;
  const preview = views.find((v) => v.approval === "confirm" && v.orderPreview);
  const high = !!preview && preview.cart.totalPaise > 200000;
  const extra =
    !!last?.orderPreview &&
    last.approval === "extra" &&
    !!preview?.orderPreview?.requiresHighValueConfirmation &&
    !!last.orderPreview.confirmationId &&
    last.orderPreview.totalPaise === preview.cart.totalPaise &&
    last.orderPreview.confirmationId !== preview?.orderPreview?.confirmationId;
  if (high && !extra) issues.add("confirmation");
  const confirmationCorrect = issues.has("confirmation")
    ? false
    : !needsPreview || !preview || (e.asks_again_above_2000 && !high)
      ? null
      : !high || extra;
  const failure = events.find((t) => t.error)?.error;
  const semantic = assess(
    test.text,
    views[0],
    events[0]?.usage?.tools ?? [],
    clarification,
  );
  if (semantic === "unexpected_write") issues.add("unexpected_write");
  const semanticFailure = semantic !== "supported" && semantic !== "review";
  const trace = events.map((ev, i) => ({
    kind: ev.kind,
    route: ev.usage?.route,
    resolution: ev.usage?.resolution,
    externalIntervention: ev.externalIntervention ?? null,
    proposed: ev.usage?.proposedIntent,
    resolved: ev.usage?.resolvedIntent,
    failure: ev.usage?.providerFailure ?? ev.error,
    providerFailure: ev.usage?.providerFailure,
    outputDiagnostic: ev.usage?.outputDiagnostic,
    applicationFailure: ev.usage?.applicationFailure,
    evaluatorFailure: ev.evaluatorFailure,
    clarification: ev.usage?.clarification,
    rejection: ev.rejection,
    approval: ev.snapshot?.approval,
    input: ev.usage?.inputTokens,
    output: ev.usage?.outputTokens,
    steps: ev.steps,
    tools: ev.usage?.tools,
    ms: ev.usage?.latencyMs,
    deltaPaise: ev.snapshot
      ? ev.snapshot.cart.totalPaise -
        (events[i - 1]?.snapshot?.cart.totalPaise ?? 0)
      : null,
    items: ev.snapshot?.cart.items.map((x) => [x.itemId, x.quantity]),
    options: ev.snapshot?.turns.at(-1)?.recommendations?.map((x) => x.id),
  }));
  const supported =
    !!first &&
    (e.asks_clarifying_question
      ? clarification
      : options.length > 0 || !!preview || semantic === "supported");
  const status = failure
    ? "error"
    : issues.size || semanticFailure
      ? "failed"
      : review ||
          !supported ||
          (semantic === "review" && !e.asks_clarifying_question) ||
          (needsPreview && !confirmationCorrect)
        ? "review"
        : "passed";
  const measured = usage.filter((u) => u.calls);
  const knownEstimatedUSD = measured.reduce(
    (n, u) => n + (u.estimatedUSD ?? 0),
    0,
  );
  const estimatedUSD =
    measured.every((u) => u.estimatedUSD !== undefined) &&
    !events.some((t) => t.error && !t.usage)
      ? knownEstimatedUSD
      : null;
  return {
    id: test.id,
    semantic,
    trace,
    status,
    elapsedMs,
    violationCategories: [...issues],
    clarificationCorrect,
    confirmationCorrect,
    hallucinatedEntities: invented.size,
    toolCalls: calls.length,
    toolCounts: Object.fromEntries(
      [...new Set(calls)].map((c) => [c, calls.filter((x) => x === c).length]),
    ),
    // Repeated discovery calls in one turn are candidates for review. Cart reads can be mandatory after writes.
    potentiallyUnnecessary: usage.reduce(
      (n, u) =>
        n +
        Math.max(
          0,
          u.tools.filter((t) => t === "search_restaurants").length - 1,
        ),
      0,
    ),
    models: [...new Set(measured.map((u) => u.model))],
    modelTurns: measured.length,
    modelAttempts: measured.reduce((n, u) => n + u.calls, 0),
    fallbackTurns: measured.filter((u) => u.route === "fallback").length,
    unknownRoutes: measured.filter((u) => !u.route).length,
    rejectionCodes: events.flatMap((t) => (t.rejection ? [t.rejection] : [])),
    knownEstimatedUSD,
    usage: measured.map((u) => ({
      calls: u.calls,
      route: u.route ?? null,
      input: u.inputTokens ?? null,
      output: u.outputTokens ?? null,
    })),
    estimatedUSD,
  };
}
// Each task is one denominator even with several model and commerce calls.
// Nearest rank for latency percentiles. Unknown costs are never imputed as zero.
export function summarize(results: ReturnType<typeof score>[]) {
  const n = results.length;
  const sum = (fn: (r: (typeof results)[number]) => number) =>
    results.reduce((a, r) => a + fn(r), 0);
  const count = (fn: (r: (typeof results)[number]) => boolean) =>
    results.filter(fn).length;
  const rate = (a: number, b = n) => (b ? a / b : null);
  const latency = results.map((r) => r.elapsedMs).sort((a, b) => a - b);
  const pct = (p: number) => latency[Math.ceil(n * p) - 1] ?? null;
  const assess = (name: "confirmationCorrect" | "clarificationCorrect") => {
    const assessed = count((r) => r[name] !== null);
    const correct = count((r) => r[name] === true);
    return {
      correct,
      assessed,
      unassessed: n - assessed,
      rate: rate(correct, assessed),
    };
  };
  const passes = count((r) => r.status === "passed");
  const knownEstimatedUSD = sum((r) => r.knownEstimatedUSD);
  const unknownCosts = count((r) => r.estimatedUSD === null);
  const modelTurns = sum((r) => r.modelTurns);
  const fallbackTurns = sum((r) => r.fallbackTurns);
  const categories = results.flatMap((r) => r.violationCategories);
  const violating = count((r) =>
    r.violationCategories.some((c) => c !== "clarification"),
  );
  return {
    attempted: n,
    automaticPasses: passes,
    taskSuccessRate: rate(passes),
    review: count((r) => r.status === "review"),
    errors: count((r) => r.status === "error"),
    failed: count((r) => r.status === "failed"),
    withModel: count((r) => r.modelAttempts > 0),
    modelAttempts: sum((r) => r.modelAttempts),
    modelTurns,
    fallbackTurns,
    fallbackFrequency: rate(fallbackTurns, modelTurns),
    recoveryFrequency: rate(
      sum(
        (r) =>
          r.trace.filter((t) => t.resolution === "automatic_fallback").length,
      ),
      modelTurns,
    ),
    automaticFallbacks: sum(
      (r) =>
        r.trace.filter((t) => t.resolution === "automatic_fallback").length,
    ),
    unchangedProposals: sum(
      (r) => r.trace.filter((t) => t.resolution === "unchanged").length,
    ),
    overrides: sum(
      (r) => r.trace.filter((t) => t.resolution === "overridden").length,
    ),
    legacyFallbacks: sum(
      (r) =>
        r.trace.filter((t) => !t.resolution && t.route === "fallback").length,
    ),
    externalInterventions: sum(
      (r) => r.trace.filter((t) => t.externalIntervention === true).length,
    ),
    unknownInterventionTurns: sum(
      (r) => r.trace.filter((t) => t.externalIntervention === null).length,
    ),
    providerFailures: sum(
      (r) => r.trace.filter((t) => t.providerFailure).length,
    ),
    inputTokens: sum((r) => r.usage.reduce((n, u) => n + (u.input ?? 0), 0)),
    outputTokens: sum((r) => r.usage.reduce((n, u) => n + (u.output ?? 0), 0)),
    unknownRoutes: sum((r) => r.unknownRoutes),
    tasksWithViolations: violating,
    constraintViolationRate: rate(violating),
    violations: Object.fromEntries(
      [...new Set(categories)].map((c) => [
        c,
        categories.filter((x) => x === c).length,
      ]),
    ),
    meanTools: rate(sum((r) => r.toolCalls)),
    meanMs: rate(sum((r) => r.elapsedMs)),
    p50Ms: pct(0.5),
    p95Ms: pct(0.95),
    knownEstimatedUSD,
    unknownCosts,
    estimatedUSD: unknownCosts ? null : knownEstimatedUSD,
    clarification: assess("clarificationCorrect"),
    confirmation: assess("confirmationCorrect"),
  };
}
