import {
  inputs,
  outputs,
  type Operation,
  type Input,
  type Output,
  type Code,
} from "@/lib/commerce";
import { menu, search } from "./catalog";
import { basket, change } from "./cart";
import { checkout, order } from "./orders";
import { read, reject, Rejection } from "./store";
export function failure(e: unknown): Code {
  return e instanceof Rejection ? e.code : "unavailable";
}

// Only transport adapters supply a validated principal. Never parse it from input.
export function execute<K extends Operation>(
  uid: string,
  op: K,
  raw: unknown,
): Promise<Output<K>>;
export async function execute(uid: string, op: Operation, raw: unknown) {
  function parse<T>(schema: {
    safeParse: (
      value: unknown,
    ) => { success: true; data: T } | { success: false };
  }) {
    const p = schema.safeParse(raw);
    if (!p.success) return reject("invalid_input");
    return p.data;
  }
  if (op === "track" || op === "cancel")
    return order(uid, parse(inputs[op]).orderId, op === "cancel");
  const s = await read(uid);
  switch (op) {
    case "search":
      return outputs.search.parse(search(s, parse(inputs.search)));
    case "menu":
      return outputs.menu.parse(menu(s, parse(inputs.menu)));
    case "view":
      parse(inputs.view);
      return basket(s);
    case "place":
      return checkout(uid, s, parse(inputs.place));
    case "preview":
      return checkout(uid, s, parse(inputs.preview));
    case "add":
    case "update":
    case "remove":
    case "substitute":
      return change(uid, s, op, parse<Input<typeof op>>(inputs[op]));
  }
}
