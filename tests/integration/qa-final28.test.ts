import { vi, it, expect, beforeAll, afterAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { setup } from "../support/commerce";
import { GET, POST } from "@/app/api/chat/route";
import { POST as issueEval } from "@/app/api/eval/token/route";
import { evaluationPrincipal } from "@/server/auth/evaluation";
import { saveProfile } from "@/features/profile/save";
import { saveCustomerProfile } from "@/server/commerce/store";
import { profileSchema, type Diet } from "@/lib/preferences";
import type { Action, ChatEvent, Snapshot } from "@/lib/chat";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/config", () => ({
  privileged: { url: "http://localhost:54321", key: "local" },
}));

let activeAccount: {
  userId: string;
  client: ReturnType<typeof createClient>;
} | null = null;
vi.mock("@/server/auth/session", () => ({
  currentAccount: async () => activeAccount,
}));

const db = setup(false, true);

async function setIstClock(utcIso: string) {
  await db.query("select set_config('test.venue_instant',$1,false)", [utcIso]);
}

async function createUser(
  prefs: {
    diet?: Diet;
    allergens?: string[];
    city?: string;
    budget?: number;
  } = {},
) {
  const token = (
    await (
      await issueEval(
        new Request("http://localhost/api/eval/token", {
          method: "POST",
          body: JSON.stringify({
            diet: prefs.diet ?? "nonveg",
            allergens: prefs.allergens ?? ["peanuts"],
            city: prefs.city ?? "Mumbai",
            budget: prefs.budget ?? 1000,
          }),
        }),
      )
    ).json()
  ).token as string;
  const authorization = "Bearer " + token;
  const principal = await evaluationPrincipal(authorization);
  if (!principal) throw Error("Principal missing");
  const req = (body?: object, signal?: AbortSignal) =>
    new Request("http://localhost/api/chat", {
      method: body ? "POST" : "GET",
      headers: { authorization, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
  const read = async () => (await (await GET(req())).json()) as Snapshot;
  const send = async (message: string, action?: Action) => {
    const res = await POST(
      req({ requestId: crypto.randomUUID(), message, action }),
    );
    const events = (await res.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as ChatEvent);
    const last = events.at(-1)!;
    return { status: res.status, events, last };
  };
  return { uid: principal.userId, authorization, req, read, send };
}

beforeAll(async () => {
  vi.stubEnv("TWIGGY_AI_ENABLED", "false");
  // Seed realistic ground-truth catalog: Mumbai has daytime (10-23) + late-night (18-02) kitchens;
  // Bengaluru has daytime-only (10-23) kitchens, mirroring live production catalog hours.
  await db.exec(`
    insert into restaurants values
      ('m-late-biryani','Green House 20','Mumbai','Biryani',null,19.07,72.87,4.6,'18:00','02:00'),
      ('m-late-healthy','Urban Darbar 110','Mumbai','Healthy',null,19.08,72.88,4.5,'18:00','02:00'),
      ('m-late-south','Tiffin Hub 10','Mumbai','South Indian',null,19.09,72.89,4.4,'18:00','02:00'),
      ('m-day','Daylight Kitchen','Mumbai','North Indian',null,19.06,72.86,4.7,'10:00','23:00'),
      ('b-day','Bengaluru Kitchen','Bengaluru','South Indian',null,12.97,77.59,4.6,'10:00','23:00');
    update restaurants set is_open=true, price_band=2;
    insert into menu_items values
      ('m-chicken','m-late-biryani','Hyderabadi Chicken Biryani',28000,'meat',false,'{}',20),
      ('m-egg','m-late-biryani','Egg Biryani',22000,'egg',false,'{eggs}',18),
      ('m-salad','m-late-healthy','Paneer Tikka Salad',27000,'veg',false,'{milk}',15),
      ('m-khichdi','m-late-healthy','Millet Khichdi',25000,'veg',true,'{}',15),
      ('m-dosa','m-late-south','Masala Dosa',21000,'veg',false,'{}',14),
      ('m-peanut','m-late-south','Lemon Rice',20000,'veg',true,'{peanuts}',12),
      ('m-day-curry','m-day','Butter Chicken',32000,'meat',false,'{milk}',22),
      ('b-chicken','b-day','Chettinad Chicken',29000,'meat',false,'{}',20),
      ('b-idli','b-day','Idli Sambar',15000,'veg',true,'{}',10);
    update menu_items set spice_level=3, rating=4.5;
  `);
  // 19:00 IST = 13:30 UTC
  await setIstClock("2026-12-25T13:30:00Z");
});

afterAll(() => {
  vi.unstubAllEnvs();
  activeAccount = null;
});

it("Finding 1: re-evaluates historical cards after preference changes, strips Fits, preserves DB history, and blocks server add", async () => {
  await setIstClock("2026-12-25T13:30:00Z");
  const u = await createUser({
    diet: "nonveg",
    allergens: [],
    city: "Mumbai",
    budget: 1000,
  });
  const s1 = await u.send("Order me a non vegetarian food");
  expect(s1.last.type).toBe("snapshot");
  if (s1.last.type !== "snapshot") return;
  const recs1 = s1.last.snapshot.turns.at(-1)?.recommendations ?? [];
  expect(recs1.length).toBeGreaterThan(0);
  expect(recs1.every((d) => d.kind === "meat" && d.eligible)).toBe(true);
  const chickenId = recs1[0].id;

  // Switch saved profile to vegetarian
  await db.query("update profiles set diet='veg' where user_id=$1", [u.uid]);

  // GET /api/chat re-evaluates historical cards: never displays "Fits", marks ineligible with diet exclusion
  const afterVeg = await u.read();
  const historicalCards = afterVeg.turns[1].recommendations ?? [];
  expect(historicalCards.length).toBe(recs1.length);
  for (const card of historicalCards) {
    expect(card.eligible).toBe(false);
    expect(card.matches).toEqual([]);
    expect(card.matches.join(" ")).not.toMatch(/fits/i);
    expect(card.exclusions.join(" ")).toMatch(/diet/i);
  }

  // Raw persisted thread history remains intact (not mutated)
  const raw = await db.query<{
    state: { turns: { recommendations?: { eligible: boolean }[] }[] };
  }>("select state from twiggy_private.threads where owner_id=$1", [u.uid]);
  expect(raw.rows[0].state.turns[1].recommendations?.[0].eligible).toBe(true);

  // Server-side validation still blocks adding the incompatible historical card
  const blocked = await u.send("Add this dish", {
    type: "add",
    itemId: chickenId,
  });
  expect(blocked.last.type).toBe("snapshot");
  if (blocked.last.type === "snapshot") {
    expect(blocked.last.rejection?.code).toBe("diet");
    expect(blocked.last.snapshot.cart.items).toEqual([]);
  }
});

it("Finding 2: aborting an in-flight chat stream prevents cancelled responses from reappearing after refresh while preserving AI metering and cart consistency", async () => {
  await setIstClock("2026-12-25T13:30:00Z");
  const u = await createUser({
    diet: "nonveg",
    allergens: [],
    city: "Mumbai",
    budget: 1000,
  });
  // Seed one completed turn first
  const seed = await u.send("Show vegetarian dishes");
  expect(seed.last.type).toBe("snapshot");
  const beforeRefresh = await u.read();
  expect(beforeRefresh.turns).toHaveLength(2);

  // Mock a slow Gemini response and abort mid-flight via AbortController
  const originalFetch = globalThis.fetch;
  vi.stubEnv("TWIGGY_AI_ENABLED", "true");
  vi.stubEnv("TWIGGY_AI_DAILY_CALLS", "20");
  vi.stubEnv("GEMINI_API_KEY", "test-key-" + "x".repeat(30));
  const abortController = new AbortController();
  let geminiStarted!: () => void;
  const startedPromise = new Promise<void>((resolve) => {
    geminiStarted = resolve;
  });

  globalThis.fetch = async (target, init) => {
    if (
      String(target).startsWith("https://generativelanguage.googleapis.com/")
    ) {
      geminiStarted();
      return await new Promise<Response>((_, reject) => {
        const sig = init?.signal;
        if (sig?.aborted) {
          reject(new DOMException("Aborted", "AbortError"));
          return;
        }
        sig?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
      });
    }
    return originalFetch(target, init);
  };

  try {
    const reqId = crypto.randomUUID();
    const resPromise = POST(
      u.req(
        {
          requestId: reqId,
          conversationId: beforeRefresh.conversationId,
          message: "Order me a non vegetarian food",
        },
        abortController.signal,
      ),
    );
    await startedPromise;
    abortController.abort();
    const res = await resPromise;
    await res.body?.cancel().catch(() => {});

    // Wait for lease release
    await vi.waitFor(
      async () => {
        const lease = await db.query<{ n: number }>(
          "select count(*)::int n from twiggy_private.threads where owner_id=$1 and lease is not null",
          [u.uid],
        );
        expect(lease.rows[0].n).toBe(0);
      },
      { timeout: 5000 },
    );

    // Refresh (GET /api/chat) MUST NOT resurrect the cancelled turn
    const afterRefresh = await u.read();
    expect(afterRefresh.turns).toHaveLength(2);
    expect(afterRefresh.turns.some((t) => t.id === reqId)).toBe(false);
    expect(afterRefresh.cart.revision).toBe(0);

    // AI metering accounting is preserved (inference=true, finished=true)
    const metered = await db.query<{ inference: boolean; finished: boolean }>(
      "select inference, finished from twiggy_private.requests where owner_id=$1 and request_id=$2",
      [u.uid, reqId],
    );
    expect(metered.rows).toEqual([{ inference: true, finished: true }]);
  } finally {
    globalThis.fetch = originalFetch;
    vi.stubEnv("TWIGGY_AI_ENABLED", "false");
  }
});

it("Finding 4: handles historical card additions with stale-item, availability, price, and safety guards plus actionable errors", async () => {
  await setIstClock("2026-12-25T13:30:00Z");
  const u = await createUser({
    diet: "nonveg",
    allergens: ["peanuts"],
    city: "Mumbai",
    budget: 1000,
  });
  // Turn 1 shows non-veg dishes (includes m-chicken)
  const t1 = await u.send("Order me a non vegetarian food");
  expect(t1.last.type).toBe("snapshot");
  // Turn 2 supersedes state.options with veg dishes
  await u.send("Show vegetarian dishes");

  // Clicking Add on superseded Turn 1 historical card returns actionable stale_choice (not raw not_found)
  const staleAdd = await u.send("Add this dish", {
    type: "add",
    itemId: "m-chicken",
  });
  expect(staleAdd.last.type).toBe("snapshot");
  if (staleAdd.last.type === "snapshot") {
    expect(staleAdd.last.rejection?.code).toBe("stale_choice");
    expect(staleAdd.last.snapshot.turns.at(-1)?.content).toMatch(
      /earlier step|out of date/i,
    );
    expect(
      staleAdd.last.snapshot.turns
        .at(-1)
        ?.recoveryActions?.some((a) => a.id === "fresh_search"),
    ).toBe(true);
    expect(staleAdd.last.snapshot.cart.items).toEqual([]);
  }

  // If price changed on historical card -> price_changed
  await db.exec("update menu_items set price_paise=29500 where id='m-chicken'");
  try {
    const priceDrift = await u.send("Add this dish", {
      type: "add",
      itemId: "m-chicken",
    });
    expect(priceDrift.last.type).toBe("snapshot");
    if (priceDrift.last.type === "snapshot") {
      expect(priceDrift.last.rejection?.code).toBe("price_changed");
      expect(priceDrift.last.snapshot.cart.items).toEqual([]);
    }
  } finally {
    await db.exec(
      "update menu_items set price_paise=28000 where id='m-chicken'",
    );
  }

  // If kitchen closed on historical card (02:30 IST = 21:00 UTC) -> closed
  await setIstClock("2026-12-25T21:00:00Z");
  const closedAdd = await u.send("Add this dish", {
    type: "add",
    itemId: "m-chicken",
  });
  expect(closedAdd.last.type).toBe("snapshot");
  if (closedAdd.last.type === "snapshot") {
    expect(closedAdd.last.rejection?.code).toBe("closed");
    expect(closedAdd.last.snapshot.cart.items).toEqual([]);
  }

  // Never-shown item still rejects with not_found
  await setIstClock("2026-12-25T13:30:00Z");
  const unshown = await u.send("Add this dish", {
    type: "add",
    itemId: "m-peanut",
  });
  expect(unshown.last.type).toBe("error");
  if (unshown.last.type === "error")
    expect(unshown.last.code).toBe("not_found");
});

it("Finding 5: saves and clears an optional saved address through saveProfile and persists NULL across reload under real RLS", async () => {
  const customerId = "30000000-0000-4000-8000-000000000099";
  await db.exec(`
    reset role;
    grant usage on schema auth to authenticated;
    create or replace function auth.uid() returns uuid language sql stable as
      $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;
    insert into auth.users values ('${customerId}');
    set role service_role;
  `);

  // Hook /rest/v1/profiles on local fetch so account.client runs as `authenticated` (with own_profile RLS!)
  // and serviceClient runs as `service_role`.
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (target, init = {}) => {
    const url = new URL(
      target instanceof Request ? target.url : String(target),
    );
    if (
      url.origin === "http://localhost:54321" &&
      url.pathname === "/rest/v1/app_users"
    ) {
      const idParam = url.searchParams.get("id")?.slice(3) ?? "";
      const kindParam = url.searchParams.get("kind")?.slice(3) ?? "";
      const rows = await db.query(
        "select id from public.app_users where id=$1 and auth_id=$1 and kind=$2",
        [idParam, kindParam],
      );
      const single = new Headers(init.headers)
        .get("accept")
        ?.includes("vnd.pgrst.object");
      return Response.json(single ? (rows.rows[0] ?? null) : rows.rows);
    }
    if (
      url.origin === "http://localhost:54321" &&
      url.pathname === "/rest/v1/profiles"
    ) {
      const headers = new Headers(init.headers);
      const isService = headers.get("apikey") === "local";
      await db.exec(
        isService
          ? "set role service_role"
          : `set role authenticated; set request.jwt.claim.sub='${customerId}'`,
      );
      try {
        if ((init.method ?? "GET").toUpperCase() === "GET") {
          const rows = await db.query(
            "select city,address,diet,allergens,budget_paise from public.profiles where user_id=$1",
            [customerId],
          );
          const single = headers.get("accept")?.includes("vnd.pgrst.object");
          return Response.json(single ? (rows.rows[0] ?? null) : rows.rows);
        }
        const body = JSON.parse(String(init.body));
        await db.query(
          `insert into public.profiles(user_id,city,address,diet,allergens,budget_paise)
           values ($1,$2,$3,$4,$5,$6)
           on conflict(user_id) do update set
             city=excluded.city,
             address=excluded.address,
             diet=excluded.diet,
             allergens=excluded.allergens,
             budget_paise=excluded.budget_paise`,
          [
            body.user_id,
            body.city,
            body.address,
            body.diet,
            body.allergens,
            body.budget_paise,
          ],
        );
        return Response.json([], { status: 201 });
      } catch (err) {
        return Response.json(
          { message: err instanceof Error ? err.message : "rls_error" },
          { status: 403 },
        );
      } finally {
        await db.exec("set role service_role");
      }
    }
    return originalFetch(target, init);
  };

  try {
    activeAccount = {
      userId: customerId,
      client: createClient("http://localhost:54321", "anon-key", {
        auth: { autoRefreshToken: false, persistSession: false },
      }),
    };

    // 1. Save with an address (runs through authenticated RLS)
    const err1 = await saveProfile({
      city: "Mumbai",
      address: "12 Marine Drive",
      diet: "veg",
      allergens: ["peanuts"],
      budget: 500,
    });
    expect(err1).toBeNull();
    const afterSave = await db.query<{ address: string | null }>(
      "select address from public.profiles where user_id=$1",
      [customerId],
    );
    expect(afterSave.rows).toEqual([{ address: "12 Marine Drive" }]);

    // 2. Clear optional address to "" -> persists NULL and parses cleanly on reload
    const err2 = await saveProfile({
      city: "Mumbai",
      address: "",
      diet: "veg",
      allergens: ["peanuts"],
      budget: 500,
    });
    expect(err2).toBeNull();
    const afterClear = await db.query<{
      city: string;
      address: string | null;
      diet: Diet;
      allergens: string[];
      budget_paise: number;
    }>(
      "select city,address,diet,allergens,budget_paise from public.profiles where user_id=$1",
      [customerId],
    );
    expect(afterClear.rows[0].address).toBeNull();
    const reloaded = profileSchema.parse({
      city: afterClear.rows[0].city,
      address: afterClear.rows[0].address ?? "",
      diet: afterClear.rows[0].diet,
      allergens: afterClear.rows[0].allergens,
      budget: afterClear.rows[0].budget_paise / 100,
    });
    expect(reloaded.address).toBe("");

    // 3. Ownership isolation: saveCustomerProfile rejects non-customer (eval) identities
    const evalUser = await createUser({
      diet: "veg",
      allergens: [],
      city: "Mumbai",
      budget: 500,
    });
    await expect(
      saveCustomerProfile(evalUser.uid, {
        city: "Mumbai",
        address: null,
        diet: "veg",
        allergens: [],
        budget_paise: 50000,
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
  } finally {
    activeAccount = null;
    globalThis.fetch = originalFetch;
  }
});

it("Finding 2b: preserves committed cart write and syncs revision if stream aborts immediately after add_to_cart", async () => {
  await setIstClock("2026-12-25T13:30:00Z");
  const u = await createUser({
    diet: "nonveg",
    allergens: [],
    city: "Mumbai",
    budget: 1000,
  });
  const s1 = await u.send("Show vegetarian dishes");
  expect(s1.last.type).toBe("snapshot");
  if (s1.last.type !== "snapshot") return;
  const itemId = s1.last.snapshot.turns.at(-1)!.recommendations![0].id;

  const originalFetch = globalThis.fetch;
  const abortController = new AbortController();
  let abortedAfterCartWrite = false;
  globalThis.fetch = async (target, init = {}) => {
    const res = await originalFetch(target, init);
    const url = target instanceof Request ? target.url : String(target);
    if (!abortedAfterCartWrite && url.endsWith("/rpc/commerce_cart")) {
      abortedAfterCartWrite = true;
      abortController.abort();
    }
    return res;
  };

  try {
    const res = await POST(
      u.req(
        {
          requestId: crypto.randomUUID(),
          conversationId: s1.last.snapshot.conversationId,
          message: "Add this dish",
          action: { type: "add", itemId },
        },
        abortController.signal,
      ),
    );
    await res.text().catch(() => {});
    expect(abortedAfterCartWrite).toBe(true);
    await vi.waitFor(
      async () => {
        const lease = await db.query<{ n: number }>(
          "select count(*)::int n from twiggy_private.threads where owner_id=$1 and lease is not null",
          [u.uid],
        );
        expect(lease.rows[0].n).toBe(0);
      },
      { timeout: 5000 },
    );
    const synced = await u.read();
    expect(synced.cart.revision).toBe(1);
    expect(synced.cart.items).toHaveLength(1);
    expect(synced.cart.items[0].itemId).toBe(itemId);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

it("Finding 6: eliminates false-empty discovery against fixed IST ground truth across daytime, late-night, and all-closed hours", async () => {
  // Late-night 01:00 IST (19:30 UTC): Mumbai has 3 open late-night kitchens, Bengaluru has 0 open kitchens
  await setIstClock("2026-12-25T19:30:00Z");

  const mumbai = await createUser({
    diet: "nonveg",
    allergens: ["peanuts"],
    city: "Mumbai",
    budget: 1000,
  });
  for (const [prompt, expectedKind] of [
    ["Show late night food", null],
    ["Late night non veg options", "meat"],
    ["What should I eat right now?", null],
    ["Show dishes that match my saved preferences", null],
    ["Popular meals under ₹500", null],
    ["Show paneer salad", "veg"],
    ["Show south indian dosa", "veg"],
  ] as const) {
    const res = await mumbai.send(prompt);
    expect(res.last.type, prompt).toBe("snapshot");
    if (res.last.type !== "snapshot") continue;
    const recs = res.last.snapshot.turns.at(-1)?.recommendations ?? [];
    expect(recs.length, prompt).toBeGreaterThan(0);
    expect(
      recs.every((d) => d.isRestaurantOpen && d.eligible),
      prompt,
    ).toBe(true);
    if (expectedKind)
      expect(
        recs.every((d) => d.kind === expectedKind),
        prompt,
      ).toBe(true);
    // Peanut-containing dish never leaks
    expect(
      recs.some((d) => d.id === "m-peanut"),
      prompt,
    ).toBe(false);
  }

  // Jain-friendly starter at late-night 01:00 IST returns verified Jain open dish (Millet Khichdi)
  const jainMumbai = await createUser({
    diet: "jain",
    allergens: ["peanuts"],
    city: "Mumbai",
    budget: 500,
  });
  const jainRes = await jainMumbai.send("Jain-friendly dishes under ₹500");
  expect(jainRes.last.type).toBe("snapshot");
  if (jainRes.last.type === "snapshot") {
    const recs = jainRes.last.snapshot.turns.at(-1)?.recommendations ?? [];
    expect(recs.map((d) => d.id)).toEqual(["m-khichdi"]);
  }

  // Bengaluru at 01:00 IST (all kitchens close at 23:00 IST): honestly reports all city restaurants closed
  const bengaluru = await createUser({
    diet: "nonveg",
    allergens: [],
    city: "Bengaluru",
    budget: 1000,
  });
  const blrLate = await bengaluru.send("Order me a non vegetarian food");
  expect(blrLate.last.type).toBe("snapshot");
  if (blrLate.last.type === "snapshot") {
    expect(blrLate.last.snapshot.turns.at(-1)?.recommendations).toBeUndefined();
    expect(blrLate.last.snapshot.turns.at(-1)?.content).toMatch(
      /all listed restaurants in your city are closed right now/i,
    );
  }

  // Bengaluru at 19:00 IST (13:30 UTC): returns open non-veg dish
  await setIstClock("2026-12-25T13:30:00Z");
  const blrDay = await bengaluru.send("Order me a non vegetarian food");
  expect(blrDay.last.type).toBe("snapshot");
  if (blrDay.last.type === "snapshot") {
    const recs = blrDay.last.snapshot.turns.at(-1)?.recommendations ?? [];
    expect(recs.map((d) => d.id)).toEqual(["b-chicken"]);
  }

  // Mumbai at 02:30 IST (21:00 UTC): all kitchens closed -> honest closed-city message
  await setIstClock("2026-12-25T21:00:00Z");
  const mumbaiClosed = await mumbai.send("Show vegetarian dishes");
  expect(mumbaiClosed.last.type).toBe("snapshot");
  if (mumbaiClosed.last.type === "snapshot") {
    expect(
      mumbaiClosed.last.snapshot.turns.at(-1)?.recommendations,
    ).toBeUndefined();
    expect(mumbaiClosed.last.snapshot.turns.at(-1)?.content).toMatch(
      /all listed restaurants in your city are closed right now/i,
    );
  }
});
