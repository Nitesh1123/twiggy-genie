import { expect, it, vi } from "vitest";
import { settings } from "@/server/environment";
import { saveProfile } from "@/features/profile/save";
import { authenticate } from "@/features/auth/actions";
const { upsert, signIn, currentAccount } = vi.hoisted(() => ({
  upsert: vi.fn(),
  signIn: vi.fn(),
  currentAccount: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/auth/session", () => ({
  currentAccount,
  sessionClient: () => ({ auth: { signInWithPassword: signIn } }),
}));

it("disables production samples and rejects swapped keys and insecure external URLs", () => {
  const env = {
    NODE_ENV: "production",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.invalid",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
    SUPABASE_SECRET_KEY: "sb_secret_example",
  };
  expect(settings(env).showSamples).toBe(false);
  expect(settings(env).browserAuth?.key).toBe(
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
  expect(
    settings({
      ...env,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: env.SUPABASE_SECRET_KEY,
    }).browserAuth,
  ).toBeNull();
  expect(
    settings({ ...env, NEXT_PUBLIC_SUPABASE_URL: "http://example.invalid" })
      .privileged,
  ).toBeNull();
});
it("prevents unauthenticated and spoofed profile writes and uses validated ownership", async () => {
  const data = {
    city: "Pune",
    address: "12 Sample Street",
    allergens: ["peanut"],
    diet: "veg",
    budget: 123.45,
  };
  currentAccount.mockResolvedValueOnce(null);
  expect(await saveProfile(data)).toMatch(/Sign in/);
  expect(await saveProfile({ ...data, user_id: "someone-else" })).toMatch(
    /Check/,
  );
  expect(upsert).not.toHaveBeenCalled();
  currentAccount.mockResolvedValueOnce({
    userId: "verified-user",
    client: { from: () => ({ upsert }) },
  });
  upsert.mockResolvedValueOnce({ error: null });
  expect(await saveProfile(data)).toBeNull();
  expect(upsert).toHaveBeenCalledWith({
    city: "Pune",
    address: data.address,
    diet: data.diet,
    allergens: ["peanuts"],
    budget_paise: 12345,
    user_id: "verified-user",
  });
});
it("handles invalid login locally and conceals provider error details", async () => {
  const data = new FormData();
  expect(await authenticate("", data)).toMatch(/valid email/);
  expect(signIn).not.toHaveBeenCalled();
  data.set("email", "test@example.invalid");
  data.set("password", "dummy-input");
  signIn.mockResolvedValueOnce({ error: { message: "internal details" } });
  const message = await authenticate("", data);
  expect(message).toMatch(/Sign-in failed/);
  expect(message).not.toContain("internal details");
});
it.each(["", "malformed"])(
  "keeps the app usable when Supabase URL is %j",
  (value) => {
    const config = settings({ NEXT_PUBLIC_SUPABASE_URL: value });
    expect(config.privileged).toBeNull();
    expect(config.browserAuth).toBeNull();
  },
);
