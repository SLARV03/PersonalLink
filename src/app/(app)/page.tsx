import { desc } from "drizzle-orm";
import { db } from "@/db";
import { clips } from "@/db/schema";
import { requirePageSession } from "@/lib/auth";
import { ClipboardView, type ClipDTO } from "@/components/clipboard/ClipboardView";

export const dynamic = "force-dynamic";

export default async function ClipboardPage() {
  await requirePageSession();
  const rows = await db.select().from(clips).orderBy(desc(clips.pinned), desc(clips.createdAt));
  const data: ClipDTO[] = rows.map((r) => ({
    id: r.id,
    type: r.type,
    content: r.content,
    blobUrl: r.blobUrl,
    thumbUrl: r.thumbUrl,
    mimeType: r.mimeType,
    sizeBytes: r.sizeBytes,
    pinned: r.pinned,
    createdAt: r.createdAt.toISOString(),
  }));
  return <ClipboardView clips={data} />;
}
