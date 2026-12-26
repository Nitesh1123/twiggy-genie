import "server-only";
import { createHash } from "node:crypto";

// A page freshness precondition only. Authentication always comes from the session.
export function workspaceScope(userId: string) {
  return createHash("sha256")
    .update("order:" + userId)
    .digest("hex");
}
