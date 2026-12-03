"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { importBackup, type ImportSummary } from "@/lib/backup";

export type ImportState = { ok: true; summary: ImportSummary } | { ok: false; error: string } | null;

export async function importAction(_prev: ImportState, formData: FormData): Promise<ImportState> {
  await requireSession();
  const file = formData.get("file");
  const mode = formData.get("mode") === "replace" ? "replace" : "merge";
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a backup file first." };

  let json: unknown;
  try {
    json = JSON.parse(await file.text());
  } catch {
    return { ok: false, error: "That file isn't valid JSON." };
  }

  try {
    const summary = await importBackup(json, mode);
    revalidatePath("/", "layout");
    return { ok: true, summary };
  } catch (e) {
    if (e instanceof z.ZodError) {
      return { ok: false, error: "That doesn't look like a PersonalLink backup file." };
    }
    console.error(e);
    return { ok: false, error: "Import failed. Nothing was changed." };
  }
}
