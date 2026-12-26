"use client";
import { useEffect, useRef, useState } from "react";
import { History, Plus, Trash2, X, MessageCircle } from "lucide-react";
import type { ChatSummary, HistoryCommand } from "@/lib/chat";

const time = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
const iconButton =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--ma-muted)] hover:bg-[var(--ma-paper)] hover:text-[var(--ma-ink)] disabled:opacity-50";
const primary =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-[var(--ma-primary)] px-3.5 text-sm font-semibold text-white hover:brightness-95 disabled:opacity-50";
const endpoint = "/api/chat/history";

export function ConversationMenu({
  active,
  disabled,
  change,
  onExpired,
}: {
  active?: string;
  disabled: boolean;
  change: (command: HistoryCommand) => Promise<void>;
  onExpired: () => void;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const [chats, setChats] = useState<ChatSummary[]>();
  const [error, setError] = useState(false);
  const [remove, setRemove] = useState<ChatSummary | "all">();
  const cancel = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (panel.current?.open) (remove ? cancel : close).current?.focus();
  }, [remove]);

  async function show() {
    if (!active || disabled) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setError(false);
    setChats(undefined);
    if (!panel.current?.open) panel.current?.showModal();
    try {
      const response = await fetch(endpoint, {
        cache: "no-store",
        headers: { "x-twiggy-thread": active },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (response.status === 401 || response.status === 404) {
        panel.current?.close();
        onExpired();
        return;
      }
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!controller.signal.aborted) setChats(data.chats);
    } catch {
      if (!controller.signal.aborted) setError(true);
    }
  }
  function run(command: HistoryCommand) {
    if (disabled) return;
    panel.current?.close();
    void change(command);
  }
  return (
    <>
      <button
        type="button"
        aria-label="Chat history"
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={show}
        className={
          iconButton + " sm:w-auto sm:gap-2 sm:px-3 sm:text-sm sm:font-semibold"
        }
      >
        <History size={19} aria-hidden="true" />
        <span className="hidden sm:inline">History</span>
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => run({ action: "new" })}
        className={primary}
      >
        <Plus aria-hidden="true" size={18} strokeWidth={2.5} />
        New Chat
      </button>
      <dialog
        ref={panel}
        aria-labelledby="history-title"
        onClose={() => {
          request.current?.abort();
          setRemove(undefined);
          setChats(undefined);
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) panel.current?.close();
        }}
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[min(24rem,94vw)] max-w-none bg-[#FFFDF9] text-[var(--ma-ink)] shadow-2xl backdrop:bg-[#26170E]/35"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--ma-border)] py-4 pr-3 pl-5">
            <h2
              id="history-title"
              className="font-[family-name:var(--ma-display)] text-2xl font-semibold"
            >
              {remove
                ? remove === "all"
                  ? "Clear all chats?"
                  : "Delete chat?"
                : "Chat history"}
            </h2>
            <button
              type="button"
              aria-label="Close history"
              ref={close}
              onClick={() => panel.current?.close()}
              className={iconButton}
            >
              <X size={20} />
            </button>
          </div>
          {remove ? (
            <div className="space-y-5 p-5">
              <p className="text-sm leading-6 break-words">
                {remove === "all" ? (
                  "All your conversations will be permanently deleted."
                ) : (
                  <>“{remove.title}” will be permanently deleted.</>
                )}{" "}
                Your cart, orders and preferences will stay. This cannot be
                undone.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  ref={cancel}
                  className="min-h-11 rounded-full border border-[var(--ma-border)] px-5 text-sm font-semibold"
                  onClick={() => setRemove(undefined)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="min-h-11 rounded-full bg-[#B42318] px-5 text-sm font-semibold text-white"
                  disabled={disabled}
                  onClick={() =>
                    run(
                      remove === "all"
                        ? { action: "clear", confirmed: true }
                        : { action: "delete", id: remove.id, confirmed: true },
                    )
                  }
                >
                  {remove === "all" ? "Clear all chats" : "Delete chat"}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="px-5 pt-4 pb-2">
                <button
                  type="button"
                  className={primary + " w-full"}
                  disabled={disabled}
                  onClick={() => run({ action: "new" })}
                >
                  <Plus size={18} />
                  New Chat
                </button>
                <p className="mt-3 text-xs leading-5 text-[var(--ma-muted)]">
                  Your cart stays with you. Switching chats closes any checkout
                  preview.
                </p>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2">
                {error ? (
                  <p role="alert" className="p-3 text-sm">
                    Couldn’t load chats.{" "}
                    <button
                      type="button"
                      className="min-h-11 font-semibold underline"
                      onClick={show}
                    >
                      Try again
                    </button>
                  </p>
                ) : !chats ? (
                  <p role="status" className="p-3 text-sm">
                    Loading chats…
                  </p>
                ) : chats.length === 0 ? (
                  <p className="p-3 text-sm text-[var(--ma-muted)]">
                    Your chats will appear here after your first message.
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {chats.map((chat) => (
                      <li
                        key={chat.id}
                        className={`flex items-center gap-1 rounded-2xl pr-1 ${chat.id === active ? "bg-[var(--ma-tint)]" : "hover:bg-[var(--ma-paper)]"}`}
                      >
                        <button
                          type="button"
                          disabled={disabled}
                          aria-current={chat.id === active ? "true" : undefined}
                          className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-3 py-3 text-left"
                          onClick={() =>
                            chat.id === active
                              ? panel.current?.close()
                              : run({ action: "open", id: chat.id })
                          }
                        >
                          <MessageCircle
                            size={17}
                            className="shrink-0 text-[var(--ma-primary)]"
                            aria-hidden="true"
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold">
                              {chat.title}
                            </span>
                            <time
                              dateTime={chat.updatedAt}
                              className="block text-xs text-[var(--ma-muted)]"
                            >
                              {time.format(new Date(chat.updatedAt))} IST
                            </time>
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={disabled}
                          className={iconButton}
                          aria-label={"Delete " + chat.title}
                          onClick={() => setRemove(chat)}
                        >
                          <Trash2 size={17} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {!!chats?.length && (
                <div className="border-t border-[var(--ma-border)] p-3">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => setRemove("all")}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold text-[#B42318] hover:bg-red-50"
                  >
                    <Trash2 size={16} />
                    Clear all chats
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
