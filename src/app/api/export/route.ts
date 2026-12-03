import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { buildExport } from "@/lib/backup";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await getSession())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const data = await buildExport();
  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="personallink-backup-${date}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
