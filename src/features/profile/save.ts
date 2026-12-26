"use server";
import { currentAccount } from "@/server/auth/session";
import { paise, profileSchema } from "@/lib/preferences";
import {
  clearStaleThreadBudget,
  saveCustomerProfile,
} from "@/server/commerce/store";
import { revalidatePath } from "next/cache";

export async function saveProfile(input: unknown) {
  const result = profileSchema.safeParse(input);
  if (!result.success) return "Check your preferences and try again.";
  const account = await currentAccount(true);
  if (!account) return "Sign in again to save your preferences.";
  const { budget, address: rawAddress, ...rest } = result.data;
  const budgetPaise = paise(budget);
  const address = rawAddress || null;
  const table = account.client.from("profiles");
  let prior: { budget_paise?: number } | null = null;
  if (typeof table.select === "function") {
    const { data, error: priorError } = await table
      .select("budget_paise")
      .eq("user_id", account.userId)
      .maybeSingle();
    // Fail closed if the authenticated session cannot pass RLS before writing.
    if (priorError) return "Couldn’t save your profile. Try again later.";
    prior = data;
  }
  if (address === null) {
    try {
      await saveCustomerProfile(account.userId, {
        ...rest,
        address: null,
        budget_paise: budgetPaise,
      });
    } catch {
      return "Couldn’t save your profile. Try again later.";
    }
  } else {
    const { error } = await account.client.from("profiles").upsert({
      ...rest,
      address,
      user_id: account.userId,
      budget_paise: budgetPaise,
    });
    if (error) return "Couldn’t save your profile. Try again later.";
  }
  if (prior?.budget_paise !== undefined && prior.budget_paise !== budgetPaise)
    await clearStaleThreadBudget(account.userId).catch(() => {});
  revalidatePath("/profile");
  revalidatePath("/order");
  return null;
}
