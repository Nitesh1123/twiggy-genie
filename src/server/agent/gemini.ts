import "server-only";

// Read lazily so the catalog and authentication work without an AI provider.
export function geminiConfig() {
  const key = process.env.GEMINI_API_KEY;
  if (!key || !/^[!-~]{24,}$/.test(key))
    return { ok: false, code: "ai_unavailable", status: 503 } as const;
  return { ok: true, apiKey: key } as const;
}
