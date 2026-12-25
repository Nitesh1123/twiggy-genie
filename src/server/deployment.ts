// Public project identity verified by independent Supabase metadata and the release handoff.
// Shared by the Node importer and deployment checks. This module must not load any env file.
export const evaluationProject = "eonzbjzrxzsrdavvmfpx";

export function checkDeployment(env: Record<string, string | undefined>) {
  if (!env.VERCEL && !env.VERCEL_ENV) return;
  if (env.VERCEL_ENV === "development") return;
  function reject(): never {
    throw Error(
      "Unsafe hosted environment. Check the Twiggy deployment configuration.",
    );
  }
  const ai = env.TWIGGY_AI_ENABLED;
  const credentials = [
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    env.SUPABASE_SECRET_KEY,
  ];
  const keys = [env.GEMINI_API_KEY, env.GEMINI_API_KEY_2];
  const altKeys = [env.GROQ_API_KEY, env.GROK_API_KEY];
  if (
    env.SHOW_SAMPLE_MENU === "true" ||
    altKeys.some(Boolean) ||
    Object.keys(env).some(
      (k) =>
        /^NEXT_PUBLIC_.*(?:GEMINI|GROQ|GROK|SUPABASE_SECRET|SERVICE_ROLE)/i.test(
          k,
        ) && env[k],
    )
  )
    reject();
  // This milestone supports presentation-only previews, with no shared database.
  if (env.VERCEL_ENV === "preview") {
    if ([...credentials, ...keys].some(Boolean) || ai === "true") reject();
    return;
  }
  const site = URL.parse(env.TWIGGY_PUBLIC_ORIGIN ?? "");
  if (
    env.VERCEL_ENV !== "production" ||
    !site ||
    site.protocol !== "https:" ||
    site.origin !== env.TWIGGY_PUBLIC_ORIGIN ||
    site.hostname.includes("*") ||
    env.NEXT_PUBLIC_SUPABASE_URL !==
      "https://" + evaluationProject + ".supabase.co" ||
    !/^sb_publishable_[\w-]{20,}$/.test(
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
    ) ||
    !/^sb_secret_[\w-]{20,}$/.test(env.SUPABASE_SECRET_KEY ?? "")
  )
    reject();
  // A future authorized rollout still needs the independent DB switch.
  const budget = env.TWIGGY_AI_DAILY_CALLS ?? "0";
  if (ai === "true") {
    const slot = env.GEMINI_KEY_SLOT || (keys[0] ? "1" : "2");
    // Pin production to a single Free Tier key and model — no rotation or paid fallback.
    if (
      keys.filter(Boolean).length !== 1 ||
      !/^[12]$/.test(slot) ||
      !/^[!-~]{24,}$/.test(keys[Number(slot) - 1] ?? "") ||
      (env.GEMINI_MODEL && env.GEMINI_MODEL !== "gemini-3.1-flash-lite") ||
      !/^[1-9]\d{0,2}$/.test(budget) ||
      Number(budget) > 100
    )
      reject();
  } else if (keys.some(Boolean) || (ai && ai !== "false") || budget !== "0")
    reject();
}
