import { expect, it } from "vitest";
import { checkDeployment, evaluationProject } from "@/server/deployment";

const ready = {
  VERCEL_ENV: "production",
  NEXT_PUBLIC_SUPABASE_URL: "https://" + evaluationProject + ".supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_" + "x".repeat(30),
  SUPABASE_SECRET_KEY: "sb_secret_" + "y".repeat(30),
  TWIGGY_PUBLIC_ORIGIN: "https://twiggy.example.org",
};
it("keeps development independent and previews free of live credentials", () => {
  expect(() => checkDeployment({})).not.toThrow();
  expect(() => checkDeployment({ VERCEL_ENV: "preview" })).not.toThrow();
  for (const bad of [
    ready,
    { GEMINI_API_KEY_2: "sample" },
    { TWIGGY_AI_ENABLED: "true" },
    { NEXT_PUBLIC_SUPABASE_SECRET_KEY: "sample" },
  ])
    expect(() => checkDeployment({ ...bad, VERCEL_ENV: "preview" })).toThrow(
      /Unsafe hosted/,
    );
});
it("checks production identity, HTTPS origin and closed inference without echoing values", () => {
  expect(() => checkDeployment(ready)).not.toThrow();
  for (const invalid of [
    { VERCEL_ENV: "other" },
    { NEXT_PUBLIC_SUPABASE_URL: "https://anotherprojectrefxyz.supabase.co" },
    { TWIGGY_PUBLIC_ORIGIN: "http://localhost" },
    { TWIGGY_PUBLIC_ORIGIN: "https://*.example.org" },
    { TWIGGY_PUBLIC_ORIGIN: "https://twiggy.example.org/path" },
    { SUPABASE_SECRET_KEY: "placeholder" },
    { GEMINI_API_KEY: "synthetic" },
    { TWIGGY_AI_DAILY_CALLS: "1" },
    { TWIGGY_AI_ENABLED: "true" },
    { SHOW_SAMPLE_MENU: "true" },
  ])
    expect(() => checkDeployment({ ...ready, ...invalid })).toThrow(
      /^Unsafe hosted environment\. Check the Twiggy deployment configuration\.$/,
    );
});
it("requires a bounded budget and the selected credential before a future rollout", () => {
  const enabled = {
    ...ready,
    TWIGGY_AI_ENABLED: "true",
    GEMINI_KEY_SLOT: "2",
    GEMINI_API_KEY_2: "x".repeat(35),
    TWIGGY_AI_DAILY_CALLS: "30",
  };
  expect(() => checkDeployment(enabled)).not.toThrow();
  for (const invalid of [
    { GEMINI_KEY_SLOT: "1" },
    { TWIGGY_AI_DAILY_CALLS: "501" },
    { TWIGGY_AI_DAILY_CALLS: "1e2" },
    { TWIGGY_AI_DAILY_CALLS: "0" },
  ])
    expect(() => checkDeployment({ ...enabled, ...invalid })).toThrow();
});
