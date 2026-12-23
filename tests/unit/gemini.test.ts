import { it, expect, vi } from "vitest";
import { geminiConfig } from "@/server/agent/gemini";
import { propose } from "@/server/agent/provider";
import type { Usage } from "@/lib/chat";
vi.mock("server-only", () => ({}));
it("fails locally when AI is unavailable and makes no inference calls", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  try {
    vi.stubEnv("GEMINI_API_KEY", undefined);
    vi.stubEnv("GEMINI_API_KEY_2", undefined);
    vi.stubEnv("GEMINI_KEY_SLOT", undefined);
    expect(geminiConfig()).toEqual({
      ok: false,
      code: "ai_unavailable",
      status: 503,
    });
    vi.stubEnv("GEMINI_API_KEY", "not a valid credential value");
    expect(geminiConfig().ok).toBe(false);
    vi.stubEnv("GEMINI_API_KEY", "x".repeat(40));
    expect(geminiConfig().ok).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
it("selects the configured server credential once and never retries across slots", async () => {
  const first = "a".repeat(35),
    second = "b".repeat(35);
  const sent: string[] = [];
  const mock = vi.fn(async (_url: string, init: RequestInit) => {
    sent.push(new Headers(init.headers).get("x-goog-api-key") ?? "");
    expect(String(init.body)).not.toContain(second);
    return new Response(null, { status: 429 });
  });
  vi.stubGlobal("fetch", mock);
  try {
    vi.stubEnv("GEMINI_API_KEY", first);
    vi.stubEnv("GEMINI_API_KEY_2", second);
    vi.stubEnv("GEMINI_KEY_SLOT", "");
    expect(geminiConfig()).toEqual({ ok: true, apiKey: first });
    vi.stubEnv("GEMINI_KEY_SLOT", "2");
    const usage: Usage = {
      model: "rules",
      calls: 0,
      tools: [],
      latencyMs: 0,
      clarification: false,
    };
    await expect(
      propose("show dinner", {}, new AbortController().signal, usage),
    ).rejects.toThrow("ai_unavailable");
    expect(sent).toEqual([second]);
    expect(usage).toMatchObject({ calls: 1, providerFailure: "quota" });
    expect(JSON.stringify(usage)).not.toContain(second);
    vi.stubEnv("GEMINI_KEY_SLOT", "invalid");
    expect(geminiConfig().ok).toBe(false);
    vi.stubEnv("GEMINI_KEY_SLOT", "1");
    vi.stubEnv("GEMINI_API_KEY", undefined);
    expect(geminiConfig().ok).toBe(false);
    vi.stubEnv("GEMINI_KEY_SLOT", undefined);
    expect(geminiConfig()).toEqual({ ok: true, apiKey: second });
    vi.stubEnv("GEMINI_API_KEY_2", "bad key");
    expect(geminiConfig().ok).toBe(false);
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
