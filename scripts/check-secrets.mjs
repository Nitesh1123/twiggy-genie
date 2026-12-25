import { readFileSync, readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { settings } from "../src/server/environment.ts";

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8" }).split("\0").filter(Boolean);
const files = git(
  "ls-files",
  "--cached",
  "--others",
  "--exclude-standard",
  "-z",
);
const keys = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "GEMINI_API_KEY",
  "GEMINI_API_KEY_2",
  "GROK_API_KEY",
  "GROQ_API_KEY",
];
const values = keys.map((k) => process.env[k]).filter((v) => v && v.length > 8);
const { browserAuth, privileged } = settings(process.env);
const checks = [
  !!browserAuth,
  !!browserAuth,
  !!privileged,
  /^[!-~]{24,}$/.test(process.env.GEMINI_API_KEY ?? ""),
  /^[!-~]{24,}$/.test(process.env.GEMINI_API_KEY_2 ?? ""),
  /^[!-~]{24,}$/.test(process.env.GROK_API_KEY ?? ""),
  /^[!-~]{24,}$/.test(process.env.GROQ_API_KEY ?? ""),
];
for (const [i, key] of keys.entries())
  console.log(
    key,
    !process.env[key]
      ? "absent"
      : checks[i]
        ? "present and formatted"
        : "invalid",
  );
function containsKey(path) {
  const body = readFileSync(path);
  return (
    values.some((v) => body.includes(v)) ||
    /(?:sb_secret_[\w-]{20,}|AIza[\w-]{35}|AQ\.[\w.-]{30,}|xai-[\w-]{20,}|gsk_[\w-]{20,})/.test(
      body.toString(),
    )
  );
}
const ignore = git("check-ignore", ".env.local")[0]?.trim() === ".env.local";
const exposed = files.filter(
  (path) => existsSync(path) && containsKey(path),
).length;
const bundle = ".next/static";
const assets = existsSync(bundle)
  ? readdirSync(bundle, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => join(f.parentPath, f.name))
  : [];
const leaks = assets.filter(containsKey).length;
console.log(
  "Environment ignored:",
  ignore,
  "Tracked:",
  files.includes(".env.local"),
  "Source matches:",
  exposed,
  "Browser assets scanned:",
  assets.length,
  "Matches:",
  leaks,
);
if (
  !ignore ||
  files.includes(".env.local") ||
  exposed ||
  leaks ||
  keys.some((k, i) => process.env[k] && !checks[i])
)
  process.exitCode = 1;
