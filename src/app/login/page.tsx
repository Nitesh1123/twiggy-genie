import { redirect } from "next/navigation";
import { currentAccount } from "@/server/auth/session";
import { browserAuth } from "@/server/config";
import { AccountForm } from "@/features/auth/account-form";
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ confirmation?: string }>;
}) {
  if (await currentAccount()) redirect("/profile");
  return (
    <AccountForm
      configured={!!browserAuth}
      failed={!!(await searchParams).confirmation}
    />
  );
}
