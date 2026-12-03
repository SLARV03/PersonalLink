import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { clips } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { getBlobToken } from "@/lib/blob";
import { CLIP_LIMIT } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: HandleUploadBody;
  try {
    body = (await request.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const token = getBlobToken();

  // Token requests come from the browser and must be signed in.
  if (body.type === "blob.generate-client-token") {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Not signed in. Please refresh and log in again." }, { status: 401 });

    if (!token) {
      console.error("[blob/upload] No Vercel Blob *_READ_WRITE_TOKEN env var found");
      return NextResponse.json(
        {
          error:
            "Image storage token not found. In Vercel -> Storage -> your Blob store, connect it to Production, then Redeploy.",
        },
        { status: 503 },
      );
    }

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
      token,
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith("clips/")) throw new Error("Invalid upload path.");
        return {
          allowedContentTypes: ["image/*"],
          addRandomSuffix: true,
        };
      },
    });
    return NextResponse.json(json);
  } catch (error) {
    console.error("[blob/upload] handleUpload failed:", error);
    return NextResponse.json({ error: (error as Error).message || "Could not prepare upload." }, { status: 400 });
  }
}
