import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { z } from "zod";
import { evalSchema } from "../src/lib/preferences.ts";
import type { Observation } from "./score.ts";
export const model = "gemini-3.1-flash-lite";
export const reservation = 2076000; // nanodollars
export const digest = (s: string) =>
  createHash("sha256").update(s).digest("hex");
export const blind = z
  .array(
    z.strictObject({
      id: z.int().positive(),
      language: z.enum(["en", "hi-en"]),
      family: z.string().min(1).max(50),
      profile: evalSchema,
      ist: z
        .string()
        .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
        .default("19:00"),
      turns: z.array(z.string().min(1).max(600)).min(1).max(4),
    }),
  )
  .length(8)
  .refine(
    (a) =>
      new Set(a.map((x) => x.id)).size === 8 &&
      a.filter((x) => x.language === "en").length === 4 &&
      a.filter((x) => x.turns.length >= 2).length >= 4 &&
      new Set(a.map((x) => x.family)).size >= 4,
  );
export function validateUsage(u: Observation["usage"]) {
  if (
    !u ||
    u.providerFailure ||
    !Number.isSafeInteger(u.calls) ||
    u.calls < 0 ||
    u.calls > 1
  )
    return false;
  if (!u.calls) return u.route === "rules" || u.route === "control";
  const { inputTokens: i = NaN, outputTokens: o = NaN } = u;
  return (
    u.model === model &&
    ["assisted", "fallback"].includes(u.route ?? "") &&
    Number.isSafeInteger(i) &&
    i > 0 &&
    i <= 6000 &&
    Number.isSafeInteger(o) &&
    o > 0 &&
    o <= 384 &&
    u.estimatedUSD === (i * 0.25 + o * 1.5) / 1e6
  );
}
export function checkRequest(url: string, init?: RequestInit) {
  if (
    url !==
      "https://generativelanguage.googleapis.com/v1beta/models/" +
        model +
        ":generateContent" ||
    init?.method !== "POST" ||
    init.redirect !== "error" ||
    typeof init.body !== "string" ||
    Buffer.byteLength(init.body) + 1024 > 6000
  )
    throw Error("Unapproved request");
  const body = JSON.parse(init.body);
  if (
    body.generationConfig?.maxOutputTokens !== 384 ||
    body.tools ||
    body.cachedContent ||
    body.generationConfig.candidateCount !== undefined
  )
    throw Error("Invalid limits");
}
export function ledger(
  path: string,
  freeze: string,
  arm: "official" | "first8",
  pilot = false,
) {
  if (pilot && (arm !== "first8" || 14 * reservation > 30_000_000))
    throw Error("Pilot budget");
  const db = new DatabaseSync(path);
  db.exec("PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE; COMMIT");
  const cap = pilot ? 14 : arm === "official" ? 40 : 32;
  db.exec(
    "PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS run(id INTEGER PRIMARY KEY,pin TEXT); CREATE TABLE IF NOT EXISTS cases(id INTEGER PRIMARY KEY,result TEXT); CREATE TABLE IF NOT EXISTS calls(n INTEGER PRIMARY KEY,id INTEGER,turn INTEGER,at INTEGER,ms INTEGER,code INTEGER,UNIQUE(id,turn))",
  );
  const pin = digest(JSON.stringify([freeze, arm, cap, reservation, model]));
  db.prepare("INSERT OR IGNORE INTO run VALUES(1,?)").run(pin);
  if (db.prepare("SELECT pin FROM run").get()?.pin !== pin) {
    db.close();
    throw Error("Freeze mismatch");
  }
  function rows() {
    return db.prepare("SELECT * FROM cases ORDER BY rowid").all();
  }
  function calls() {
    return db.prepare("SELECT * FROM calls ORDER BY n").all();
  }
  db.exec(
    "CREATE TABLE IF NOT EXISTS turns(id INTEGER,turn INTEGER,trace TEXT,PRIMARY KEY(id,turn))",
  );
  function state() {
    return digest(
      JSON.stringify([
        pin,
        rows(),
        calls(),
        db.prepare("SELECT * FROM turns ORDER BY id,turn").all(),
      ]),
    );
  }
  return {
    rows,
    calls,
    state,
    checkpoint(id: number, turn: number, trace: unknown) {
      db.prepare("INSERT INTO turns VALUES(?,?,?)").run(
        id,
        turn,
        JSON.stringify(trace),
      );
    },
    close: () => db.close(),
    start(id: number) {
      if (
        !Number.isSafeInteger(id) ||
        id < 1 ||
        (db.prepare("SELECT count(*) n FROM cases").get()?.n as number) >=
          (arm === "official" ? 40 : 8)
      )
        throw Error("Case cap");
      db.prepare("INSERT INTO cases(id) VALUES(?)").run(id);
    },
    reserve(id: number, turn: number) {
      if (
        !Number.isInteger(turn) ||
        turn < 0 ||
        turn >= (arm === "official" ? 1 : 4)
      )
        throw Error("Turn cap");
      const r = db
        .prepare(
          "INSERT INTO calls(id,turn,at) SELECT ?,?,? WHERE (SELECT COUNT(*) FROM calls) < ? AND EXISTS(SELECT 1 FROM cases WHERE id=? AND result IS NULL)",
        )
        .run(id, turn, Date.now(), cap, id);
      if (!r.changes) throw Error("Budget exhausted");
      return Number(r.lastInsertRowid);
    },
    record(n: number, ms: number, code: number) {
      if (
        !db
          .prepare("UPDATE calls SET ms=?,code=? WHERE n=? AND code IS NULL")
          .run(ms, code, n).changes
      )
        throw Error("Missing attempt");
    },
    finish(id: number, result: unknown) {
      if (
        !db
          .prepare("UPDATE cases SET result=? WHERE id=? AND result IS NULL")
          .run(JSON.stringify(result), id).changes
      )
        throw Error("Duplicate result");
    },
  };
}
