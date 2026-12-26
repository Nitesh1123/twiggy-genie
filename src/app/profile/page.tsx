import Link from "next/link";
import { signOut } from "@/features/auth/actions";
import { redirect } from "next/navigation";
import { currentAccount } from "@/server/auth/session";
import { profileSchema } from "@/lib/preferences";
import { showSamples } from "@/server/config";
import { Onboarding } from "@/features/profile/onboarding";
export const dynamic = "force-dynamic";
export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ logout?: string }>;
}) {
  const account = await currentAccount();
  if (!account) redirect("/login");
  const { data, error } = await account.client
    .from("profiles")
    .select("diet,allergens,city,address,budget_paise")
    .eq("user_id", account.userId)
    .maybeSingle();
  if (error)
    return (
      <main className="wrap login">
        <section className="panel grid gap-5">
          <h1>Profile unavailable</h1>
          <p role="alert">
            {error.code === "PGRST205"
              ? "The profile database hasn’t been set up yet."
              : "We couldn’t read your preferences. Please try again later."}
          </p>
          <form action={signOut}>
            <button className="primary">Sign out</button>
          </form>
        </section>
      </main>
    );
  const saved = data
    ? profileSchema.parse({
        diet: data.diet,
        allergens: data.allergens,
        city: data.city,
        address: data.address ?? "",
        budget: data.budget_paise / 100,
      })
    : undefined;
  return (
    <>
      {(await searchParams).logout && (
        <p role="alert">Sign-out failed. Please try again.</p>
      )}
      <nav className="wrap flex justify-end py-2" aria-label="Ordering">
        {saved ? (
          <Link className="primary" href="/order">
            Order with Genie
          </Link>
        ) : (
          <span>Save your preferences to start ordering.</span>
        )}
      </nav>
      <Onboarding account saved={saved} preview={showSamples} />
    </>
  );
}
