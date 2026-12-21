import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { admin, sha, limited } from "@/lib/server";
const Body = z.object({ questionId: z.string().max(20), reasoning: z.string().max(500).optional(),
  answer: z.union([z.number().int().min(0).max(20),                              // single / true-false
    z.array(z.number().int().min(0).max(20)).max(20),                            // sequence / multi
    z.object({ value: z.number().finite(), unit: z.string().max(40) }),
    z.string().trim().min(1).max(500)]) });                                      // short answer     // numeric
export async function POST(req: NextRequest) {
  const token = req.headers.get("x-team-token") ?? "";
  if (limited("sub:" + token.slice(0, 12))) return NextResponse.json({ error: "Slow down" }, { status: 429 });
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!token || !p.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const db = admin();
  const { data: team } = await db.from("teams").select("id,session_id").eq("token_hash", sha(token)).maybeSingle();
  if (!team) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data: gs } = await db.from("game_state").select("phase,question_id,deadline,launched_at").eq("session_id", team.session_id).single();
  // Server clock decides. Client timers are cosmetic.
  if (!gs || gs.phase !== "question" || gs.question_id !== p.data.questionId || !gs.deadline || Date.now() > Date.parse(gs.deadline) + 1500)
    return NextResponse.json({ error: "Submissions are closed" }, { status: 409 });
  const { error } = await db.from("submissions").insert({ session_id: team.session_id, team_id: team.id,
    question_id: p.data.questionId, answer: p.data.answer, reasoning: p.data.reasoning ?? null,
    elapsed_ms: gs.launched_at ? Math.max(0, Date.now() - Date.parse(gs.launched_at)) : null });
  if (error?.code === "23505") return NextResponse.json({ error: "Already submitted" }, { status: 409 });
  if (error) return NextResponse.json({ error: "Could not save" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
