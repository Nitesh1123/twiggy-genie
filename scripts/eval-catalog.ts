// Standalone Node 24 entry point. Never load a Next environment or use the development seeder.
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { basename, isAbsolute, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { catalog, verifyCatalog } from "./official.ts";
import { evaluationProject } from "../src/server/deployment.ts";

const development = "bmpvdpypivtzwndzoqxc";
const sourceDigest =
  "7531e34727603758b0ee7961ada2fcf9dd219181eec8191129710a7f485a69b8";

function refuse(): never {
  throw Error("Evaluation import refused");
}
function privateFile(file: string) {
  if (!isAbsolute(file)) refuse();
  const path = realpathSync(file);
  const local = relative(
    realpathSync(fileURLToPath(new URL("../", import.meta.url))),
    path,
  );
  const s = statSync(path);
  if (
    (!isAbsolute(local) && !local.startsWith(".." + sep)) ||
    path.split(sep).some((p) => /^onedrive(?:$| - )/i.test(p)) ||
    /^\.env(?:\.|$)/i.test(basename(path)) ||
    !s.isFile() ||
    s.size > 4096 ||
    (process.platform !== "win32" &&
      ((s.mode & 0o077) !== 0 || s.uid !== process.getuid?.()))
  )
    refuse();
  return readFileSync(path, "utf8");
}

// Strict, non-executable file format. Never accept an override from process.env.
export function target(args: string[], contents: string, pinned: string) {
  const [config, file, refFlag, ref, mode, gate, confirmation] = args;
  if (
    config !== "--config" ||
    !file ||
    !isAbsolute(file) ||
    refFlag !== "--ref" ||
    !/^[a-z0-9]{20}$/.test(ref) ||
    ref === development ||
    ref !== pinned
  )
    refuse();
  if (mode === "--apply") {
    if (args.length !== 7 || gate !== "--confirm-ref" || confirmation !== ref)
      refuse();
  } else if (args.length !== 5 || (mode !== "--check" && mode !== "--dry-run"))
    refuse();
  const values = new Map<string, string>();
  for (const line of contents.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!line || line.startsWith("#")) continue;
    const match = /^([A-Z_]+)=([^\s]+)$/.exec(line);
    if (!match || values.has(match[1])) refuse();
    values.set(match[1], match[2]);
  }
  const url = "https://" + ref + ".supabase.co";
  const key = values.get("SUPABASE_SECRET_KEY");
  if (
    values.size !== 3 ||
    values.get("TWIGGY_EVAL_PROJECT_REF") !== ref ||
    values.get("NEXT_PUBLIC_SUPABASE_URL") !== url ||
    !key ||
    !/^sb_secret_[\w-]{20,}$/.test(key)
  )
    refuse();
  return { url, key, mode };
}

export async function runImport(args: string[], contents: string) {
  const config = target(args, contents, evaluationProject);
  const data = catalog();
  const { restaurants, dishes } = data;
  if (
    restaurants.length !== 120 ||
    dishes.length !== 3000 ||
    createHash("sha256")
      .update(JSON.stringify([restaurants, dishes]))
      .digest("hex") !== sourceDigest
  )
    refuse();
  if (config.mode === "--dry-run")
    return "Verified local catalog only (120/3000). No network.";
  const db = createClient(config.url, config.key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: async (input, init) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
        );
        if (url.origin !== config.url || !url.pathname.startsWith("/rest/v1/"))
          refuse();
        return fetch(input, {
          ...init,
          redirect: "error",
          signal: AbortSignal.timeout(30000),
        });
      },
    },
  });
  const readiness = await db.rpc("eval_import_ready", {}, { get: true });
  if (readiness.error || readiness.data !== true) refuse();
  async function count(table: string) {
    const r = await db.from(table).select("id", { head: true, count: "exact" });
    if (r.error || r.count === null) refuse();
    return r.count;
  }
  const [nr, nd] = await Promise.all([
    count("restaurants"),
    count("menu_items"),
  ]);
  if (nr !== 0 || nd !== 0) {
    if (nr !== restaurants.length || nd !== dishes.length) refuse();
    await verifyCatalog(db, data);
    return "All mapped fields agree. No write.";
  }
  if (config.mode === "--check") return "Remote catalog empty. No write.";
  if (config.mode !== "--apply") refuse();
  // Recheck emptiness under both table locks in the same transaction as the inserts.
  const result = await db.rpc("import_eval_catalog", {
    p_restaurants: restaurants,
    p_dishes: dishes,
  });
  if (
    result.error ||
    result.data?.restaurantsChanged !== restaurants.length ||
    result.data?.dishesChanged !== dishes.length
  )
    refuse();
  await verifyCatalog(db, data);
  return "Committed and verified 120 restaurants and 3000 dishes.";
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    if (args[0] !== "--config" || !args[1]) refuse();
    console.log(await runImport(args, privateFile(args[1])));
  } catch {
    // Filesystem errors, provider errors and invalid input can all contain secrets.
    console.error(
      "Evaluation import stopped. Check target, arguments, source and schema. After an apply attempt, verify remote state before retrying.",
    );
    process.exitCode = 1;
  }
}
