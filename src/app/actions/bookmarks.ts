"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { del } from "@vercel/blob";
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";
import { z } from "zod";
import { db } from "@/db";
import { bookmarks, clips, folders } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { isBlobUrl, normalizeUrl } from "@/lib/utils";
import { deleteOrphanTags, setBookmarkTags } from "@/lib/tags";

type Result = { ok: true } | { ok: false; error: string };
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const uuid = z.string().uuid();
const C = (col: unknown) => sql`${col} collate "C"`;

function folderCond(folderId: string | null) {
  return folderId ? eq(bookmarks.folderId, folderId) : isNull(bookmarks.folderId);
}

async function lastBookmarkPosition(tx: Tx | typeof db, folderId: string | null) {
  const [row] = await tx
    .select({ position: bookmarks.position })
    .from(bookmarks)
    .where(folderCond(folderId))
    .orderBy(sql`${C(bookmarks.position)} desc`)
    .limit(1);
  return row?.position ?? null;
}

/**
 * Gives `movedId` a position that places it according to `orderedIds`.
 * Normally only the moved row changes; if neighbouring keys are unusable, the whole list is renumbered.
 */
async function applyOrder(
  tx: Tx,
  table: typeof bookmarks | typeof folders,
  orderedIds: string[],
  movedId: string,
) {
  const rows = await tx
    .select({ id: table.id, position: table.position })
    .from(table)
    .where(inArray(table.id, orderedIds));
  const pos = new Map(rows.map((r) => [r.id, r.position]));
  const ids = orderedIds.filter((id) => pos.has(id));
  const idx = ids.indexOf(movedId);
  if (idx === -1) return;

  const prev = idx > 0 ? pos.get(ids[idx - 1])! : null;
  const next = idx < ids.length - 1 ? pos.get(ids[idx + 1])! : null;
  try {
    const key = generateKeyBetween(prev, next);
    await tx.update(table).set({ position: key }).where(eq(table.id, movedId));
  } catch {
    const keys = generateNKeysBetween(null, null, ids.length);
    for (let i = 0; i < ids.length; i++) {
      await tx.update(table).set({ position: keys[i] }).where(eq(table.id, ids[i]));
    }
  }
}

const bookmarkSchema = z.object({
  id: uuid.optional(),
  url: z.string().min(1).max(4000),
  title: z.string().max(500),
  note: z.string().max(5000),
  folderId: uuid.nullable(),
  tags: z.array(z.string()).max(50),
});

export async function saveBookmark(input: z.infer<typeof bookmarkSchema>): Promise<Result> {
  await requireSession();
  const data = bookmarkSchema.parse(input);
  const url = normalizeUrl(data.url);
  if (!url) return { ok: false, error: "Please enter a valid http(s) link." };
  const title = data.title.trim() || new URL(url).hostname.replace(/^www\./, "");

  await db.transaction(async (tx) => {
    let id = data.id;
    if (id) {
      const [existing] = await tx.select().from(bookmarks).where(eq(bookmarks.id, id));
      if (!existing) throw new Error("Bookmark not found.");
      const moved = existing.folderId !== data.folderId;
      await tx
        .update(bookmarks)
        .set({
          url,
          title,
          note: data.note.trim(),
          folderId: data.folderId,
          updatedAt: new Date(),
          ...(moved ? { position: generateKeyBetween(await lastBookmarkPosition(tx, data.folderId), null) } : {}),
        })
        .where(eq(bookmarks.id, id));
    } else {
      const position = generateKeyBetween(await lastBookmarkPosition(tx, data.folderId), null);
      const [row] = await tx
        .insert(bookmarks)
        .values({ url, title, note: data.note.trim(), folderId: data.folderId, position })
        .returning({ id: bookmarks.id });
      id = row.id;
    }
    await setBookmarkTags(tx, id, data.tags);
    await deleteOrphanTags(tx);
  });

  revalidatePath("/");
  return { ok: true };
}

