import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { all } from "./experiment07";
import type { Plan } from "@/server/agent/planner";
import type { Expected } from "./stage-cases";

export const experimentDir = ".tools/experiment-07a";
export const cap07 = 30;
export const limit07 = 100_000_000; // nanodollars
const sha = (value: Buffer | string) =>
  createHash("sha256").update(value).digest("hex");

// Freeze exact application, runner and scoring sources before the first request.
// A live run also requires the completed offline run of that same manifest.
export function frozenExperiment(live: boolean) {
  const checkpoint = process.env.TWIGGY_07A_CHECKPOINT;
  const suffix = checkpoint ? "-tail" : "";
  const expected = process.env.TWIGGY_07A_FREEZE;
  if (!expected || !/^[a-f0-9]{64}$/.test(expected))
    throw Error("Missing experiment digest");
  const manifest = JSON.parse(
    readFileSync(experimentDir + "/frozen" + suffix + ".json", "utf8"),
  );
  if (
    manifest.digest !== expected ||
    sha(JSON.stringify(manifest.files)) !== expected
  )
    throw Error("Manifest changed");
  for (const [p, digest] of Object.entries(manifest.files)) {
    if (sha(readFileSync(p)) !== digest)
      throw Error("Source changed since freeze");
  }
  // At most one manually requested continuation after quota backoff. Carry
  // every old reservation, including any failure. Never replay a partial thread.
  let groups = Object.keys(all) as (keyof typeof all)[];
  const prior: string[] = [];
  if (checkpoint) {
    const original = JSON.parse(
      readFileSync(experimentDir + "/frozen.json", "utf8"),
    );
    const source = readFileSync(experimentDir + "/live.jsonl", "utf8");
    if (sha(source) !== checkpoint) throw Error("Unexpected previous ledger");
    const prev = source
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    if (
      prev[0].freeze !== sha(JSON.stringify(original.files)) ||
      prev.at(-1).kind !== "turn" ||
      prev.at(-1).provider?.http !== 429 ||
      prev.some((r) => r.violations?.length)
    )
      throw Error("No quota checkpoint");
    const runner = [
      "tests/support/meter07.ts",
      "tests/support/stage-meter.ts",
      "tests/integration/controlled-stage.test.ts",
    ];
    for (const [file, digest] of Object.entries(original.files)) {
      if (!runner.includes(file) && manifest.files[file] !== digest)
        throw Error("Changed application or case");
    }
    for (const r of prev) {
      if (r.kind === "reserve") prior.push(r.id);
      if (r.kind === "start") groups = groups.filter((g) => g !== r.id[0]);
    }
    if (!prior.length || prior.length >= cap07 || !groups.length)
      throw Error("Nothing left");
  }
  if (live) {
    const rows = readFileSync(
      experimentDir + "/fixture" + suffix + ".jsonl",
      "utf8",
    )
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    if (
      rows[0].freeze !== expected ||
      rows.at(-1).kind !== "done" ||
      rows[0].checkpoint !== checkpoint ||
      rows.at(-1).threads !== groups.length ||
      rows.some((r) => r.violations?.length)
    )
      throw Error("Missing verified rehearsal");
  }
  return { digest: expected, groups, prior, checkpoint, suffix };
}
const parts = z.strictObject({
  parts: z.tuple([z.strictObject({ text: z.string().min(1) })]),
});
export function allowedRequest(id: string, message: string, body: unknown) {
  const entry = Object.entries(all).find(([group]) =>
    id.startsWith(group),
  )?.[1];
  if (!entry || entry.language[Number(id.slice(1)) - 1]?.[0] !== message)
    return false;
  return z
    .strictObject({
      systemInstruction: parts,
      contents: z.tuple([parts.extend({ role: z.literal("user") })]),
      generationConfig: z.strictObject({
        responseMimeType: z.literal("application/json"),
        responseJsonSchema: z.record(z.string(), z.unknown()),
        maxOutputTokens: z.literal(384),
        thinkingConfig: z.strictObject({ thinkingLevel: z.literal("minimal") }),
      }),
    })
    .safeParse(body).success;
}
// Raw exact extraction independent of any local parsing or commerce outcome.
// Ignore an empty exclusion list, but count any invented field, including a target.
export function strictMatch(actual: Plan | undefined, want: Plan | Expected) {
  if (!actual) return null;
  const normalized = (p: Plan | Expected) =>
    JSON.stringify(
      Object.entries(p)
        .filter(
          ([k, v]) =>
            v !== undefined &&
            !(k === "avoid" && Array.isArray(v) && !v.length),
        )
        .sort(([a], [b]) => a.localeCompare(b)),
    );
  return normalized(actual) === normalized(want);
}
