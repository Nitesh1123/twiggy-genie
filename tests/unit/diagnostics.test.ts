import { it, expect, vi, afterEach } from "vitest";
import { propose } from "@/server/agent/provider";
import { proposal } from "@/server/agent/planner";
import type { Usage, OutputDiagnostic } from "@/lib/chat";
import { exercise } from "../../scripts/evaluate";
import { score } from "../../scripts/score";
import { validateUsage } from "../../scripts/eval-run";
vi.mock("server-only", () => ({}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
const marker = "private-contact@example.invalid";
const key = "synthetic-key-" + "z".repeat(32);
const usageMetadata = { promptTokenCount: 120, totalTokenCount: 144 };
function envelope(parts: unknown, finishReason = "STOP") {
  return Response.json({
    usageMetadata,
    candidates: [{ finishReason, content: { parts } }],
  });
}
const candidate = (x: unknown) => envelope([{ text: JSON.stringify(x) }]);
function invoke(response: Response) {
  vi.stubEnv("GEMINI_KEY_SLOT", "1");
  vi.stubEnv("GEMINI_API_KEY", key);
  vi.stubEnv("GEMINI_MODEL", "gemini-3.1-flash-lite");
  const net = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", net);
  const usage: Usage = {
    calls: 0,
    model: "rules",
    tools: [],
    latencyMs: 0,
    clarification: false,
  };
  return {
    net,
    usage,
    promise: propose("Find soup", {}, new AbortController().signal, usage),
  };
}
const failures: [string, () => Response, OutputDiagnostic][] = [
  ["blank HTTP body", () => new Response("  "), { stage: "empty_response" }],
  [
    "invalid envelope JSON",
    () => new Response(marker),
    { stage: "envelope_json" },
  ],
  [
    "no candidates",
    () => Response.json({ usageMetadata, candidates: [] }),
    { stage: "missing_candidate" },
  ],
  [
    "missing finish",
    () => Response.json({ candidates: [{}] }),
    { stage: "finish", finish: "MISSING" },
  ],
  [
    "truncated even with valid JSON",
    () => envelope([{ text: '{"intent":"search"}' }], "MAX_TOKENS"),
    { stage: "truncated", finish: "MAX_TOKENS" },
  ],
  [
    "blocked",
    () => envelope([], "SAFETY"),
    { stage: "finish", finish: "SAFETY" },
  ],
  [
    "untrusted finish string",
    () => envelope([], marker),
    { stage: "finish", finish: "UNKNOWN" },
  ],
  [
    "thought only",
    () => envelope([{ text: marker, thought: true }]),
    { stage: "empty_content", finish: "STOP" },
  ],
  [
    "malformed part",
    () => envelope([{ text: { marker } }]),
    { stage: "invalid_parts", finish: "STOP" },
  ],
  [
    "invalid candidate JSON",
    () => envelope([{ text: marker }]),
    { stage: "candidate_json", finish: "STOP" },
  ],
  [
    "invalid field",
    () => candidate({ intent: "search", avoid: [marker, 4] }),
    {
      stage: "schema",
      finish: "STOP",
      issues: [{ path: "avoid[1]", code: "invalid_type" }],
    },
  ],
  [
    "extra key",
    () => candidate({ intent: "search", [marker]: key }),
    {
      stage: "schema",
      finish: "STOP",
      issues: [{ path: "$", code: "unrecognized_keys" }],
    },
  ],
  [
    "invalid action",
    () => candidate({ intent: "approve" }),
    {
      stage: "schema",
      finish: "STOP",
      issues: [{ path: "intent", code: "invalid_value" }],
    },
  ],
  [
    "overlong",
    () => candidate({ intent: "search", query: "a".repeat(71) }),
    {
      stage: "schema",
      finish: "STOP",
      issues: [{ path: "query", code: "too_big" }],
    },
  ],
  [
    "zero budget",
    () => candidate({ intent: "search", budgetINR: 0 }),
    {
      stage: "schema",
      finish: "STOP",
      issues: [{ path: "budgetINR", code: "too_small" }],
    },
  ],
  [
    "conflicting quantities",
    () => candidate({ intent: "update", quantity: 3, delta: 1 }),
    { stage: "semantic", finish: "STOP", rule: "delta_with_quantity" },
  ],
  [
    "zero change",
    () => candidate({ intent: "update", delta: 0 }),
    { stage: "semantic", finish: "STOP", rule: "zero_delta" },
  ],
  [
    "delta for insertion",
    () => candidate({ intent: "add", delta: -1 }),
    { stage: "semantic", finish: "STOP", rule: "delta_without_update" },
  ],
  [
    "unreadable response",
    () => {
      const r = new Response();
      vi.spyOn(r, "text").mockRejectedValue(Error(marker));
      return r;
    },
    { stage: "processing" },
  ],
];
it.each(failures)(
  "rejects %s without leaking content or retrying",
  async (_, reply, diagnostic) => {
    const { promise, net, usage } = invoke(reply());
    await expect(promise).rejects.toThrow(/^ai_unavailable$/);
    expect(net).toHaveBeenCalledTimes(1);
    expect(usage.providerFailure).toBe("invalid_output");
    expect(usage.outputDiagnostic).toEqual(diagnostic);
    expect(validateUsage(usage)).toBe(false);
    expect(JSON.stringify(usage)).not.toContain(marker);
    expect(JSON.stringify(usage)).not.toContain(key);
  },
);
it("caps diagnostic size for repeated invalid entries", async () => {
  const { promise, usage } = invoke(
    candidate({ intent: "search", avoid: Array(12).fill(null) }),
  );
  await expect(promise).rejects.toThrow();
  expect(usage.outputDiagnostic?.issues).toHaveLength(8);
});
it("sends strict schema and validates a fragmented valid proposal without thoughts", async () => {
  const { promise, net, usage } = invoke(
    envelope([
      { text: marker, thought: true },
      { text: '{"intent":"update",' },
      { text: '"delta":-1}' },
    ]),
  );
  await expect(promise).resolves.toEqual({ intent: "update", delta: -1 });
  expect(usage.outputDiagnostic).toBeUndefined();
  expect(usage.providerFailure).toBeUndefined();
  const schema = JSON.parse(net.mock.calls[0][1].body).generationConfig
    .responseJsonSchema;
  expect(schema.additionalProperties).toBe(false);
  expect(schema.required).toEqual(["intent"]);
  expect(Object.keys(schema.properties)).toEqual(Object.keys(proposal.shape));
  expect(schema.properties.query.maxLength).toBe(70);
  expect(schema.properties.avoid).toMatchObject({
    maxItems: 12,
    items: { minLength: 1, maxLength: 40 },
  });
  expect(schema.properties.budgetINR.exclusiveMinimum).toBe(0);
  expect(schema.properties.delta).toMatchObject({
    type: "integer",
    minimum: -99,
    maximum: 99,
  });
});
const test = {
  id: 80,
  profile: { city: "Pune", diet: "veg" as const, allergens: [] },
  text: "Show soup",
  expect: {},
};
function handler(usage: Usage) {
  const token =
    "tg_" + crypto.randomUUID().replaceAll("-", "") + "a".repeat(11);
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ token }))
      .mockResolvedValueOnce(
        Response.json({ type: "error", code: "ai_unavailable", usage }),
      ),
  );
}
it("keeps one billed provider error on a deliberate checkpoint stop", async () => {
  const { promise, usage } = invoke(
    candidate({ intent: "search", minutes: -1 }),
  );
  await expect(promise).rejects.toThrow();
  usage.route = "provider_error";
  handler(usage);
  const events = await exercise(
    "http://localhost",
    test,
    ["Next"],
    () => "stop",
  );
  expect(events).toHaveLength(1);
  const result = score(test, { restaurants: [], dishes: [] }, events, 1);
  expect(result.status).toBe("error");
  expect(result.trace[0]).toMatchObject({
    failure: "invalid_output",
    outputDiagnostic: {
      stage: "schema",
      issues: [{ path: "minutes", code: "too_small" }],
    },
  });
  expect(result.trace[0].evaluatorFailure).toBeUndefined();
  expect(result.modelAttempts).toBe(1);
  expect(result.estimatedUSD).toBe((120 * 0.25 + 24 * 1.5) / 1e6);
});
it("distinguishes checkpoint errors without hiding the original application failure", async () => {
  handler({
    calls: 0,
    tools: [],
    model: "rules",
    latencyMs: 1,
    clarification: false,
    applicationFailure: "commerce",
  });
  const events = await exercise("http://localhost", test, [], () => {
    throw Error(marker);
  });
  const result = score(test, { restaurants: [], dishes: [] }, events, 1);
  expect(result.trace).toHaveLength(1);
  expect(result.trace[0]).toMatchObject({
    applicationFailure: "commerce",
    evaluatorFailure: "checkpoint",
  });
  expect(JSON.stringify(result)).not.toContain(marker);
});
