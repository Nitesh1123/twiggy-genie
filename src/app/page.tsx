import { redirect } from "next/navigation";
import { currentAccount } from "@/server/auth/session";
import { PublicLanding } from "@/components/landing";

export const dynamic = "force-dynamic";

export default async function Home() {
  // Ordering already checks for a saved profile and sends new users to /profile.
  if (await currentAccount()) redirect("/order");
  return <PublicLanding startHref="/login" preferencesHref="/preferences" />;
}
