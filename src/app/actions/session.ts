"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { changePassword, logoutCurrent, logoutOthers, requireSession, touchSession } from "@/lib/auth";

type Result = { ok: true; message?: string } | { ok: false; error: string };

export async function keepAliveAction() {
  return touchSession();
}

export async function logoutAction() {
  await logoutCurrent();
  redirect("/login");
}

export async function logoutOthersAction(): Promise<Result> {
  const session = await requireSession();
  await logoutOthers(session);
  revalidatePath("/settings");
  return { ok: true, message: "All other devices have been signed out." };
}

export async function changePasswordAction(_prev: Result | null, formData: FormData): Promise<Result> {
  const session = await requireSession();
  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (next !== confirm) return { ok: false, error: "The new passwords don't match." };
  const result = await changePassword(session, current, next);
  if (!result.ok) return result;
  revalidatePath("/settings");
  return { ok: true, message: "Password changed. Other devices have been signed out." };
}
