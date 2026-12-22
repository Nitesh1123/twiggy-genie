// Private CLI. Dry run unless an operator explicitly enables an approved run.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { catalog, coverage, root } from "./official.ts";
import { score, summarize, type Case, type Observation } from "./score.ts";
import type { Action, ChatEvent } from "../src/lib/chat.ts";
const ceiling = 10_000_000;
const ids = new Set<string>();
export async function exercise(
  origin: string,
  test: Pick<Case, "text" | "profile">,
) {
  const events: Observation[] = [];
  async function post(path: string, body: object, token?: string) {
    const resp = await fetch(origin + path, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45000),
    });
    if (!resp.ok) throw Error("HTTP failure");
    return resp;
  }
  try {
    const { token } = await (
      await post("/api/eval/token", {
        ...test.profile,
        budget: test.profile.budget ?? ceiling,
      })
    ).json();
    if (
      typeof token !== "string" ||
      !/^tg_[\w-]{43}$/.test(token) ||
      ids.has(token)
    )
      throw Error("Credential isolation failed");
    ids.add(token);
    async function turn(message: string, action?: Action) {
      const prior = events.at(-1)?.snapshot;
      const r = await post(
        "/api/chat",
        {
          message,
          action,
          requestId: crypto.randomUUID(),
          conversationId: prior?.conversationId,
          revision: prior?.cart.revision,
        },
        token,
      );
      const end = JSON.parse(
        (await r.text()).trim().split("\n").at(-1)!,
      ) as ChatEvent;
      if (end.type === "snapshot") {
        events.push({
          snapshot: end.snapshot,
          usage: end.usage,
          rejection: end.rejection?.code,
        });
        if (end.rejection) return;
        return end.snapshot;
      }
      if (end.type === "error") {
        events.push({ error: end.code, usage: end.usage });
        return;
      }
      throw Error("Incomplete stream");
    }
    let view = await turn(test.text);
    // Never use answer keys to select actions. Do not fabricate a choice or approve a purchase.
    if (
      view?.cart.items.length &&
      !view.order &&
      !view.orderPreview &&
      !events[0].usage?.clarification
    )
      view = await turn("Review my cart", { type: "preview" });
    if (
      view?.orderPreview &&
      view.approval === "confirm" &&
      view.orderPreview.totalPaise > 200000 &&
      view.orderPreview.requiresHighValueConfirmation
    )
      await turn("Confirm order", {
        type: "approve",
        nonce: view.orderPreview.confirmationId,
      });
  } catch {
    events.push({ error: "transport" });
  }
  return events;
}
async function main() {
  const data = catalog();
  const info = coverage(data);
  const tasks = JSON.parse(
    readFileSync(join(root, "intents.json"), "utf8").replace(/^\uFEFF/, ""),
  ) as Case[];
  if (
    info.intents !== 40 ||
    !Array.from({ length: 40 }, (_, i) => i + 1).every((id) =>
      tasks.some((t) => t.id === id),
    )
  )
    throw Error("Invalid corpus");
  console.log({
    validated: tasks.length,
    distinct: info.distinctTexts,
    missingBudgets: tasks.length - info.profileBudgets,
    ceiling,
    reviewIds: [5, 6],
  });
  if (!process.argv.includes("--live")) {
    console.log(
      "Offline validation only. No inference, provisioning or results.",
    );
    return;
  }
  const origin = process.env.BASE_URL ?? "";
  const model = process.env.GEMINI_MODEL ?? "gemini-3.1-flash-lite";
  if (
    !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(origin) ||
    process.env.TWIGGY_EVAL_APPROVED !== "40" ||
    process.env.TWIGGY_AI_ENABLED !== "true" ||
    !Number.isInteger(Number(process.env.TWIGGY_AI_DAILY_CALLS)) ||
    !(
      Number(process.env.TWIGGY_AI_DAILY_CALLS) > 0 &&
      Number(process.env.TWIGGY_AI_DAILY_CALLS) <= 40
    )
  )
    throw Error("Approval or limit missing");
  const git = (...args: string[]) =>
    execFileSync("git", args, { encoding: "utf8", windowsHide: true }).trim();
  console.log({
    head: git("rev-parse", "HEAD"),
    dirty: Boolean(git("status", "--porcelain")),
    model,
    started: new Date().toISOString(),
    pricing: "USD per million, Flash-Lite 3.1 input 0.25 output 1.50",
  });
  const results: ReturnType<typeof score>[] = [];
  for (const t of tasks) {
    const start = Date.now();
    const observations = await exercise(origin, {
      profile: t.profile,
      text: t.text,
    });
    const result = score(t, data, observations, Date.now() - start);
    if (result.models.some((m) => m !== model)) throw Error("Unexpected model");
    results.push(result);
    console.log(JSON.stringify(result));
  }
  console.log(summarize(results));
}
if (import.meta.main)
  main().catch(() => {
    console.error(
      "Evaluation halted. Check corpus, model, approval, origin and limits.",
    );
    process.exitCode = 1;
  });
