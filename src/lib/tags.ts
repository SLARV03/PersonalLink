import "server-only";
import { and, eq, inArray, notExists, sql } from "drizzle-orm";
import { bookmarkTags, clipTags, tags } from "@/db/schema";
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

async function resolveTagIds(tx: Tx, names: string[]) {
  const clean = cleanTagNames(names);
  if (!clean.length) return [];
  for (const name of clean) {
    await tx.execute(sql`insert into tags (name) values (${name}) on conflict (lower(name)) do nothing`);
  }
  const lowered = clean.map((n) => n.toLowerCase());
  const rows = await tx
    .select({ id: tags.id })
    .from(tags)
    .where(inArray(sql`lower(${tags.name})`, lowered));
  return rows.map((r) => r.id);
}

/** Replaces a bookmark's tags, creating tags that don't exist yet (case-insensitive). */
export async function setBookmarkTags(tx: Tx, bookmarkId: string, names: string[]) {
  await tx.delete(bookmarkTags).where(eq(bookmarkTags.bookmarkId, bookmarkId));
  const ids = await resolveTagIds(tx, names);
  if (!ids.length) return;
  await tx
    .insert(bookmarkTags)
    .values(ids.map((tagId) => ({ bookmarkId, tagId })))
    .onConflictDoNothing();
}

/** Replaces a clip's tags, creating tags that don't exist yet (case-insensitive). */
export async function setClipTags(tx: Tx, clipId: string, names: string[]) {
  await tx.delete(clipTags).where(eq(clipTags.clipId, clipId));
  const ids = await resolveTagIds(tx, names);
  if (!ids.length) return;
  await tx
    .insert(clipTags)
    .values(ids.map((tagId) => ({ clipId, tagId })))
    .onConflictDoNothing();
}

/** Deletes tags not referenced by any bookmark or clip. */
export async function deleteOrphanTags(tx: Tx) {
  await tx
    .delete(tags)
    .where(
      and(
        notExists(tx.select({ x: sql`1` }).from(bookmarkTags).where(eq(bookmarkTags.tagId, tags.id))),
        notExists(tx.select({ x: sql`1` }).from(clipTags).where(eq(clipTags.tagId, tags.id))),
      ),
    );
}
