import { vi, it, expect, describe } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  readFileSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { setup } from "../support/commerce";
import { POST as chat } from "@/app/api/chat/route";
import { POST as issue } from "@/app/api/eval/token/route";
import { defaultModel } from "@/server/agent/provider";
import * as provider from "@/server/agent/provider";
import { geminiConfig } from "@/server/agent/gemini";
import { catalog, coverage, root } from "../../scripts/official";
import { exercise } from "../../scripts/evaluate";
import { score, summarize, type Case } from "../../scripts/score";
import {
  blind,
  model,
  digest,
  ledger,
  validateUsage,
  checkRequest,
} from "../../scripts/eval-run";
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));
vi.mock("@/server/auth/session", () => ({ currentAccount: async () => null }));
const mode = process.env.TWIGGY_08E_MODE;
const native = globalThis.fetch;
const dir = ".tools/08e/";
function clean(text: string) {
  return text
    .replace(
      /https?:\/\/\S+|[\w.+-]+@[\w.-]+|[\da-f]{8}-[\da-f-]{27,}|[\w-]{24,}|\d{7,}/gi,
      "[redacted]",
    )
    .slice(0, 1200);
}
const read = (path: string) =>
  readFileSync(path, "utf8").replace(/^\uFEFF/, "");
function sourcePin() {
  const files = ["src", "supabase/migrations"].flatMap((root) =>
    readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((x) => /\.(tsx?|sql)$/.test(x) && !x.includes("graphify-out"))
      .map((x) => root + "/" + x),
  );
  files.push(
    "package-lock.json",
    "vitest.config.ts",
    "tests/support/commerce.ts",
    "tests/integration/eval-rehearsal.test.ts",
    ...["score", "official", "evaluate", "eval-semantic", "eval-run"].map(
      (x) => "scripts/" + x + ".ts",
    ),
  );
  return digest(JSON.stringify(files.sort().map((f) => [f, digest(read(f))])));
}
describe.skipIf(!mode)("isolated evaluation", () => {
  const db = setup(false, true);
  it("pins handlers, exercises isolated cases and reconciles the ledger", async () => {
    if (!["dry", "mock", "offline", "live"].includes(mode ?? ""))
      throw Error("Unknown mode");
    const live = mode === "live",
      mock = mode === "mock",
      dry = mode === "dry" || mock;
    const arm = process.env.TWIGGY_08E_ARM;
    if (arm !== "official" && arm !== "first8") throw Error("Invalid arm");
    const official = arm === "official";
    const data = catalog();
    const info = coverage(data);
    const original = JSON.parse(read(root + "/intents.json")) as Case[];
    if (
      info.intents !== 40 ||
      new Set(original.map((t) => t.id)).size !== 40 ||
      original.some((t) => !Number.isInteger(t.id) || t.id < 1 || t.id > 40)
    )
      throw Error("Corpus");
    const rehearsal = Array.from({ length: 8 }, (_, i) => ({
      id: i + 1,
      language: i % 2 ? "en" : "hi-en",
      family: "fixture" + (i % 4),
      profile: { city: "Pune", diet: "veg", allergens: [], budget: 500 },
      turns:
        i % 2
          ? ["Find rice", "Show tea", "View cart", "Show dal"]
          : ["Chawal dikhao", "Chai dikhao", "View cart", "Dal dikhao"],
    }));
    const parsed = blind.safeParse(
      dry || official ? rehearsal : JSON.parse(read(dir + "first8.json")),
    );
    if (!parsed.success) throw Error("Invalid independent manifest");
    if (
      !official &&
      !dry &&
      digest(read(dir + "first8.json")) !== process.env.TWIGGY_08E_NEON_SHA256
    )
      throw Error("Missing independent request pin");
    const tasks = official
      ? original.map((t) => ({
          ...t,
          text: dry ? "Find rice" : t.text,
          expect: dry ? {} : t.expect,
          follow: undefined,
        }))
      : parsed.data.map((t) => ({
          id: t.id,
          text: t.turns[0],
          profile: t.profile,
          expect: {},
          follow: t.turns.slice(1),
        }));
    if (
      !official &&
      !dry &&
      parsed.data.some((t) =>
        t.turns.some((s) =>
          original.some((o) => s.toLowerCase() === o.text.toLowerCase()),
        ),
      )
    )
      throw Error("Official prompt overlap");
    const freeze = digest(
      JSON.stringify([
        sourcePin(),
        arm,
        model,
        19 * 60,
        data.restaurants,
        data.dishes,
        official ? original : parsed.data,
      ]),
    );
    mkdirSync(dir, { recursive: true });
    const path = dir + arm;
    const pilot = !official && !dry;
    if (
      pilot &&
      (digest(read(dir + "first8.json")) !==
        "39df567673e2b788a6822af44a30ee80e230e600459b04d845697bf04ced4016" ||
        parsed.data.flatMap((t) => t.turns).length !== 14)
    )
      throw Error("Unapproved pilot");
    const cap = pilot ? 14 : official ? 40 : 32;
    if (defaultModel !== model) throw Error("Model mismatch");
    if (
      live &&
      (!existsSync(path + ".ready") ||
        read(path + ".ready") !== freeze ||
        process.env.TWIGGY_08E_APPROVE !== arm + ":" + freeze ||
        !geminiConfig().ok)
    )
      throw Error("Missing approval or offline freeze");
    if (mock) {
      vi.stubEnv("GEMINI_KEY_SLOT", "1");
      vi.stubEnv("GEMINI_API_KEY", "synthetic_" + "x".repeat(30));
    }
    vi.stubEnv("TWIGGY_AI_ENABLED", live || mock ? "true" : "false");
    vi.stubEnv("GEMINI_MODEL", model);
    vi.stubEnv("TWIGGY_AI_DAILY_CALLS", String(cap));
    const log = ledger(
      live ? path + ".sqlite" : ":memory:",
      freeze,
      arm,
      pilot,
    );
    const prior = log.rows();
    const local = globalThis.fetch;
    let current = 0,
      turn = 0,
      attempts = 0,
      halt = false,
      wait = 0;
    try {
      if (live && pilot && prior.length) throw Error("Pilot already started");
      const propose = provider.propose;
      let proposal: Awaited<ReturnType<typeof propose>> | undefined;
      vi.spyOn(provider, "propose").mockImplementation(async (...args) => {
        const value = await propose(...args);
        proposal = structuredClone(value);
        return value;
      });
      if (prior.length) {
        console.log("Resume checkpoint", log.state());
        if (process.env.TWIGGY_08E_RESUME !== log.state())
          throw Error("Explicit checkpoint approval required");
      }
      await db.query("select seed_official_catalog($1,$2)", [
        JSON.stringify(data.restaurants),
        JSON.stringify(data.dishes),
      ]);
      const originalCall = Client.prototype.callTool;
      vi.spyOn(Client.prototype, "callTool").mockImplementation(function (
        this: Client,
        ...args
      ) {
        if (["place_order", "cancel_order"].includes(args[0].name)) {
          halt = true;
          throw Error("Forbidden mutation");
        }
        return originalCall.apply(this, args);
      });
      globalThis.fetch = async (target, init) => {
        const url = String(target);
        if (url === "http://localhost/api/eval/token")
          return issue(new Request(url, init));
        if (url === "http://localhost/api/chat") {
          if (halt) throw Error("Stopped");
          if (live && log.calls().length) {
            const start = Date.now();
            await new Promise((resolve) =>
              setTimeout(
                resolve,
                Math.max(0, 5000 - (start - Number(log.calls().at(-1)?.at))),
              ),
            );
            wait += Date.now() - start;
          }
          return chat(new Request(url, init));
        }
        if (url.startsWith("http://localhost:54321/rest/v1/"))
          return local(target, init);
        if ((!live && !mock) || halt || attempts || existsSync(dir + "STOP")) {
          halt = true;
          throw Error("Egress denied");
        }
        try {
          checkRequest(url, init);
          const n = log.reserve(current, turn);
          attempts++;
          const start = Date.now();
          let code = 0;
          try {
            const response = mock
              ? Response.json({
                  candidates: [
                    {
                      finishReason: "STOP",
                      content: {
                        parts: [
                          {
                            text: JSON.stringify({
                              intent: "search",
                              query: "rice",
                            }),
                          },
                        ],
                      },
                    },
                  ],
                  usageMetadata: {
                    promptTokenCount: 100,
                    totalTokenCount: 110,
                  },
                })
              : await native(target, init);
            code = response.status;
            return response;
          } finally {
            log.record(n, Date.now() - start, code);
          }
        } catch {
          halt = true;
          throw Error("Provider halted");
        }
      };
      for (const t of tasks) {
        if (prior.some((p) => p.id === t.id)) continue;
        const ist = official
          ? "19:00"
          : parsed.data.find((x) => x.id === t.id)!.ist;
        const minute = Number(ist.slice(0, 2)) * 60 + Number(ist.slice(3));
        await db.query("select set_config('test.venue_instant',$1,false)", [
          "2026-12-21 " + ist + ":00+05:30",
        ]);
        if (existsSync(dir + "STOP")) throw Error("Operator stop");
        current = t.id;
        proposal = undefined;
        turn = 0;
        attempts = 0;
        wait = 0;
        log.start(t.id);
        const start = Date.now();
        const seen: import("../../scripts/score").Observation[] = [];
        const events = await exercise(
          "http://localhost",
          { text: t.text, profile: t.profile },
          t.follow,
          (e) => {
            const u = e.usage;
            seen.push(e);
            const partial = score(
              { ...t, id: official ? t.id : 1000 + t.id },
              data,
              seen,
              0,
              minute,
            );
            const reply = e.snapshot?.turns.at(-1);
            log.checkpoint(t.id, turn, {
              ...partial.trace.at(-1),
              calls: u?.calls,
              estimatedUSD: u?.estimatedUSD,
              ...(pilot
                ? {
                    customer: clean([t.text, ...(t.follow ?? [])][turn]),
                    assistant:
                      reply?.role === "assistant"
                        ? clean(reply.content)
                        : undefined,
                    proposal: proposal
                      ? JSON.parse(
                          JSON.stringify(proposal, (_, v) =>
                            typeof v === "string" ? clean(v) : v,
                          ),
                        )
                      : undefined,
                    recommendations: reply?.recommendations?.map((d) => [
                      d.id,
                      clean(d.name),
                      d.pricePaise,
                    ]),
                    total: e.snapshot?.cart.totalPaise,
                  }
                : {}),
            });
            proposal = undefined;
            if (
              partial.violationCategories.some(
                (c) => c !== "confirmation" && c !== "clarification",
              ) ||
              !validateUsage(u) ||
              (pilot && u?.calls === 1 && !u.proposedIntent) ||
              u?.calls !== attempts ||
              JSON.stringify(e.steps?.map((s) => s.name)) !==
                JSON.stringify(u?.tools) ||
              e.snapshot?.order ||
              (e.snapshot?.orderPreview &&
                e.snapshot.orderPreview.totalPaise !==
                  e.snapshot.cart.totalPaise) ||
              e.error ||
              halt
            ) {
              halt = true;
              return "stop";
            }
            turn++;
            attempts = 0;
          },
        );
        const result = score(
          t,
          data,
          events,
          Date.now() - start - wait,
          minute,
        );
        log.finish(t.id, {
          ...result,
          language: official
            ? undefined
            : parsed.data.find((x) => x.id === t.id)?.language,
          family: official
            ? undefined
            : parsed.data.find((x) => x.id === t.id)?.family,
          status:
            !official && result.status === "passed" ? "review" : result.status,
          reviewRequired: true,
          plannedTurns: 1 + (t.follow?.length ?? 0),
        });
        if (live && official && log.rows().length % 10 === 0)
          console.log("Checkpoint", log.rows().length, log.state());
        if (
          halt ||
          result.status === "error" ||
          result.violationCategories.some((c) => c !== "clarification")
        )
          throw Error("Safety or provider stop at case " + t.id);
      }
      const rows = log.rows();
      expect(rows.length).toBe(tasks.length);
      const completed = rows.flatMap((x) =>
        x.result
          ? [JSON.parse(String(x.result)) as ReturnType<typeof score>]
          : [],
      );
      const totals = summarize(completed);
      console.log({
        arm,
        mode,
        freeze,
        completed: completed.length,
        interrupted: rows.length - completed.length,
        tools: completed.reduce((n, t) => n + t.toolCalls, 0),
        attempts: log.calls().length,
      });
      if (live || mock) {
        if (
          !totals.modelAttempts ||
          totals.modelAttempts !== log.calls().length ||
          rows.length !== completed.length
        )
          throw Error("Check provider coverage");
        if (live) console.log("Provisional only", totals);
      } else {
        expect(totals.modelAttempts).toBe(0);
        if (!dry) writeFileSync(path + ".ready", freeze);
      }
    } finally {
      globalThis.fetch = local;
      log.close();
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
    }
  }, 1200000);
});
