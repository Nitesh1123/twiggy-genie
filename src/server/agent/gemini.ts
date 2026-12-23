import "server-only";

// Read lazily so the catalog and authentication work without an AI provider.
export function geminiConfig() {
  // Resolve once before sending. A quota error must never rotate credentials.
  const slot =
    process.env.GEMINI_KEY_SLOT || (process.env.GEMINI_API_KEY ? "1" : "2");
  const key =
    slot === "1"
      ? process.env.GEMINI_API_KEY
      : slot === "2"
        ? process.env.GEMINI_API_KEY_2
        : undefined;
  if (!key || !/^[!-~]{24,}$/.test(key))
    return { ok: false, code: "ai_unavailable", status: 503 } as const;
  return { ok: true, apiKey: key } as const;
}
