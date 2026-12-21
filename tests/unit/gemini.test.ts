import { it, expect, vi } from "vitest";
import { geminiConfig } from "@/server/agent/gemini";
vi.mock("server-only", () => ({}));
it("fails locally when AI is unavailable and makes no inference calls", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  try {
    vi.stubEnv("GEMINI_API_KEY", undefined);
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
