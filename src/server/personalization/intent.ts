import type { MemoryAction } from "@/lib/chat";
import { normalize } from "@/lib/preferences";

// Deliberately narrow. Never interpret a compound request as approval or a cart edit.
export function memoryRequest(message: string): MemoryAction | undefined {
  const q = normalize(message)
    .replace(/[.!?]+$/, "")
    .replace(/^please /, "")
    .replace(/ please$/, "")
    .trim();
  if (
    /^(?:(?:order|show|repeat|get|what is|what's|can i get) )?my usual(?: order)?$|^mera usual (?:order )?kya hai$/.test(
      q,
    )
  )
    return { type: "memory", target: "usual" };
  if (
    /^(?:what did i (?:order|get|have) last time|(?:show|repeat|reorder) my last (?:order|meal)|same as last time|last time wala)$/.test(
      q,
    )
  )
    return { type: "memory", target: "last" };
  if (/^(?:can i (?:get|have) )?(?:order )?(?:that|it|this) again$/.test(q))
    return { type: "memory", target: "again" };
  if (
    /^kal (?:wala|waala|wali)(?: order)?(?: phir se| fir se)?(?: dikhao| do| dikha do)?$/.test(
      q,
    )
  )
    return { type: "memory", target: "yesterday" };
  if (
    /^(?:suggest|show|find|recommend)(?: me)? something similar(?: to (?:that|my last order))?$/.test(
      q,
    )
  )
    return { type: "memory", target: "similar" };
  if (
    /^(?:what (?:should|can) i (?:eat|order)(?: (?:right )?now)?|(?:show|suggest)(?: me)? (?:a meal|something to eat) (?:right )?now)$/.test(
      q,
    )
  )
    return { type: "memory", target: "meal" };
}
