import { it, expect, vi } from "vitest";
import { authenticate } from "@/features/auth/actions";
import { starters } from "@/lib/starters";
vi.mock("next/navigation", () => ({
  redirect: (dest: string) => {
    throw Error("route " + dest);
  },
}));
it("grounds starter chips in the city, diet, allergens and tighter active ceiling", () => {
  const profile = {
    diet: "jain" as const,
    city: "Chennai",
    budgetRupees: 150,
    allergens: ["peanuts"],
  };
  const text = starters(profile, 12850, false).join(" ");
  for (const word of ["Jain", "Chennai", "peanuts", "₹128.5"])
    expect(text).toContain(word);
  expect(text).not.toMatch(/300|vegetarian/i);
});
vi.mock("@/server/auth/session", () => ({
  sessionClient: async () => ({
    auth: {
      signInWithPassword: async () => ({ error: null }),
      signUp: async () => ({ data: { session: {} }, error: null }),
    },
  }),
}));
it("uses the authenticated order gate on login and setup on signup, ignoring external redirect input", async () => {
  for (const mode of ["login", "signup"]) {
    const body = new FormData();
    body.set("email", "synthetic@example.test");
    body.set("password", crypto.randomUUID());
    body.set("mode", mode);
    body.set("next", "https://other.invalid");
    await expect(authenticate("", body)).rejects.toThrow(
      "route " + (mode === "login" ? "/order" : "/profile"),
    );
  }
});
