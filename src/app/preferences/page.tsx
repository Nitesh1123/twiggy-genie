import { redirect } from "next/navigation";
import { currentAccount } from "@/server/auth/session";
import { showSamples } from "@/server/config";
import { Onboarding } from "@/features/profile/onboarding";
export const dynamic = "force-dynamic";
export default async function GuestPreferences() {
  if (await currentAccount()) redirect("/profile");
  return <Onboarding account={false} preview={showSamples} />;
}
