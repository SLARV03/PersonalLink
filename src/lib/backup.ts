import "server-only";
import { desc, sql } from "drizzle-orm";
import { z } from "zod";
import { generateNKeysBetween } from "fractional-indexing";
import { del } from "@vercel/blob";
import { db } from "@/db";
import { bookmarks, clips, folders } from "@/db/schema";
import { CLIP_LIMIT, MAX_TEXT_CLIP_BYTES, isBlobUrl, normalizeUrl } from "@/lib/utils";
import { deleteOrphanTags, setBookmarkTags } from "@/lib/tags";

export const BACKUP_VERSION = 1;

export async function buildExport() {
  const [folderRows, bookmarkRows, clipRows] = await Promise.all([
    db.select().from(folders).orderBy(sql`${folders.position} collate "C"`),
    db
      .select({
        id: bookmarks.id,
        folderId: bookmarks.folderId,
        url: bookmarks.url,
        title: bookmarks.title,
        note: bookmarks.note,
        createdAt: bookmarks.createdAt,
        tags: sql<string[]>`coalesce((
          select array_agg(t.name order by lower(t.name))
          from bookmark_tags bt join tags t on t.id = bt.tag_id
          where bt.bookmark_id = ${bookmarks.id}
        ), '{}')`,
      })
      .from(bookmarks)
      .orderBy(sql`${bookmarks.folderId} nulls last`, sql`${bookmarks.position} collate "C"`),
    db.select().from(clips).orderBy(desc(clips.createdAt)),
  ]);

  return {
    app: "personallink",
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    folders: folderRows.map((f) => ({ id: f.id, name: f.name })),
    bookmarks: bookmarkRows.map((b) => ({
      folderId: b.folderId,
      url: b.url,
      title: b.title,
      note: b.note,
      tags: b.tags ?? [],
      createdAt: b.createdAt.toISOString(),
    })),
    clips: clipRows.map((c) => ({
      type: c.type,
      content: c.content,
      blobUrl: c.blobUrl,
      blobPathname: c.blobPathname,
      thumbUrl: c.thumbUrl,
      thumbPathname: c.thumbPathname,
      mimeType: c.mimeType,
      sizeBytes: c.sizeBytes,
      pinned: c.pinned,
      createdAt: c.createdAt.toISOString(),
    })),
  };
}

const backupSchema = z.object({
  app: z.literal("personallink"),
  version: z.number().int().max(BACKUP_VERSION),
  folders: z.array(z.object({ id: z.string(), name: z.string().min(1).max(100) })).max(1000),
  bookmarks: z
    .array(
      z.object({
        folderId: z.string().nullable(),
        url: z.string().max(4000),
        title: z.string().max(500),
        note: z.string().max(5000).default(""),
        tags: z.array(z.string()).max(50).default([]),
        createdAt: z.string().optional(),
      }),
    )
    .max(20000),
  clips: z
    .array(
      z.object({
        type: z.enum(["text", "link", "image"]),
        content: z.string().nullable(),
        blobUrl: z.string().nullable(),
        blobPathname: z.string().nullable(),
        thumbUrl: z.string().nullable(),
        thumbPathname: z.string().nullable(),
        mimeType: z.string().nullable(),
        sizeBytes: z.number().int().nullable(),
        pinned: z.boolean(),
        createdAt: z.string().optional(),
      }),
    )
    .max(1000),
});

export type ImportSummary = {
  folders: number;
  bookmarks: number;
  clips: number;
  skippedBookmarks: number;
  skippedClips: number;
};

function parseDate(s?: string) {
  const d = s ? new Date(s) : new Date();
  return isNaN(d.getTime()) ? new Date() : d;
}

