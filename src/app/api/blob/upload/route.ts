import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { clips } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { CLIP_LIMIT } from "@/lib/utils";

export async function POST(request: Request) {
  let body: HandleUploadBody;
  try {
    body = (await request.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  // Token requests come from the browser and must be signed in.
  // "upload-completed" callbacks come from Vercel and are verified by handleUpload itself.
  if (body.type === "blob.generate-client-token") {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

    const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(clips);
    if (count >= CLIP_LIMIT) {
      return NextResponse.json(
        { error: `Clipboard is full (${CLIP_LIMIT}/${CLIP_LIMIT}). Delete a clip first.` },
        { status: 400 },
      );
    }
  }

  try {
    const json = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith("clips/")) throw new Error("Invalid upload path.");
        return {
          allowedContentTypes: ["image/*"],
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async () => {
        // The clip row is created by the addImageClip server action once both uploads finish.
      },
    });
    return NextResponse.json(json);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