export async function deleteBookmark(id: string): Promise<Result> {
  await requireSession();
  await db.transaction(async (tx) => {
    await tx.delete(bookmarks).where(eq(bookmarks.id, uuid.parse(id)));
    await deleteOrphanTags(tx);
  });
  revalidatePath("/");
  return { ok: true };
}

/** Reorder within a folder (orderedIds = new order of that folder), or move to another folder's end. */
export async function moveBookmark(
  id: string,
  folderId: string | null,
  orderedIds: string[] | null,
): Promise<Result> {
  await requireSession();
  uuid.parse(id);
  if (folderId) uuid.parse(folderId);
  const order = orderedIds ? z.array(uuid).max(5000).parse(orderedIds) : null;

  await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(bookmarks).where(eq(bookmarks.id, id));
    if (!existing) return;
    if (existing.folderId !== folderId || !order) {
      const position = generateKeyBetween(await lastBookmarkPosition(tx, folderId), null);
      await tx.update(bookmarks).set({ folderId, position, updatedAt: new Date() }).where(eq(bookmarks.id, id));
    }
    if (order) await applyOrder(tx, bookmarks, order, id);
  });

  revalidatePath("/");
  return { ok: true };
}

const folderName = z.string().trim().min(1, "Folder name can't be empty.").max(100);

export async function createFolder(name: string): Promise<Result & { id?: string }> {
  await requireSession();
  const parsed = folderName.safeParse(name);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const [last] = await db
    .select({ position: folders.position })
    .from(folders)
    .orderBy(sql`${C(folders.position)} desc`)
    .limit(1);
  const [row] = await db
    .insert(folders)
    .values({ name: parsed.data, position: generateKeyBetween(last?.position ?? null, null) })
    .returning({ id: folders.id });
  revalidatePath("/");
  return { ok: true, id: row.id };
}

export async function renameFolder(id: string, name: string): Promise<Result> {
  await requireSession();
  const parsed = folderName.safeParse(name);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  await db.update(folders).set({ name: parsed.data }).where(eq(folders.id, uuid.parse(id)));
  revalidatePath("/");
  return { ok: true };
}

/** mode "keep" moves the folder's bookmarks & clips to Unsorted; "delete" removes them too. */
export async function deleteFolder(id: string, mode: "keep" | "delete"): Promise<Result> {
  await requireSession();
  uuid.parse(id);
  const blobsToDelete: string[] = [];

  await db.transaction(async (tx) => {
    if (mode === "delete") {
      const removedClips = await tx.delete(clips).where(eq(clips.folderId, id)).returning();
      for (const c of removedClips) {
        for (const u of [c.blobUrl, c.thumbUrl]) if (u && isBlobUrl(u)) blobsToDelete.push(u);
      }
      await tx.delete(bookmarks).where(eq(bookmarks.folderId, id));
    } else {
      await tx.update(clips).set({ folderId: null }).where(eq(clips.folderId, id));
      const moving = await tx
        .select({ id: bookmarks.id })
        .from(bookmarks)
        .where(eq(bookmarks.folderId, id))
        .orderBy(C(bookmarks.position));
      if (moving.length) {
        const keys = generateNKeysBetween(await lastBookmarkPosition(tx, null), null, moving.length);
        for (let i = 0; i < moving.length; i++) {
          await tx
            .update(bookmarks)
            .set({ folderId: null, position: keys[i] })
            .where(and(eq(bookmarks.id, moving[i].id)));
        }
      }
    }
    await tx.delete(folders).where(eq(folders.id, id));
    await deleteOrphanTags(tx);
  });

  if (blobsToDelete.length) await del(blobsToDelete).catch((e) => console.error("Blob cleanup failed", e));
  revalidatePath("/");
  return { ok: true };
}

export async function moveFolder(id: string, orderedIds: string[]): Promise<Result> {
  await requireSession();
  const order = z.array(uuid).max(1000).parse(orderedIds);
  await db.transaction((tx) => applyOrder(tx, folders, order, uuid.parse(id)));
  revalidatePath("/");
  return { ok: true };
}
