import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { randomUUID } from "crypto";
import { admin, sha, limited } from "@/lib/server";
const Body = z.object({ pin: z.string().regex(/^\d{6}$/), name: z.string().trim().min(2).max(40),
  leader: z.string().trim().min(2).max(40), members: z.number().int().min(1).max(10) });
export async function POST(req: NextRequest) {
  if (limited("reg:" + (req.headers.get("x-forwarded-for") ?? "?"), 10, 60_000)) return NextResponse.json({ error: "Too many attempts" }, { status: 429 });
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  const db = admin();
  const { data: s } = await db.from("sessions").select("id,registration_open").eq("pin", p.data.pin).maybeSingle();
  if (!s) return NextResponse.json({ error: "Unknown PIN" }, { status: 404 });
  if (!s.registration_open) return NextResponse.json({ error: "Registration is closed" }, { status: 403 });
  const token = randomUUID() + randomUUID();   // lives only in the team's browser; server stores the hash
  const { data: t, error } = await db.from("teams").insert({ session_id: s.id, name: p.data.name,
    leader: p.data.leader, members: p.data.members, token_hash: sha(token) }).select("id").single();
  if (error?.code === "23505") return NextResponse.json({ error: "Team name already taken" }, { status: 409 });
  if (error) return NextResponse.json({ error: "Could not register" }, { status: 500 });
  return NextResponse.json({ token, teamId: t.id, sessionId: s.id });
}
