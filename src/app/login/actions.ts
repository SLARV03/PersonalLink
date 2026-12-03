"use server";

import { redirect } from "next/navigation";
import { attemptLogin } from "@/lib/auth";

export type LoginState = { error?: string };

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const password = String(formData.get("password") ?? "");
  const remember = formData.get("remember") === "on";
  if (!password) return { error: "Enter your password." };

  const result = await attemptLogin(password, remember);
  if (!result.ok) return { error: result.error };
  redirect("/");
}
