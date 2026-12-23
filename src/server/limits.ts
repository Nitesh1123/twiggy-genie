import "server-only";
import { rpc } from "./commerce/store";

type Lane = "read" | "write" | "chat" | "mcp" | "stream";

// Never use caller headers or request IDs as quota identities. A missing or
// malformed RPC result is an outage, never permission to continue.
export async function limit(
  uid: string,
  kind: Lane,
  lease: string | null = null,
) {
  const ok = await rpc("commerce_limit", { uid, kind, lease });
  if (ok === true) return null;
  if (ok !== false) throw Error("Limit unavailable");
  return rateLimited();
}
export function rateLimited() {
  return Response.json(
    { error: { code: "rate_limit" } },
    {
      status: 429,
      headers: { "Cache-Control": "private, no-store", "Retry-After": "60" },
    },
  );
}
export async function releaseStream(uid: string, lease: string) {
  // A failed cleanup or lost process also expires at the database lease deadline.
  await rpc("commerce_release", { uid, lease }).catch(() => {});
}
