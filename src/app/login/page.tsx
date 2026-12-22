import Link from "next/link";
import { redirect } from "next/navigation";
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
  const recovery = failed ? (
    <aside
      role="status"
      className="wrap panel my-4"
      aria-label="Confirmation help"
    >
      {signedIn ? (
        <p>
          The link didn’t confirm a new account. Your existing session is still
          active. <Link href="/profile">Review your current profile</Link>.
        </p>
      ) : null}
      <p>
        A confirmation link works once. If it expired or was already used, sign
        in with the confirmed account or request a fresh link. For a sample
        account, use a new launcher in a separate private session. Do not share
        the link or launcher.
      </p>
    </aside>
  ) : null;
  if (signedIn) return recovery;
  return (
    <>
      {recovery}
      <AccountForm configured={!!browserAuth} failed={failed} />
    </>
  );
}
