import { outputs, type Input } from "@/lib/commerce";
import { basket, guard } from "./cart";
import { tighten } from "./catalog";
import { reject, rpc, type State } from "./store";

export async function checkout(
  uid: string,
  s: State,
  f: Input<"preview" | "place">,
) {
  const preview = "revision" in f;
  if (preview && f.revision !== s.revision) reject("stale_cart");
  const rules = preview ? tighten(s.constraints, f) : s.constraints;
  if ((rules.allergens?.length ?? 0) > 32) reject("invalid_input");
  const cart = basket(s, s.lines, rules);
  if (preview && !cart.items.length) reject("empty_cart");
  // Additional preview restrictions were checked against these exact immutable
  // versions. Any subsequent catalog or profile edit requires a new preview.
  const result = await rpc("commerce_checkout", {
    uid,
    expected: guard(s, cart),
    credential: preview ? null : f.confirmationId,
    extra: !preview && f.extraApproved === true,
    blocked: cart.warnings[0] ?? null,
  });
  return preview
    ? outputs.preview.parse({ ...(result as object), cart })
    : outputs.place.parse(result);
}
export async function order(uid: string, oid: string, cancel: boolean) {
  return outputs.track.parse(
    await rpc("commerce_order", { uid, oid, cancel_requested: cancel }),
  );
}
