import { currentAccount } from "@/server/auth/session";
import { resolvePrincipal } from "@/server/auth/principal";
import type { Code, Operation } from "@/lib/commerce";
import { execute, failure } from "./service";
import { reject } from "./store";
import { limit } from "../limits";

// Next can normalize a loopback IP to localhost in Request.url. Match the actual
// Host for loopback. Require the configured public origin behind a reverse proxy.
export function allowedOrigin(request: Request) {
  const source = request.headers.get("origin");
  if (source === null) return true;
  const publicOrigin = process.env.TWIGGY_PUBLIC_ORIGIN;
  if (publicOrigin)
    return (
      source === publicOrigin &&
      URL.parse(publicOrigin)?.protocol === "https:" &&
      URL.parse(publicOrigin)?.origin === publicOrigin
    );
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (
    host &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host)
  )
    return source === url.protocol + "//" + host;
  return source === url.origin && (!host || host === url.host);
}
const routes: [string, string, Operation][] = [
  ["GET", "restaurants", "search"],
  ["GET", "restaurants/:restaurantId/menu", "menu"],
  ["GET", "cart", "view"],
  ["POST", "cart/items", "add"],
  ["PATCH", "cart/items/:itemId", "update"],
  ["DELETE", "cart/items/:itemId", "remove"],
  ["POST", "cart/substitute", "substitute"],
  ["POST", "orders/preview", "preview"],
  ["POST", "orders", "place"],
  ["GET", "orders/:orderId", "track"],
  ["POST", "orders/:orderId/cancel", "cancel"],
];
function route(method: string, path: string) {
  const parts = path
    .replace(/^\/api\//, "")
    .replace(/\/$/, "")
    .split("/");
  for (const [verb, pattern, op] of routes) {
    const names = pattern.split("/");
    if (verb !== method || parts.length !== names.length) continue;
    const params: Record<string, string> = {};
    if (
      names.every((name, i) => {
        if (!name.startsWith(":")) return name === parts[i];
        try {
          params[name.slice(1)] = decodeURIComponent(parts[i]);
          return true;
        } catch {
          return false;
        }
      })
    )
      return { params, op };
  }
  return reject("not_found");
}
function query(q: URLSearchParams) {
  const f: Record<string, unknown> = Object.create(null);
  for (const key of new Set(q.keys())) {
    const values = q.getAll(key);
    if (key === "allergens") {
      f[key] = values;
      continue;
    }
    if (values.length !== 1 || key === "destination") reject("invalid_input");
    const v = values[0];
    if (
      [
        "minRating",
        "latitude",
        "longitude",
        "maxPricePaise",
        "budgetPaise",
      ].includes(key)
    ) {
      if (!/^-?\d+(\.\d+)?$/.test(v)) reject("invalid_input");
      f[key] = Number(v);
    } else if (["eligibleOnly", "openOnly"].includes(key)) {
      if (!["true", "false"].includes(v)) reject("invalid_input");
      f[key] = v === "true";
    } else f[key] = v;
  }
  const { latitude, longitude, ...rest } = f;
  return latitude !== undefined || longitude !== undefined
    ? { ...rest, destination: { latitude, longitude } }
    : rest;
}
export async function jsonBody(request: Request, limit = 16384) {
  const reader = request.body?.getReader();
  if (
    !reader ||
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
      "application/json"
  )
    return reject("invalid_input");
  const bytes = new Uint8Array(limit);
  let offset = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    if (offset + chunk.value.length > limit) {
      await reader.cancel();
      return reject("invalid_input");
    }
    bytes.set(chunk.value, offset);
    offset += chunk.value.length;
  }
  try {
    const value = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(
        bytes.subarray(0, offset),
      ),
    );
    if (value && typeof value === "object" && !Array.isArray(value))
      return value as Record<string, unknown>;
  } catch {
    /* Treat malformed user data as invalid. */
  }
  return reject("invalid_input");
}
const statuses: Partial<Record<Code, number>> = {
  invalid_input: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  unavailable: 503,
};
const headers = { "Cache-Control": "private, no-store" };
export async function handle(request: Request) {
  try {
    const url = new URL(request.url);
    const { op, params } = route(request.method, url.pathname);
    if (!allowedOrigin(request)) reject("forbidden");
    const authorization = request.headers.get("authorization");
    const principal =
      authorization !== null
        ? await resolvePrincipal({ via: "bearer", authorization })
        : await currentAccount();
    if (!principal) return reject("unauthorized");
    const get = request.method === "GET";
    const denied = await limit(principal.userId, get ? "read" : "write");
    if (denied) return denied;
    if (!get && url.search) reject("invalid_input");
    const body = get ? query(url.searchParams) : await jsonBody(request);
    // A single-line HTTP DELETE cannot be promoted to a whole-cart operation.
    if (op === "remove" && Object.hasOwn(body, "clearAll"))
      reject("invalid_input");
    if (Object.keys(params).some((key) => Object.hasOwn(body, key)))
      reject("invalid_input");
    return Response.json(
      await execute(principal.userId, op, { ...body, ...params }),
      { headers },
    );
  } catch (e) {
    const code = failure(e);
    return Response.json(
      { error: { code } },
      { headers, status: statuses[code] ?? 409 },
    );
  }
}
