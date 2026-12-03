"use server";

import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { del } from "@vercel/blob";
import { z } from "zod";
import { db } from "@/db";
import { clips } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { deleteOrphanTags, setClipTags } from "@/lib/tags";
import { CLIP_LIMIT, MAX_TEXT_CLIP_BYTES, detectClipType, isBlobUrl } from "@/lib/utils";

type Result = { ok: true } | { ok: false; error: string };

const uuid = z.string().uuid();
const FULL_MESSAGE = `Clipboard is full (${CLIP_LIMIT}/${CLIP_LIMIT}). Delete a clip to add a new one.`;

/** Inserts a clip (and optional tags) only if the cap hasn't been reached. Serialised with an advisory lock. */
async function insertWithCap(values: typeof clips.$inferInsert, tagNames: string[] = []): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(4242)`);
    const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(clips);
    if (count >= CLIP_LIMIT) return false;
    const [row] = await tx.insert(clips).values(values).returning({ id: clips.id });
    if (tagNames.length) await setClipTags(tx, row.id, tagNames);
    return true;
  });
}

export async function addTextClip(
  text: string,
  options?: { folderId?: string | null; tags?: string[] },
): Promise<Result> {
  await requireSession();
  const content = text.replace(/\s+$/, "");
  if (!content.trim()) return { ok: false, error: "Nothing to add." };
  if (new TextEncoder().encode(content).length > MAX_TEXT_CLIP_BYTES) {
    return { ok: false, error: "That text is too long (max 100 KB per clip)." };
  }
  const folderId = options?.folderId ? uuid.parse(options.folderId) : null;
  const tagList = z.array(z.string()).max(50).parse(options?.tags ?? []);
  const type = detectClipType(content);
  const inserted = await insertWithCap(
    { type, content: type === "link" ? content.trim() : content, folderId },
    tagList,
  );
  if (!inserted) return { ok: false, error: FULL_MESSAGE };
  revalidatePath("/");
  return { ok: true };
}

const imageSchema = z.object({
  blobUrl: z.string().url(),
  blobPathname: z.string().min(1).max(500),
  thumbUrl: z.string().url().nullable(),
  thumbPathname: z.string().max(500).nullable(),
  mimeType: z.string().regex(/^image\//).max(100),
  sizeBytes: z.number().int().nonnegative(),
  folderId: uuid.nullable().optional(),
  tags: z.array(z.string()).max(50).optional(),
});

export async function addImageClip(input: z.infer<typeof imageSchema>): Promise<Result> {
  await requireSession();
  const data = imageSchema.parse(input);
  if (!isBlobUrl(data.blobUrl) || (data.thumbUrl && !isBlobUrl(data.thumbUrl))) {
    return { ok: false, error: "Invalid image location." };
  }
  const inserted = await insertWithCap(
    {
      type: "image",
      blobUrl: data.blobUrl,
      blobPathname: data.blobPathname,
      thumbUrl: data.thumbUrl,
      thumbPathname: data.thumbPathname,
      mimeType: data.mimeType,
      sizeBytes: data.sizeBytes,
      folderId: data.folderId ?? null,
    },
    data.tags ?? [],
  );
  if (!inserted) {
    await del([data.blobUrl, ...(data.thumbUrl ? [data.thumbUrl] : [])]).catch(() => {});
    return { ok: false, error: FULL_MESSAGE };
  }
  revalidatePath("/");
  return { ok: true };
}

export async function updateClipMeta(
  id: string,
  folderId: string | null,
  tags: string[],
): Promise<Result> {
  await requireSession();
  const clipId = uuid.parse(id);
  const targetFolder = folderId ? uuid.parse(folderId) : null;
  const tagList = z.array(z.string()).max(50).parse(tags);

  await db.transaction(async (tx) => {
    await tx.update(clips).set({ folderId: targetFolder }).where(eq(clips.id, clipId));
    await setClipTags(tx, clipId, tagList);
    await deleteOrphanTags(tx);
  });
  revalidatePath("/");
  return { ok: true };
}

export async function moveClip(id: string, folderId: string | null): Promise<Result> {
  await requireSession();
  const clipId = uuid.parse(id);
  const targetFolder = folderId ? uuid.parse(folderId) : null;
  await db.update(clips).set({ folderId: targetFolder }).where(eq(clips.id, clipId));
  revalidatePath("/");
  return { ok: true };
}

export async function deleteClip(id: string): Promise<Result> {
  await requireSession();
  const clipId = uuid.parse(id);
  let deletedRow: typeof clips.$inferSelect | undefined;
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(clips).where(eq(clips.id, clipId)).returning();
    deletedRow = row;
    await deleteOrphanTags(tx);
  });
  if (deletedRow) {
    const urls = [deletedRow.blobUrl, deletedRow.thumbUrl].filter((u): u is string => !!u && isBlobUrl(u));
    if (urls.length) await del(urls).catch((e) => console.error("Blob delete failed", e));
  }
  revalidatePath("/");
  return { ok: true };
}

export async function setClipPinned(id: string, pinned: boolean): Promise<Result> {
  await requireSession();
  await db.update(clips).set({ pinned }).where(eq(clips.id, uuid.parse(id)));
  revalidatePath("/");
  return { ok: true };
}
