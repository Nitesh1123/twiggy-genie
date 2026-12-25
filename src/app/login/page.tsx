import Link from "next/link";
import { redirect } from "next/navigation";
import { TwiggyWordmark } from "@/components/brand/twiggy-brand";
import { currentAccount } from "@/server/auth/session";
import { browserAuth } from "@/server/config";
import { AccountForm } from "@/features/auth/account-form";
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ confirmation?: string }>;
}) {
  const failed = (await searchParams).confirmation === "failed";
  const signedIn = !!(await currentAccount());
  if (signedIn && !failed) redirect("/profile");
  if (signedIn)
    return (
      <div className="min-h-dvh bg-[var(--ma-paper)]">
        <header className="border-b border-[var(--ma-border)] bg-[#FFFDF9]">
          <div className="wrap flex min-h-[72px] items-center">
            <TwiggyWordmark href="/" size="md" />
          </div>
        </header>
        <main className="wrap login">
          <section
            role="status"
            aria-label="Confirmation help"
            className="panel grid gap-3"
          >
            <h1>Already signed in</h1>
            <p className="text-sm text-[var(--ma-muted)]">
              The link didn’t confirm a new account. Your existing session is
              still active.{" "}
              <Link href="/profile">Review your current profile</Link>.
            </p>
          </section>
        </main>
      </div>
    );
  return <AccountForm configured={!!browserAuth} failed={failed} />;
}