export async function importBackup(raw: unknown, mode: "merge" | "replace"): Promise<ImportSummary> {
  const data = backupSchema.parse(raw);
  const summary: ImportSummary = { folders: 0, bookmarks: 0, clips: 0, skippedBookmarks: 0, skippedClips: 0 };
  const blobsToDelete: string[] = [];

  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(4242)`);

    if (mode === "replace") {
      const importedBlobUrls = new Set(data.clips.flatMap((c) => [c.blobUrl, c.thumbUrl]).filter(Boolean));
      const existingClips = await tx.select().from(clips);
      for (const c of existingClips) {
        for (const u of [c.blobUrl, c.thumbUrl]) if (u && isBlobUrl(u) && !importedBlobUrls.has(u)) blobsToDelete.push(u);
      }
      await tx.delete(clips);
      await tx.delete(bookmarks);
      await tx.delete(folders);
      await deleteOrphanTags(tx);
    }

    // Folders: merge by name (case-insensitive).
    const existingFolders = await tx.select().from(folders).orderBy(sql`${folders.position} collate "C"`);
    const byName = new Map(existingFolders.map((f) => [f.name.toLowerCase(), f.id]));
    const folderIdMap = new Map<string, string>();
    const newFolders = data.folders.filter((f) => !byName.has(f.name.trim().toLowerCase()));
    const folderKeys = generateNKeysBetween(existingFolders.at(-1)?.position ?? null, null, newFolders.length);
    let k = 0;
    for (const f of data.folders) {
      const key = f.name.trim().toLowerCase();
      let id = byName.get(key);
      if (!id) {
        const [row] = await tx
          .insert(folders)
          .values({ name: f.name.trim(), position: folderKeys[k++] })
          .returning({ id: folders.id });
        id = row.id;
        byName.set(key, id);
        summary.folders++;
      }
      folderIdMap.set(f.id, id);
    }

    // Bookmarks: skip URLs that already exist.
    const existingUrls = new Set((await tx.select({ url: bookmarks.url }).from(bookmarks)).map((b) => b.url));
    const lastPos = new Map<string, string | null>();
    const lastRows = await tx.execute<{ folder_id: string | null; position: string }>(
      sql`select folder_id, max(position collate "C") as position from bookmarks group by folder_id`,
    );
    for (const r of lastRows.rows) lastPos.set(r.folder_id ?? "", r.position);

    for (const b of data.bookmarks) {
      const url = normalizeUrl(b.url);
      if (!url || existingUrls.has(url)) {
        summary.skippedBookmarks++;
        continue;
      }
      existingUrls.add(url);
      const folderId = b.folderId ? (folderIdMap.get(b.folderId) ?? null) : null;
      const [position] = generateNKeysBetween(lastPos.get(folderId ?? "") ?? null, null, 1);
      lastPos.set(folderId ?? "", position);
      const [row] = await tx
        .insert(bookmarks)
        .values({
          url,
          title: b.title.trim() || new URL(url).hostname,
          note: b.note ?? "",
          folderId,
          position,
          createdAt: parseDate(b.createdAt),
        })
        .returning({ id: bookmarks.id });
      await setBookmarkTags(tx, row.id, b.tags);
      summary.bookmarks++;
    }

    // Clips: respect the cap; skip duplicates.
    const existing = await tx.select().from(clips);
    const seen = new Set(existing.map((c) => (c.type === "image" ? c.blobUrl : c.content)));
    let count = existing.length;
    for (const c of data.clips) {
      const key = c.type === "image" ? c.blobUrl : c.content;
      const validImage = c.type === "image" && c.blobUrl && isBlobUrl(c.blobUrl) && (!c.thumbUrl || isBlobUrl(c.thumbUrl));
      const validText =
        c.type !== "image" && c.content && new TextEncoder().encode(c.content).length <= MAX_TEXT_CLIP_BYTES;
      if (!key || seen.has(key) || count >= CLIP_LIMIT || !(validImage || validText)) {
        summary.skippedClips++;
        continue;
      }
      seen.add(key);
      count++;
      await tx.insert(clips).values({
        type: c.type,
        content: c.type === "image" ? null : c.content,
        blobUrl: c.type === "image" ? c.blobUrl : null,
        blobPathname: c.type === "image" ? c.blobPathname : null,
        thumbUrl: c.type === "image" ? c.thumbUrl : null,
        thumbPathname: c.type === "image" ? c.thumbPathname : null,
        mimeType: c.mimeType,
        sizeBytes: c.sizeBytes,
        pinned: c.pinned,
        createdAt: parseDate(c.createdAt),
      });
      summary.clips++;
    }
  });

  if (blobsToDelete.length) await del(blobsToDelete).catch((e) => console.error("Blob cleanup failed", e));
  return summary;
}
