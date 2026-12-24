import { rpc } from "@/server/commerce/store";
export const dynamic = "force-dynamic";

// A null principal is rejected before the limiter takes a lock or records traffic.
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  const abort = AbortSignal.timeout(6000);
  try {
    const [ready, admitted] = await Promise.all([
      rpc("eval_import_ready", {}, abort),
      rpc("commerce_limit", { uid: null, kind: "read", lease: null }, abort),
    ]);
    if (ready === true && admitted === false)
      return Response.json({ status: "ready" }, { headers });
  } catch {
    /* Fail closed. Provider details stay off the wire. */
  }
  console.warn(
    "Database readiness failed. Verify deployment_guards, RPC access and Data API schema cache.",
  );
  return Response.json({ status: "unavailable" }, { status: 503, headers });
}
