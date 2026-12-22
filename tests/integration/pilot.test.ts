import { it, describe, vi, expect } from "vitest";
import { setup, identity } from "../support/commerce";
import { POST } from "@/app/api/chat/route";
import type { ChatEvent } from "@/lib/chat";
vi.mock("server-only", () => ({}));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));
vi.mock("@/server/auth/session", () => ({ currentAccount: async () => null }));

// Explicit operator-only pilot. No real catalog, stored profile, prompts or identifiers are sent.
const batch = process.env.TWIGGY_SYNTHETIC_PILOT;
describe.skipIf(!["one", "two"].includes(batch ?? ""))(
  "approved synthetic provider check",
  () => {
    setup();
    it("measures schema extraction through the real chat endpoint", async () => {
      vi.stubEnv("TWIGGY_AI_ENABLED", "true");
      vi.stubEnv("TWIGGY_AI_DAILY_CALLS", "3");
      vi.stubEnv("GEMINI_MODEL", "gemini-3.1-flash-lite");
      const cases =
        batch === "one"
          ? ["Show me vegetarian rice under ₹250 without peanuts."]
          : [
              "₹300 ke andar kuch veg dikhao",
              "What is the cheapest suitable option?",
            ];
      const { authorization } = await identity();
      const original = globalThis.fetch;
      let calls = 0;
      globalThis.fetch = async (url, init) => {
        if (
          String(url).startsWith("https://generativelanguage.googleapis.com/")
        ) {
          if (++calls > cases.length) throw Error("Call limit");
          const r = await original(url, init);
          console.log("Gemini HTTP", r.status);
          return r;
        }
        return original(url, init);
      };
      try {
        for (const message of cases) {
          const r = await POST(
            new Request("http://localhost/api/chat", {
              method: "POST",
              headers: { authorization, "content-type": "application/json" },
              body: JSON.stringify({ message, requestId: crypto.randomUUID() }),
            }),
          );
          const event = JSON.parse(
            (await r.text()).trim().split("\n").at(-1)!,
          ) as ChatEvent;
          if (event.type !== "snapshot")
            throw Error(
              event.type === "error" ? event.code : "invalid response",
            );
          process.stdout.write(
            "Synthetic metrics " + JSON.stringify(event.usage) + "\n",
          );
          expect(event.usage.calls).toBe(1);
          expect(
            event.snapshot.turns.at(-1)?.recommendations?.length,
          ).toBeGreaterThan(0);
        }
      } finally {
        globalThis.fetch = original;
        vi.unstubAllEnvs();
      }
    }, 40000);
  },
);
