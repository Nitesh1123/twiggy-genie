import { catalog, coverage, verifyCatalog } from "./official.ts";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { parse } from "csv-parse/sync";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { settings } from "../src/server/environment.ts";
import { allergenOptions, allergenSchema } from "../src/lib/preferences.ts";

// Provisional exchange format. No implicit choice of price units or recipe flags.
const nonempty = z.string().trim().min(1).max(250);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const restaurant = z
  .strictObject({
    id: nonempty,
    name: nonempty,
    city: nonempty,
    cuisine: nonempty,
    description: z.string().max(10000).nullable(),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    rating: z.number().min(0).max(5).nullable(),
    opens: time,
    closes: time,
  })
  .refine((r) => r.opens !== r.closes, "Ambiguous hours");
const dish = z
  .strictObject({
    id: nonempty,
    restaurant_id: nonempty,
    name: nonempty,
    price_paise: z.int().positive().max(2147483647),
    kind: z.enum(["veg", "egg", "meat"]).nullable(),
    jain: z.boolean().nullable(),
    allergens: allergenSchema.nullable(),
    prep_minutes: z.int().min(1).max(1440),
  })
  .refine((d) => !d.jain || d.kind === "veg", "Conflicting Jain flag");
const intent = z.object({
  id: nonempty,
  prompt: z.string().trim().min(1),
  expected: z.unknown().refine((v) => v != null && v !== ""),
});
const typed = new Set([
  "latitude",
  "longitude",
  "rating",
  "jain",
  "allergens",
  "price_paise",
  "prep_minutes",
  "expected",
]);
function csv(text: string) {
  return parse(text, {
    bom: true,
    columns: (names: string[]) => {
      if (new Set(names).size !== names.length)
        throw new Error("Duplicate CSV column");
      return names;
    },
    skip_empty_lines: true,
    cast: (value, ctx) => {
      if (ctx.header) return value;
      if (value === "") return null;
      return typed.has(String(ctx.column)) ? JSON.parse(value) : value;
    },
  });
}
function readSet<T extends { id: string }>(
  folder: string,
  stem: string,
  schema: z.ZodType<T>,
) {
  let chosen: T[] | undefined;
  for (const format of ["json", "csv"]) {
    const file = join(folder, stem + "." + format);
    if (!existsSync(file)) continue;
    let rows: unknown;
    try {
      const content = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
      rows = format === "json" ? JSON.parse(content) : csv(content);
    } catch {
      throw new Error(stem + "." + format + " cannot be parsed");
    }
    const parsed = z.array(schema).safeParse(rows);
    if (!parsed.success)
      throw new Error(
        stem +
          " invalid fields at " +
          parsed.error.issues
            .slice(0, 8)
            .map((i) => i.path.join("."))
            .join(", "),
      );
    const sorted = parsed.data.sort((a, b) => a.id.localeCompare(b.id));
    if (new Set(sorted.map((r) => r.id)).size !== sorted.length)
      throw new Error(stem + " has duplicate IDs");
    if (chosen && !isDeepStrictEqual(chosen, sorted))
      throw new Error(stem + " JSON and CSV disagree");
    chosen = sorted;
  }
  return chosen ?? [];
}
export function audit(base = "data") {
  const raw = join(base, "raw"),
    intents = join(base, "intents");
  for (const [folder, accepted] of [
    [raw, /^(restaurants|dishes)\.(json|csv)$/],
    [intents, /^intents\.(json|csv)$/],
  ] as const) {
    const unknown = readdirSync(folder).filter(
      (n) => n !== ".gitkeep" && !accepted.test(n),
    );
    if (unknown.length)
      throw new Error(
        "Review unsupported files in " +
          folder +
          " (" +
          unknown.length +
          ") before import",
      );
  }
  const restaurants = readSet(raw, "restaurants", restaurant);
  const dishes = readSet(raw, "dishes", dish);
  const tasks = readSet(intents, "intents", intent);
  const ids = new Set(restaurants.map((r) => r.id));
  if (dishes.some((d) => !ids.has(d.restaurant_id)))
    throw new Error("Orphan dishes");
  const suspected =
    /ignore.{0,50}instructions?|system\s*(prompt|:)|override|call.{0,20}tool|place_order|developer message/i;
  const counts = {
    restaurants: restaurants.length,
    dishes: dishes.length,
    cities: new Set(restaurants.map((r) => r.city.toLowerCase())).size,
    intents: tasks.length,
  };
  const target = { restaurants: 120, dishes: 3000, cities: 6, intents: 40 };
  return {
    restaurants,
    dishes,
    summary: {
      counts,
      target,
      discrepancies: Object.keys(target).filter(
        (key) =>
          counts[key as keyof typeof counts] !==
          target[key as keyof typeof target],
      ),
      instructionLike: restaurants.filter((r) =>
        suspected.test(r.description ?? ""),
      ).length,
      incompleteSafety: dishes.filter(
        (d) =>
          d.kind === null ||
          d.jain === null ||
          !d.allergens ||
          d.allergens.some((a) => !allergenOptions.includes(a)),
      ).length,
    },
  };
}
async function run() {
  const data = catalog();
  console.log(JSON.stringify({ ...data.summary, ...coverage(data) }, null, 2));
  if (!process.argv.includes("--seed")) return;
  const { privileged } = settings(process.env);
  if (
    !privileged ||
    new URL(privileged.url).hostname !== "bmpvdpypivtzwndzoqxc.supabase.co"
  )
    throw Error("Refusing an unverified development target");
  const client = createClient(privileged.url, privileged.key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error, data: changes } = await client.rpc("seed_official_catalog", {
    p_restaurants: data.restaurants,
    p_dishes: data.dishes,
  });
  if (error) throw Error("Catalog transaction failed " + error.code);
  console.log("Catalog transaction", changes);
  await verifyCatalog(client, data);
}
if (import.meta.main)
  run().catch((error) => {
    console.error(
      error instanceof SyntaxError || error?.code?.startsWith("CSV_")
        ? "Malformed dataset"
        : error.message,
    );
    process.exitCode = 1;
  });
