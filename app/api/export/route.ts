import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { hostFrom } from "@/lib/server";
import { computeAnalytics, csv } from "@/lib/analytics";
const Q = z.object({ sessionId: z.string().uuid(), kind: z.enum(["results", "submissions", "concepts"]) });
export async function GET(req: NextRequest) {
  const db = await hostFrom(req); if (!db) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const p = Q.safeParse(Object.fromEntries(req.nextUrl.searchParams)); if (!p.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  const { sessionId: sid, kind } = p.data; let rows: (string | number | null)[][] = [];
  if (kind === "concepts") {
    const a = await computeAnalytics(db, sid);
    rows = [["Concept", "Attempts", "Correct", "Accuracy %"], ...a.concepts.map(c => [c.name, c.attempts, c.correct, c.accuracy])];
  } else {
    const [t, s, q, sc, adj] = await Promise.all([db.from("teams").select("id,name,leader,members").eq("session_id", sid),
      db.from("submissions").select("id,team_id,question_id,answer,reasoning,submitted_at,elapsed_ms").eq("session_id", sid).order("submitted_at"),
      db.from("questions").select("id,round_id"), db.from("scores").select("submission_id,team_id,question_id,points,reasoning_points").eq("session_id", sid),
      db.from("score_adjustments").select("team_id,delta").eq("session_id", sid)]);
    const team = new Map((t.data ?? []).map((x: any) => [x.id, x])); const rnd = new Map((q.data ?? []).map((x: any) => [x.id, x.round_id]));
    if (kind === "submissions") {
      const bySub = new Map((sc.data ?? []).map((x: any) => [x.submission_id, x]));
      rows = [["Team", "Question", "Answer", "Reasoning", "Submitted at", "Elapsed (s)", "Points", "Reasoning points"],
        ...(s.data ?? []).map((x: any) => { const z: any = bySub.get(x.id);
          return [team.get(x.team_id)?.name, x.question_id, JSON.stringify(x.answer), x.reasoning, x.submitted_at, x.elapsed_ms != null ? x.elapsed_ms / 1000 : null, z?.points ?? 0, z?.reasoning_points ?? 0]; })];
    } else {
      const R = [1, 2, 3, 4, 5, 6]; const tot = new Map<string, number[]>(); const ad = new Map<string, number>();
      for (const x of sc.data ?? []) { const r = (rnd.get(x.question_id) ?? 1) - 1; const a = tot.get(x.team_id) ?? [0, 0, 0, 0, 0, 0]; a[r] += Number(x.points) + Number(x.reasoning_points); tot.set(x.team_id, a); }
      for (const x of adj.data ?? []) ad.set(x.team_id, (ad.get(x.team_id) ?? 0) + Number(x.delta));
      const body = [...team.values()].map((x: any) => { const a = tot.get(x.id) ?? [0, 0, 0, 0, 0, 0]; const d = ad.get(x.id) ?? 0; return { x, a, d, total: a.reduce((p, c) => p + c, 0) + d }; }).sort((p, c) => c.total - p.total);
      rows = [["Rank", "Team", "Leader", "Members", ...R.map(r => "Round " + r), "Adjustments", "Total"],
        ...body.map((b, i) => [i + 1, b.x.name, b.x.leader, b.x.members, ...b.a, b.d, b.total])];
    }
  }
  return new NextResponse(csv(rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="ops-unplugged-${kind}.csv"` } });
}
