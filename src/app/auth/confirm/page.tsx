"use client";
import { useTransition } from "react";
import { confirmEmail } from "@/features/auth/actions";
export default function Confirm() {
  const [pending, start] = useTransition();
  function confirm() {
    // A URL fragment never reaches the HTTP access log. Exchange it only on explicit interaction.
    const hash =
      new URLSearchParams(window.location.hash.slice(1)).get("token_hash") ??
      "";
    window.history.replaceState(null, "", "/auth/confirm");
    start(() => confirmEmail(hash));
  }
  return (
    <main className="wrap login">
      <section className="panel grid gap-6">
        <h1>Confirm your email</h1>
        <button className="primary" disabled={pending} onClick={confirm}>
          {pending ? "Confirming…" : "Confirm and sign in"}
        </button>
      </section>
    </main>
  );
}
