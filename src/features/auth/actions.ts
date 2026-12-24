"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { sessionClient } from "@/server/auth/session";

export async function confirmEmail(hash: string) {
  const client = await sessionClient(true);
  if (
    client &&
    typeof hash === "string" &&
    hash.length > 0 &&
    hash.length <= 512
  ) {
    const { error } = await client.auth.verifyOtp({
      token_hash: hash,
      type: "email",
    });
    if (!error) redirect("/profile");
  }
  redirect("/login?confirmation=failed");
}

export async function authenticate(previous: string, form: FormData) {
  const mode = form.get("mode");
  if (mode !== "signup" && mode !== "login" && mode !== null)
    return "Choose sign in or create an account.";
  const result = z
    .object({
      email: z.email().max(254),
      password: z
        .string()
        .min(mode === "signup" ? 8 : 1)
        .max(256),
    })
    .safeParse({ email: form.get("email"), password: form.get("password") });
  if (!result.success)
    return "Enter a valid email and password. New passwords need at least 8 characters.";
  const client = await sessionClient(true);
  if (!client)
    return "Account access is unavailable until Supabase is connected.";
  if (mode === "signup") {
    const { data, error } = await client.auth.signUp(result.data);
    if (error?.code === "email_address_invalid")
      return "Use an email address that can receive a confirmation link.";
    if (error?.code === "over_email_send_rate_limit")
      return "Too many confirmation emails requested. Please wait before trying again.";
    if (error)
      return "Couldn’t create an account. Check the details or try again later.";
    if (!data.session)
      return "Check your inbox for a confirmation link, then sign in.";
  } else {
    const { error } = await client.auth.signInWithPassword(result.data);
    if (error)
      return "Sign-in failed. Check your email, password and email confirmation.";
  }
  redirect(mode === "login" ? "/order" : "/profile");
}
export async function signOut() {
  const client = await sessionClient(true);
  if (client) {
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) redirect("/profile?logout=failed");
  }
  redirect("/");
}
