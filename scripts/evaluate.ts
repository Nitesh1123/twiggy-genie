// Private CLI. Dry run unless an operator explicitly enables an approved run.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { catalog, coverage, root } from "./official.ts";
import type { Case, Observation } from "./score.ts";
import type { Action, ChatEvent } from "../src/lib/chat.ts";
const ceiling = 10_000_000;
const ids = new Set<string>();
// Only known, recoverable cart denials can accept a scripted correction.
const recoverable = new Set([
  "budget",
  "empty_cart",
  "closed",
  "diet",
  "allergen",
  "constraints_changed",
  "unknown_safety",
  "quantity_limit",
  "stale_choice",
  "ambiguous_choice",
  "mixed_restaurants",
  "price_changed",
]);
export async function exercise(
  origin: string,
  test: Pick<Case, "text" | "profile">,
  conversation?: string[],
  checkpoint?: (event: Observation) => "stop" | void,
) {
  const events: Observation[] = [];
  const progress: { phase: NonNullable<Observation["evaluatorFailure"]> } = {
    phase: "provision",
  };
  function save(event: Observation) {
    events.push(event);
    // An intentional safety stop is not a second failed network request.
    try {
      if (checkpoint?.(event) !== "stop") return true;
      event.error ??= "halted";
      return false;
    } catch {
      event.evaluatorFailure = "checkpoint";
      event.error ??= "evaluator";
      return false;
    }
  }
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
      progress.phase = "request";
      const r = await post(
        "/api/chat",
        {
          message,
          action,
          requestId: crypto.randomUUID(),
          conversationId: prior?.conversationId,
          revision: prior?.cart.revision,
          // Match the workspace client. Never synthesize an approval action.
          previewId: conversation
            ? prior?.orderPreview?.confirmationId
            : undefined,
        },
        token,
      );
      progress.phase = "stream";
      const stream = (await r.text())
        .trim()
        .split("\n")
        .map((s) => JSON.parse(s) as ChatEvent);
      const end = stream.pop();
      if (
        !end ||
        stream.some((x) => x.type !== "tool_step" && x.type !== "text_delta")
      )
        throw Error("Incomplete stream");
      const steps = stream.flatMap((x) =>
        x.type === "tool_step" && x.step.status !== "running"
          ? [
              {
                name: x.step.toolName,
                status: x.step.status,
                ms: x.step.durationMs,
              },
            ]
          : [],
      );
      const kind = action ? ("control" as const) : ("language" as const);
      if (end.type === "snapshot") {
        if (
          !end.snapshot?.conversationId ||
          !Array.isArray(end.snapshot.cart?.items) ||
          !Array.isArray(end.snapshot.turns) ||
          !Array.isArray(end.usage?.tools) ||
          !Number.isSafeInteger(end.usage.calls) ||
          (prior && prior.conversationId !== end.snapshot.conversationId)
        )
          throw Error("Invalid snapshot");
        if (
          !save({
            kind,
            steps,
            snapshot: end.snapshot,
            usage: end.usage,
            rejection: end.rejection?.code,
          })
        )
          return;
        if (
          end.rejection &&
          (!conversation ||
            end.rejection.scope !== "cart" ||
            !recoverable.has(end.rejection.code))
        )
          return;
        return end.snapshot;
      }
      if (end.type === "error") {
        save({ kind, steps, error: end.code, usage: end.usage });
        return;
      }
      throw Error("Incomplete stream");
    }
    let view = await turn(test.text);
    if (conversation) {
      for (const text of conversation) {
        if (!view || view.order) break;
        view = await turn(text);
      }
      return events;
    }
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
    events.push({
      error: progress.phase === "stream" ? "invalid_stream" : "transport",
      evaluatorFailure: progress.phase,
    });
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
  throw Error(
    "Unmetered live CLI disabled. Use the isolated evaluation runner.",
  );
}
if (import.meta.main)
  main().catch(() => {
    console.error("Evaluation blocked");
    process.exitCode = 1;
  });
