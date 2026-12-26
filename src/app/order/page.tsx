import { redirect } from "next/navigation";
import { currentAccount } from "@/server/auth/session";
import { workspaceScope } from "@/server/auth/workspace";
import { dietSchema } from "@/lib/preferences";
import { Workspace } from "./workspace";

export const dynamic = "force-dynamic";
export default async function OrderPage() {
  const user = await currentAccount();
  if (!user) redirect("/login");
  const { data, error } = await user.client
    .from("profiles")
    .select("city,diet,allergens,budget_paise,address")
    .eq("user_id", user.userId)
    .maybeSingle();
  if (error) throw Error("Could not load preferences");
  if (!data) redirect("/profile");
  const scope = workspaceScope(user.userId);
  return (
    <Workspace
      key={scope}
      scope={scope}
      preferences={{
        city: data.city,
        address: data.address ?? undefined,
        diet: dietSchema.parse(data.diet),
        allergens: data.allergens,
        budgetRupees: data.budget_paise / 100,
        accountMode: "account",
      }}
    />
  );
}
