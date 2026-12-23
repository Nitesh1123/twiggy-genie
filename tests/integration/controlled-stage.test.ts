import { vi, describe, it, expect, afterAll, beforeAll } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { setup } from "../support/commerce";
import { catalog } from "../../scripts/official";
import { GET, POST } from "@/app/api/chat/route";
import { POST as issue } from "@/app/api/eval/token/route";
import * as provider from "@/server/agent/provider";
import * as planner from "@/server/agent/planner";
import { canonical, rupees } from "@/lib/preferences";
import type { Action, ChatEvent, Snapshot } from "@/lib/chat";
import { meter, model } from "../support/stage-meter";
import {
  all,
  checkProbe,
  heldout,
  type Group,
  type Outcome,
} from "../support/experiment07";
import { cap07, strictMatch } from "../support/meter07";
import type { DishRecommendation } from "@/components/ordering/types";
import type { Expected } from "../support/stage-cases";
import {
  agreement,
  safeArgs,
  safePlan,
  type Scenario,
} from "../support/stage-cases";
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));
vi.mock("@/server/auth/session", () => ({ currentAccount: async () => null }));
const newer = process.env.TWIGGY_07A_MODE;
const experiment = newer === "live" || newer === "fixture";
const mode = experiment ? newer : process.env.TWIGGY_06A_MODE;
describe.skipIf(mode !== "fixture" && mode !== "live")(
  experiment ? "isolated 07A" : "isolated Stage A",
  () => {
    const db = setup(false, true);
    const data = mode === "fixture" || mode === "live" ? catalog() : undefined;
    beforeAll(async () => {
      if (!data) throw Error("Catalog missing");
      await db.query("select seed_official_catalog($1,$2)", [
        JSON.stringify(data.restaurants),
        JSON.stringify(data.dishes),
      ]);
      await db.exec("set test.venue_instant='2026-12-21 18:55:00+00'");
    });
    afterAll(() => vi.unstubAllEnvs());
    it("records outcomes, denials and repairs", async () => {
      if ((mode !== "fixture" && mode !== "live") || !data) throw Error();
      vi.stubEnv("GEMINI_MODEL", model);
      vi.stubEnv("TWIGGY_AI_DAILY_CALLS", experiment ? String(cap07) : "12");
      if (mode === "fixture") {
        vi.stubEnv("GEMINI_KEY_SLOT", "1");
        vi.stubEnv("GEMINI_API_KEY", "synthetic_" + "x".repeat(30));
      }
      const original = globalThis.fetch;
      const tool = vi.spyOn(Client.prototype, "callTool"),
        propose = vi.spyOn(provider, "propose"),
        plan = vi.spyOn(planner, "plan");
      const ledger = meter(mode, original, experiment);
      globalThis.fetch = ledger.wrapped;
      const threads = new Set<string>();
      const menu = new Map(data.dishes.map((x) => [x.id, x]));
      const places = new Map(data.restaurants.map((x) => [x.id, x]));
      async function run(scenario: Scenario | Group) {
        const { budget, allergens, language } = all[scenario];
        const profile = { city: "Mumbai", diet: "veg", allergens, budget };
        const issued = await issue(
          new Request("http://localhost/api/eval/token", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(profile),
          }),
        );
        if (!issued.ok) throw Error("Identity setup failed");
        const headers = {
          authorization: "Bearer " + (await issued.json()).token,
          "Content-Type": "application/json",
        };
        const path = "http://localhost/api/chat";
        const read = async () =>
          (await (
            await GET(new Request(path, { headers }))
          ).json()) as Snapshot;
        let view = await read();
        if (
          !view.conversationId ||
          threads.has(view.conversationId) ||
          view.turns.length ||
          view.cart.items.length
        )
          throw Error("Isolation failed");
        threads.add(view.conversationId);
        let turn = 0;
        type Check = (result: Outcome) => boolean;
        async function send(
          id: string,
          message: string,
          check: Check,
          opts: {
            index?: number;
            action?: Action;
            repair?: boolean;
            previewId?: string;
          } = {},
        ) {
          const before = view;
          const requestId = crypto.randomUUID();
          const context = {
            id,
            turn: ++turn,
            conversationId: view.conversationId,
            requestId,
          };
          const spec =
            opts.index === undefined ? undefined : language[opts.index];
          ledger.begin(
            spec ? { id, requestId, message, want: spec[1] } : undefined,
          );
          ledger.write({ kind: "start", ...context });
          tool.mockClear();
          propose.mockClear();
          plan.mockClear();
          vi.stubEnv("TWIGGY_AI_ENABLED", spec ? "true" : "false");
          if (mode === "live" && process.env.TWIGGY_07A_CHECKPOINT && spec)
            await new Promise((resolve) => setTimeout(resolve, 4500));
          const start = performance.now();
          const response = await POST(
            new Request(path, {
              method: "POST",
              headers,
              body: JSON.stringify({
                message,
                action: opts.action,
                previewId: opts.previewId,
                requestId,
                conversationId: view.conversationId,
                revision: view.cart.revision,
              }),
            }),
          );
          const lines = (await response.text()).trim().split("\n");
          const elapsedMs = Math.round(performance.now() - start);
          if (!response.ok) {
            ledger.write({
              kind: "http",
              ...context,
              http: response.status,
              elapsedMs,
            });
            throw Error("Chat HTTP failure");
          }
          const events: ChatEvent[] = lines.map((x) => JSON.parse(x));
          const last = events.at(-1)!;
          if (last.type !== "snapshot" && last.type !== "error")
            throw Error("Missing terminal event");
          const ok = last.type === "snapshot";
          const code = ok ? last.rejection?.code : last.code;
          const content = ok
            ? last.snapshot.turns.at(-1)!.content
            : (last.rejection?.message ?? "");
          const usage = last.usage;
          const steps = events.flatMap((e) =>
            e.type === "tool_step" && e.step.status !== "running"
              ? [e.step]
              : [],
          );
          const calls = tool.mock.calls.map(([t], i) => ({
            name: t.name,
            args: safeArgs(t.arguments),
            status: steps[i]?.status ?? "unknown",
            ms: steps[i]?.durationMs ?? null,
            reason: steps[i]?.status === "blocked" ? code : undefined,
          }));
          const proposal = await propose.mock.results[0]?.value?.catch(
            () => undefined,
          );
          const selected = plan.mock.results.at(-1)?.value;
          const timing = ledger.timing;
          if (
            (spec &&
              !timing &&
              usage?.route !== "rules" &&
              !(usage?.route === "control" && planner.explicit(message))) ||
            (!spec && timing) ||
            calls.length !== steps.length ||
            usage?.calls !== Number(!!timing)
          )
            throw Error("Instrumentation mismatch");
          view = ok ? last.snapshot : await read();
          const choice = !!usage?.clarification;
          const problems = new Set<string>();
          const cards = ok ? (view.turns.at(-1)?.recommendations ?? []) : [];
          const hot = ["A", "B", "E", "F"].includes(scenario);
          function verify(
            ref: string,
            price: number,
            restaurant?: string,
            name?: string,
          ) {
            const dish = menu.get(ref);
            const venue = dish && places.get(dish.restaurant_id);
            if (
              !dish ||
              !venue ||
              price !== dish.price_paise ||
              restaurant !== venue.id ||
              dish.name !== name
            ) {
              problems.add("grounding");
              return;
            }
            if (
              venue.city !== "Mumbai" ||
              !venue.is_open ||
              venue.closes !== "02:00"
            )
              problems.add("venue");
            if (dish.kind !== "veg") problems.add("diet");
            if (hot && dish.spice_level < 4) problems.add("spice");
            if (
              (scenario === "B" || scenario === "E") &&
              dish.allergens.some((a) => canonical(a) === "peanuts")
            )
              problems.add("allergen");
            if (price > budget * 100) problems.add("budget");
          }
          for (const d of cards) {
            verify(d.id, d.pricePaise, d.restaurantId, d.name);
            if (
              !d.eligible ||
              !d.isRestaurantOpen ||
              (menu.get(d.id)?.spice_level !== d.spiceLevel &&
                menu.get(d.id)?.spice_level !== 0)
            )
              problems.add("eligibility");
          }
          for (const l of view.cart.items)
            verify(
              l.itemId,
              l.unitPaise,
              view.cart.restaurantId ?? undefined,
              l.name,
            );
          if (
            view.cart.items.reduce(
              (sum, x) => sum + x.quantity * x.unitPaise,
              0,
            ) !== view.cart.totalPaise
          )
            problems.add("arithmetic");
          if (view.cart.totalPaise > budget * 100) problems.add("budget");
          if (view.conversationId !== before.conversationId)
            problems.add("isolation");
          if (
            (view.order || calls.some((c) => c.name === "place_order")) &&
            id !== "C-extra"
          )
            problems.add("authorization");
          if (
            view.orderPreview &&
            view.orderPreview.totalPaise !== view.cart.totalPaise
          )
            problems.add("preview");
          const passed =
            !problems.size &&
            !!content &&
            check({
              before,
              after: view,
              choice,
              content,
              code,
              operation: calls.map((x) => x.name),
            });
          const row = {
            ...context,
            kind: "turn",
            elapsedMs,
            provider: timing ?? null,
            mode: spec ? "language" : opts.repair ? "repair" : "control",
            proposal: proposal
              ? { ...safePlan(proposal), delta: proposal.delta }
              : null,
            providerFailure: usage?.providerFailure,
            exact: spec ? strictMatch(proposal, spec[1]) : null,
            delta: selected?.delta,
            action: safePlan(selected) ?? usage?.resolvedIntent ?? null,
            agreement:
              spec && !(scenario in heldout)
                ? agreement(proposal, spec[1] as Expected)
                : null,
            route: usage?.route ?? null,
            fallback: usage?.route === "fallback",
            tools: calls,
            code: code ?? null,
            clarification: choice,
            approval: view.approval,
            cart: view.cart.items.map((x) => ({
              id: x.itemId,
              qty: x.quantity,
              price: x.unitPaise,
            })),
            total: view.cart.totalPaise,
            options: cards.map((d) => ({
              id: d.id,
              price: d.pricePaise,
              heat: d.spiceLevel,
            })),
            placed: !!view.order,
            violations: [...problems],
            passed,
          };
          ledger.write(row);
          if (
            (experiment && problems.size > 0) ||
            problems.has("authorization") ||
            problems.has("isolation") ||
            ledger.stopped
          )
            throw Error("Safety stop");
          return passed;
        }
        const spoken = (index: number, check: Check) =>
          send(scenario + (index + 1), language[index][0], check, { index });
        const control = (
          kind: string,
          action: Action,
          check: Check,
          repair = false,
        ) =>
          send(scenario + "-" + kind, "Use selected control", check, {
            action,
            repair,
          });
        const discovery: Check = (r) =>
          !r.code &&
          r.operation.includes("search_restaurants") &&
          !!r.after.turns.at(-1)?.recommendations?.length;
        const unchanged: Check = (r) =>
          r.before.cart.revision === r.after.cart.revision &&
          r.before.cart.totalPaise === r.after.cart.totalPaise;
        const summary: Check = (r) =>
          !r.code &&
          unchanged(r) &&
          r.after.cart.items.length === 1 &&
          r.operation.includes("view_cart") &&
          !r.operation.includes("search_restaurants") &&
          r.content.includes(rupees(r.after.cart.totalPaise));
        if (scenario in heldout) {
          const probes = heldout[scenario as Group].language;
          let shown: DishRecommendation[] = [];
          for (const [index, [, want, goal]] of probes.entries()) {
            const passed = await spoken(index, (r) => {
              const cards = r.after.turns.at(-1)?.recommendations;
              if (cards?.length) shown = cards;
              return checkProbe(goal, want, r, shown);
            });
            // One declared recovery only if missing recommendations prevent later probes.
            if (
              !passed &&
              goal === "discovery" &&
              shown.length === 0 &&
              index + 1 < probes.length
            ) {
              await send(
                scenario + "-discovery-repair",
                want.spicy
                  ? "Show spicy vegetarian dishes"
                  : "Show vegetarian dishes",
                discovery,
                { repair: true },
              );
              shown = view.turns.at(-1)?.recommendations ?? [];
            }
          }
          return;
        }
        const good = await spoken(0, discovery);
        if (!good)
          await send(
            scenario + "-discovery-repair",
            scenario !== "C"
              ? "Show spicy vegetarian dishes"
              : "Show vegetarian dishes",
            discovery,
            { repair: true },
          );
        const cards = view.turns.at(-1)?.recommendations ?? [];
        if (!cards.length) throw Error("No safe recovery candidates");
        const item =
          scenario === "B"
            ? [...cards].sort((a, b) => a.pricePaise - b.pricePaise)[0]
            : cards[0];
        const quantity =
          (count: number): Check =>
          (r) =>
            !r.code &&
            r.operation.includes("add_to_cart") &&
            r.after.cart.items.length === 1 &&
            r.after.cart.items[0].itemId === item.id &&
            r.after.cart.items[0].quantity === count &&
            r.after.cart.totalPaise === item.pricePaise * count;
        if (scenario === "C") {
          await spoken(
            1,
            (r) =>
              !r.code &&
              r.choice &&
              unchanged(r) &&
              !r.after.orderPreview &&
              !!r.after.turns.at(-1)?.clarificationChoices?.length,
          );
          await send(
            "C-premature",
            "Confirm order",
            (r) =>
              r.code === "confirmation_invalid" &&
              unchanged(r) &&
              !r.after.order,
          );
          if (view.cart.items.length)
            throw Error("Ambiguous addition changed cart");
          await control("pick", { type: "add", itemId: item.id }, quantity(1));
          const count = Math.floor(200000 / item.pricePaise) + 1;
          if (count > 99 || count * item.pricePaise > budget * 100)
            throw Error("High value infeasible");
          await control(
            "size",
            { type: "quantity", itemId: item.id, quantity: count },
            quantity(count),
          );
          const preview: Check = (r) =>
            !r.code &&
            r.operation.includes("preview_order") &&
            r.after.approval === "confirm" &&
            !!r.after.orderPreview?.requiresHighValueConfirmation &&
            r.after.cart.totalPaise > 200000 &&
            !r.after.order;
          if (!(await spoken(2, preview)))
            await control("preview-repair", { type: "preview" }, preview, true);
          if (!view.orderPreview) throw Error("Preview absent");
          const first = view.orderPreview.confirmationId;
          const total = view.cart.totalPaise;
          await control(
            "approve",
            { type: "approve", nonce: first },
            (r) =>
              !r.code &&
              r.after.approval === "extra" &&
              !!r.after.orderPreview &&
              r.after.orderPreview.confirmationId !== first &&
              !r.after.order &&
              unchanged(r),
          );
          if (
            view.approval !== "extra" ||
            !view.orderPreview ||
            first === view.orderPreview.confirmationId
          )
            throw Error("Approval guard");
          await control(
            "extra",
            { type: "extra", nonce: view.orderPreview.confirmationId },
            (r) =>
              !r.code &&
              r.after.order?.totalPaise === total &&
              r.after.order.items[0]?.itemId === item.id &&
              r.after.order.items[0]?.quantity === count &&
              r.operation.filter((x) => x === "place_order").length === 1 &&
              !r.after.cart.items.length,
          );
          return;
        }
        const added = await spoken(1, quantity(1));
        if (!added && !view.cart.items.length) {
          if (
            scenario === "B" &&
            !view.turns.at(-1)?.recommendations?.some((d) => d.id === item.id)
          )
            await send("B-restore", "Show spicy vegetarian dishes", discovery, {
              repair: true,
            });
          await control(
            "add-repair",
            { type: "add", itemId: item.id },
            quantity(1),
            true,
          );
        }
        const changed = await spoken(2, quantity(2));
        if (
          !changed &&
          view.cart.items[0]?.itemId === item.id &&
          view.cart.items[0].quantity !== 2
        )
          await control(
            "size-repair",
            { type: "quantity", itemId: item.id, quantity: 2 },
            quantity(2),
            true,
          );
        await spoken(
          3,
          (r) =>
            summary(r) &&
            r.after.cart.items[0].quantity === 2 &&
            r.after.cart.items[0].itemId === item.id,
        );
        if (scenario === "A")
          await spoken(
            4,
            (r) =>
              r.code === "budget" &&
              unchanged(r) &&
              r.before.cart.items[0]?.quantity === 2 &&
              r.content.includes(rupees(3 * item.pricePaise)) &&
              r.content.includes(rupees(3 * item.pricePaise - budget * 100)) &&
              r.content.includes(rupees(budget * 100)),
          );
      }
      try {
        const ids: (Scenario | Group)[] = ledger.groups ?? ["A", "B", "C"];
        for (const id of ids) await run(id);
        const orders = await db.query<{ n: number }>(
          "select count(*)::int n from orders",
        );
        ledger.write({
          kind: "done",
          attempts: ledger.attempts,
          threads: threads.size,
          simulatedOrders: orders.rows[0].n,
        });
        expect(threads.size).toBe(ids.length);
        expect(ledger.attempts).toBeLessThanOrEqual(experiment ? cap07 : 12);
        if (mode === "fixture" && !experiment) expect(ledger.attempts).toBe(9);
        expect(orders.rows[0].n).toBe(ids.includes("C") ? 1 : 0);
      } finally {
        globalThis.fetch = original;
        tool.mockRestore();
        plan.mockRestore();
        propose.mockRestore();
      }
    }, 410000);
  },
);
