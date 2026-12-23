// One-shot evaluation process only. Never print headers, prompts or response bodies.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { defaultModel } from "@/server/agent/provider";
import { geminiConfig } from "@/server/agent/gemini";
import { scenarios, type Expected } from "./stage-cases";
import type { Plan } from "@/server/agent/planner";
import {
  cap07,
  limit07,
  experimentDir,
  frozenExperiment,
  allowedRequest,
} from "./meter07";
export const previousHints = z.strictObject({
  minutes: z.int().positive().max(600).optional(),
  spicy: z.boolean().optional(),
  sort: z.enum(["cheap", "fast"]).optional(),
  options: z.int().min(0).max(99),
  focus: z.boolean(),
  cart: z.boolean(),
  clarifying: z.boolean(),
  pending: z.enum(["confirm", "extra", "none"]),
  order: z.boolean(),
});

export const model = "gemini-3.1-flash-lite";
const charge = (input: number, output: number) => input * 250 + output * 1500; // USD nanodollars
const maxInput = 6000,
  maxOutput = 384,
  perAttempt = charge(maxInput, maxOutput);
export type Timing = {
  attempt: number;
  bytes: number;
  model: string;
  providerMs?: number;
  headersMs?: number;
  responseModel?: string;
  http?: number;
  finish?: string;
  input?: number;
  output?: number;
  total?: number;
  thoughts?: number;
  candidates?: number;
  cached?: number;
  toolUse?: number;
  costUSD?: number;
  error?: string;
};
export function meter(
  mode: "fixture" | "live",
  native: typeof fetch,
  experiment = false,
) {
  const live = mode === "live";
  const dir = experiment ? experimentDir : ".tools/stage-06a";
  const limit = experiment ? limit07 : 30_000_000,
    cap = experiment ? cap07 : 12;
  const freeze = experiment ? frozenExperiment(live) : undefined;
  const seen = new Set<string>(freeze?.prior);
  mkdirSync(dir, { recursive: true });
  const file = dir + "/" + mode + (freeze?.suffix ?? "") + ".jsonl";
  if (defaultModel !== model || (live && !geminiConfig().ok))
    throw Error("Model unavailable");
  const write = (entry: object) =>
    appendFileSync(file, JSON.stringify(entry) + "\n");
  writeFileSync(
    file,
    JSON.stringify({
      mode,
      model,
      started: new Date().toISOString(),
      maxInput,
      maxOutput,
      limitUSD: limit / 1e9,
      cap,
      freeze: freeze?.digest,
      checkpoint: freeze?.checkpoint,
      previousAttempts: freeze?.prior.length,
    }) + "\n",
    { flag: live ? "wx" : "w" },
  );
  let attempts = freeze?.prior.length ?? 0,
    reserved = attempts * perAttempt,
    halt = false;
  let row:
    | {
        id: string;
        requestId: string;
        message: string;
        want: Plan | Expected;
        timing?: Timing;
      }
    | undefined;
  const invalid = (): never => {
    halt = true;
    throw Error("Experiment guard stopped");
  };
  const wrapped: typeof fetch = async (target, init) => {
    const url = String(target);
    if (url.startsWith("http://localhost:54321/")) return native(target, init);
    if (
      !row ||
      halt ||
      row.timing ||
      url !==
        "https://generativelanguage.googleapis.com/v1beta/models/" +
          model +
          ":generateContent" ||
      init?.method !== "POST" ||
      init.redirect !== "error" ||
      typeof init.body !== "string"
    )
      return invalid();
    const size = Buffer.byteLength(init.body);
    const body = JSON.parse(init.body);
    const payload = JSON.parse(body.contents[0].parts[0].text);
    const prev = payload.previous;
    if (
      seen.has(row.id) ||
      (freeze && !freeze.groups.some((g) => row?.id.startsWith(g))) ||
      !(experiment
        ? allowedRequest(row.id, row.message, body)
        : Object.values(scenarios).some((x) =>
            x.language.some(([message]) => message === row?.message),
          )) ||
      payload.message !== row.message ||
      body.contents.length !== 1 ||
      body.contents[0].parts.length !== 1 ||
      Object.keys(payload).some((k) => !["message", "previous"].includes(k)) ||
      !previousHints.safeParse(prev).success ||
      Object.keys(body).some(
        (k) =>
          !["systemInstruction", "contents", "generationConfig"].includes(k),
      ) ||
      body.generationConfig.maxOutputTokens !== maxOutput ||
      size + 1024 > maxInput ||
      attempts >= cap ||
      reserved + perAttempt > limit
    )
      return invalid();
    const timing: Timing = { attempt: ++attempts, bytes: size, model };
    seen.add(row.id);
    row.timing = timing;
    reserved += perAttempt;
    // Synchronously record the full reservation before this single non-retrying fetch.
    write({
      kind: "reserve",
      id: row.id,
      requestId: row.requestId,
      ...timing,
      reservedUSD: reserved / 1e9,
    });
    const start = performance.now();
    try {
      const response = live
        ? await native(target, init)
        : Response.json({
            candidates: [
              {
                finishReason: "STOP",
                content: { parts: [{ text: JSON.stringify(row.want) }] },
              },
            ],
            usageMetadata: {
              promptTokenCount: 500,
              candidatesTokenCount: 40,
              totalTokenCount: 540,
            },
          });
      timing.headersMs = Math.round(performance.now() - start);
      timing.http = response.status;
      if (!response.ok) {
        timing.error = "HTTP_" + response.status;
        if ([400, 401, 403, 404, 429].includes(response.status)) halt = true;
        return response;
      }
      const raw = await response.clone().json();
      const m = raw.usageMetadata;
      const reason = raw.candidates?.[0]?.finishReason;
      if (typeof reason === "string" && /^[A-Z_]{1,45}$/.test(reason))
        timing.finish = reason;
      if (
        typeof raw.modelVersion === "string" &&
        /^gemini-[a-z0-9.-]{1,60}$/.test(raw.modelVersion)
      )
        timing.responseModel = raw.modelVersion;
      const count = (n: unknown) =>
        typeof n === "number" && Number.isSafeInteger(n) && n >= 0
          ? n
          : undefined;
      timing.input = count(m?.promptTokenCount);
      timing.total = count(m?.totalTokenCount);
      timing.thoughts = count(m?.thoughtsTokenCount);
      timing.candidates = count(m?.candidatesTokenCount);
      timing.cached = count(m?.cachedContentTokenCount);
      timing.toolUse = count(m?.toolUsePromptTokenCount);
      if (
        timing.total !== undefined &&
        timing.input !== undefined &&
        timing.total >= timing.input
      ) {
        timing.output = timing.total - timing.input;
        timing.costUSD = charge(timing.input, timing.output) / 1e9;
        if (timing.input > maxInput || timing.output > maxOutput) halt = true;
      }
      return response;
    } catch (e) {
      timing.error =
        e instanceof Error && e.name === "TimeoutError"
          ? "timeout"
          : e instanceof SyntaxError
            ? "invalid_json"
            : "network";
      throw e;
    } finally {
      timing.providerMs = Math.round(performance.now() - start);
      write({
        kind: "provider",
        id: row.id,
        requestId: row.requestId,
        ...timing,
      });
    }
  };
  return {
    groups: freeze?.groups,
    write,
    wrapped,
    begin: (next: typeof row) => {
      if (halt) invalid();
      row = next;
    },
    get timing() {
      return row?.timing;
    },
    get attempts() {
      return attempts;
    },
    get stopped() {
      return halt;
    },
  };
}
