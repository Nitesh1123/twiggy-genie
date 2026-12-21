import { z } from "zod";

const endpoint = z.url({ protocol: /^https?$/ }).refine((value) => {
  const url = URL.parse(value);
  if (!url) return false;
  return (
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash &&
    url.pathname === "/" &&
    (url.protocol === "https:" ||
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
  );
});
export function settings(env: Record<string, string | undefined>) {
  const url = endpoint.safeParse(env.NEXT_PUBLIC_SUPABASE_URL);
  const publishable = z
    .string()
    .trim()
    .regex(/^sb_publishable_[\w-]+$/)
    .safeParse(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  const secret = z
    .string()
    .trim()
    .regex(/^sb_secret_[\w-]+$/)
    .safeParse(env.SUPABASE_SECRET_KEY);
  return {
    browserAuth:
      url.success && publishable.success
        ? { url: url.data, key: publishable.data }
        : null,
    privileged:
      url.success && secret.success
        ? { url: url.data, key: secret.data }
        : null,
    showSamples:
      env.SHOW_SAMPLE_MENU === "true" ||
      (env.NODE_ENV === "development" && env.SHOW_SAMPLE_MENU !== "false"),
  };
}
