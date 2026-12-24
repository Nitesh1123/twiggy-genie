import { useCallback, useEffect, useRef, useState } from "react";
import type {
  PersonalizationContext,
  WorkspaceBanner,
} from "@/components/ordering/types";
import type { Snapshot } from "@/lib/chat";

const url = "/api/ordering/personalization";
export function usePersonalization(
  view: Snapshot | undefined,
  notify: (banner: WorkspaceBanner) => void,
) {
  const [data, setData] = useState<{
    thread: string;
    context: PersonalizationContext;
  }>();
  const [saving, setSaving] = useState(false);
  const read = useRef<AbortController | null>(null);
  const thread = view?.conversationId;
  const refresh = useCallback(async () => {
    if (!thread) return;
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    try {
      const res = await fetch(url, {
        cache: "no-store",
        headers: { "x-twiggy-thread": thread },
        signal: controller.signal,
      });
      if (!res.ok) throw Error();
      const context = await res.json();
      if (!controller.signal.aborted) setData({ thread, context });
    } catch {
      // This panel is optional. Do not retain an old account's data on failure.
      if (!controller.signal.aborted) setData(undefined);
    }
  }, [thread]);
  useEffect(() => {
    if (!view || saving) return;
    const timer = setTimeout(() => void refresh(), 0);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    const interval = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 60000);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      read.current?.abort();
    };
  }, [view, saving, refresh]);
  async function toggle(enabled: boolean) {
    if (!thread || saving) return;
    setSaving(true);
    read.current?.abort();
    setData(undefined);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-twiggy-thread": thread,
        },
        body: JSON.stringify({ enabled }),
      });
      if (!response.ok || (await response.json()).enabled !== enabled)
        throw Error();
    } catch {
      notify({
        kind: "warning",
        title: "Check your order memory setting",
        message:
          "The change could not be confirmed. Reload to check before trying again.",
      });
    } finally {
      setSaving(false);
    }
  }
  return {
    personalization: data && data.thread === thread ? data.context : undefined,
    toggle,
    saving,
  };
}
