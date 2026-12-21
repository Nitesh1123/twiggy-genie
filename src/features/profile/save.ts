"use server";
import { currentAccount } from "@/server/auth/session";
import { paise, profileSchema } from "@/lib/preferences";
import { revalidatePath } from "next/cache";

export async function saveProfile(input: unknown) {
  const result = profileSchema.safeParse(input);
  if (!result.success) return "Check your preferences and try again.";
  const account = await currentAccount(true);
  if (!account) return "Sign in again to save your preferences.";
  const { budget, ...rest } = result.data;
  const { error } = await account.client
    .from("profiles")
    .upsert({ ...rest, user_id: account.userId, budget_paise: paise(budget) });
  if (error) return "Couldn’t save your profile. Try again later.";
  revalidatePath("/profile");
  return null;
}
