import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { hostFrom } from "@/lib/server";
import { computeAnalytics } from "@/lib/analytics";
export async function GET(req: NextRequest) {
  const db = await hostFrom(req); if (!db) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const id = z.string().uuid().safeParse(req.nextUrl.searchParams.get("sessionId")); if (!id.success) return NextResponse.json({ error: "Invalid session" }, { status: 400 });
  try { return NextResponse.json(await computeAnalytics(db, id.data)); } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 500 }); }
}
