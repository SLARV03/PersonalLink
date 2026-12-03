import { desc, sql } from "drizzle-orm";
import { db } from "@/db";
import { bookmarks, clips, folders, tags } from "@/db/schema";
import { requirePageSession } from "@/lib/auth";
import { WorkspaceView } from "@/components/workspace/WorkspaceView";
import type { BookmarkDTO, ClipDTO, FolderDTO } from "@/components/workspace/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  await requirePageSession();

  const [folderRows, bookmarkRows, clipRows, tagRows] = await Promise.all([
    db.select().from(folders).orderBy(sql`${folders.position} collate "C"`),
    db
      .select({
        id: bookmarks.id,
        folderId: bookmarks.folderId,
        url: bookmarks.url,
        title: bookmarks.title,
        note: bookmarks.note,
        position: bookmarks.position,
        createdAt: bookmarks.createdAt,
        tags: sql<string[]>`coalesce((
          select array_agg(t.name order by lower(t.name))
          from bookmark_tags bt join tags t on t.id = bt.tag_id
          where bt.bookmark_id = "bookmarks"."id"
        ), '{}')`,
      })
      .from(bookmarks)
      .orderBy(sql`${bookmarks.position} collate "C"`),
    db
      .select({
        id: clips.id,
        folderId: clips.folderId,
        type: clips.type,
        content: clips.content,
        blobUrl: clips.blobUrl,
        thumbUrl: clips.thumbUrl,
        mimeType: clips.mimeType,
        sizeBytes: clips.sizeBytes,
        pinned: clips.pinned,
        createdAt: clips.createdAt,
        tags: sql<string[]>`coalesce((
          select array_agg(t.name order by lower(t.name))
          from clip_tags ct join tags t on t.id = ct.tag_id
          where ct.clip_id = "clips"."id"
        ), '{}')`,
      })
      .from(clips)
      .orderBy(desc(clips.pinned), desc(clips.createdAt)),
    db.select({ name: tags.name }).from(tags).orderBy(sql`lower(${tags.name})`),
  ]);

  const folderData: FolderDTO[] = folderRows.map((f) => ({ id: f.id, name: f.name, position: f.position }));
  const bookmarkData: BookmarkDTO[] = bookmarkRows.map((b) => ({
    ...b,
    tags: Array.isArray(b.tags) ? b.tags : [],
    createdAt: b.createdAt.toISOString(),
  }));
  const clipData: ClipDTO[] = clipRows.map((c) => ({
    ...c,
    tags: Array.isArray(c.tags) ? c.tags : [],
    createdAt: c.createdAt.toISOString(),
  }));

  return (
    <WorkspaceView
      folders={folderData}
      bookmarks={bookmarkData}
      clips={clipData}
      allTags={tagRows.map((t) => t.name)}
    />
  );
}
