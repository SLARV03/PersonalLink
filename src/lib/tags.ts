import "server-only";
import { inArray, notExists, sql, eq } from "drizzle-orm";
import { bookmarkTags, tags } from "@/db/schema";
import type { db as Db } from "@/db";

type Tx = Parameters<Parameters<typeof Db.transaction>[0]>[0] | typeof Db;

export function cleanTagNames(names: string[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of names) {
    const name = raw.trim().replace(/\s+/g, " ").slice(0, 50);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out.slice(0, 30);
}

/** Replaces a bookmark's tags, creating tags that don't exist yet (case-insensitive). */
export async function setBookmarkTags(tx: Tx, bookmarkId: string, names: string[]) {
  const clean = cleanTagNames(names);
  await tx.delete(bookmarkTags).where(eq(bookmarkTags.bookmarkId, bookmarkId));
  if (!clean.length) return;

  for (const name of clean) {
    await tx.execute(sql`insert into tags (name) values (${name}) on conflict (lower(name)) do nothing`);
  }
  const lowered = clean.map((n) => n.toLowerCase());
  const rows = await tx
    .select({ id: tags.id })
    .from(tags)
    .where(inArray(sql`lower(${tags.name})`, lowered));
  if (rows.length) {
    await tx
      .insert(bookmarkTags)
      .values(rows.map((r) => ({ bookmarkId, tagId: r.id })))
      .onConflictDoNothing();
  }
}

export async function deleteOrphanTags(tx: Tx) {
  await tx
    .delete(tags)
    .where(notExists(tx.select({ x: sql`1` }).from(bookmarkTags).where(eq(bookmarkTags.tagId, tags.id))));
}
