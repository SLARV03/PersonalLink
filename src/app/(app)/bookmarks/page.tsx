import { sql } from "drizzle-orm";
import { db } from "@/db";
import { bookmarks, folders, tags } from "@/db/schema";
import { requirePageSession } from "@/lib/auth";
import { BookmarksView, type BookmarkDTO, type FolderDTO } from "@/components/bookmarks/BookmarksView";

export const dynamic = "force-dynamic";

export default async function BookmarksPage() {
  await requirePageSession();

  const [folderRows, bookmarkRows, tagRows] = await Promise.all([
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
          where bt.bookmark_id = ${bookmarks.id}
        ), '{}')`,
      })
      .from(bookmarks)
      .orderBy(sql`${bookmarks.position} collate "C"`),
    db.select({ name: tags.name }).from(tags).orderBy(sql`lower(${tags.name})`),
  ]);

  const folderData: FolderDTO[] = folderRows.map((f) => ({ id: f.id, name: f.name, position: f.position }));
  const bookmarkData: BookmarkDTO[] = bookmarkRows.map((b) => ({
    ...b,
    tags: Array.isArray(b.tags) ? b.tags : [],
    createdAt: b.createdAt.toISOString(),
  }));

  return <BookmarksView folders={folderData} bookmarks={bookmarkData} allTags={tagRows.map((t) => t.name)} />;
}
