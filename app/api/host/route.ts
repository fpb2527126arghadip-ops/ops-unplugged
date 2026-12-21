import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { randomInt } from "crypto";
import { limited } from "@/lib/server";

const S = z.string().uuid();
const Act = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name: z.string().trim().min(2).max(60), mode: z.enum(["team", "individual"]).default("team") }),
  z.object({ action: z.literal("registration"), sessionId: S, open: z.boolean() }),
  z.object({ action: z.literal("phase"), sessionId: S, phase: z.enum(["lobby", "intro", "finale"]), roundId: z.number().int().min(1).max(6).optional() }),
  z.object({ action: z.literal("launch"), sessionId: S, questionId: z.string().max(20) }),
  z.object({ action: z.enum(["pause", "resume", "extend", "close", "reveal", "board"]), sessionId: S }),
  z.object({ action: z.literal("gradeText"), submissionId: S, points: z.number().min(0).max(100) }),
  z.object({ action: z.literal("question"), questionId: z.string().max(20), sec: z.number().int().min(10).max(300).optional(), pts: z.number().int().min(0).max(100).optional(), imageUrl: z.string().url().max(300).optional() }),
  z.object({ action: z.literal("grade"), submissionId: S, points: z.number().min(0).max(5) }),
  z.object({ action: z.literal("adjust"), sessionId: S, teamId: S, delta: z.number().min(-50).max(50), reason: z.string().trim().min(4).max(200) }),
]);

export async function POST(req: NextRequest) {
  const token = (req.headers.get("authorization") ?? "").replace("Bearer ", "");
  if (!token || limited("host:" + token.slice(-12), 60, 10_000)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // User-scoped client: RLS and the SQL functions' is_admin() checks see the real host, not the service role.
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data: u } = await db.auth.getUser(token);
  const { data: adm } = u.user ? await db.from("admins").select("role").eq("user_id", u.user.id).maybeSingle() : { data: null };
  if (!u.user || !adm || adm.role === "viewer") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const p = Act.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  const a = p.data;
  const log = (session_id: string | null, action: string, detail: object = {}) =>
    db.from("audit_logs").insert({ admin_id: u.user!.id, session_id, action, detail });
  const fail = (e: any) => NextResponse.json({ error: e?.message ?? "Failed" }, { status: 400 });
  const gsOf = async (id: string) => (await db.from("game_state").select("*").eq("session_id", id).single()).data;

  if (a.action === "create") {
    const pin = String(randomInt(100000, 1000000));
    const { data: s, error } = await db.from("sessions").insert({ pin, name: a.name, mode: a.mode, registration_open: true, created_by: u.user.id }).select().single();
    if (error) return fail(error);
    const e2 = (await db.from("game_state").insert({ session_id: s.id })).error; if (e2) return fail(e2);
    await log(s.id, "create"); return NextResponse.json(s);
  }
  if (a.action === "registration") { const { error } = await db.from("sessions").update({ registration_open: a.open }).eq("id", a.sessionId); if (error) return fail(error); await log(a.sessionId, "registration", { open: a.open }); }
  else if (a.action === "phase") {
    const rd = a.roundId ? (await db.from("rounds").select("name,theme,position").eq("id", a.roundId).single()).data : null;
    const { error } = await db.from("game_state").update({ phase: a.phase, question_id: null, public_payload: rd ? { round: rd } : null, deadline: null, reveal: null, updated_at: new Date().toISOString() }).eq("session_id", a.sessionId);
    if (error) return fail(error); await log(a.sessionId, "phase", { phase: a.phase });
  }
  else if (a.action === "launch") { const { error } = await db.rpc("launch_question", { p_session: a.sessionId, p_qid: a.questionId }); if (error) return fail(error); }
  else if (a.action === "pause") {
    const g = await gsOf(a.sessionId); if (!g?.deadline) return fail({ message: "Not running" });
    await db.from("game_state").update({ paused_remaining_ms: Math.max(0, Date.parse(g.deadline) - Date.now()), deadline: null }).eq("session_id", a.sessionId); await log(a.sessionId, "pause");
  }
  else if (a.action === "resume") {
    const g = await gsOf(a.sessionId); if (g?.paused_remaining_ms == null) return fail({ message: "Not paused" });
    await db.from("game_state").update({ deadline: new Date(Date.now() + g.paused_remaining_ms).toISOString(), paused_remaining_ms: null }).eq("session_id", a.sessionId); await log(a.sessionId, "resume");
  }
  else if (a.action === "extend") {
    const g = await gsOf(a.sessionId); if (!g?.deadline) return fail({ message: "Not running" });
    await db.from("game_state").update({ deadline: new Date(Math.max(Date.now(), Date.parse(g.deadline)) + 30_000).toISOString() }).eq("session_id", a.sessionId); await log(a.sessionId, "extend", { secs: 30 });
  }
  else if (a.action === "close") {
    const g = await gsOf(a.sessionId); if (!g?.question_id) return fail({ message: "No live question" });
    // Moving the deadline to now closes submissions at the server before scoring reads them.
    const now = new Date().toISOString();
    const { error } = await db.from("game_state").update({ phase: "closed", deadline: now, updated_at: now }).eq("session_id", a.sessionId); if (error) return fail(error);
    const r = await db.rpc("score_question", { p_session: a.sessionId, p_qid: g.question_id }); if (r.error) return fail(r.error);
    await log(a.sessionId, "close", { q: g.question_id, scored: r.data });
  }
  else if (a.action === "reveal") {
    const g = await gsOf(a.sessionId); if (!g || g.phase !== "closed") return fail({ message: "Close the question first" });
    const [{ data: q }, { data: k }] = await Promise.all([db.from("questions").select("explanation,public_payload,qtype,scored").eq("id", g.question_id).single(),
      db.from("answer_keys").select("key").eq("question_id", g.question_id).single()]);
    if (!q || !k) return fail({ message: "Question not found" });
    const pl = q.public_payload; let answer = "";
    if (q.qtype === "sequence") answer = (k.key as number[]).map((j) => pl.items[j]).join(" → ");
    else if (q.qtype === "numeric") answer = k.key.accept ? k.key.accept.map((x: any) => `${x.value} ${x.unit}`).join(" = ") : `${k.key.value} ${k.key.unit}`;
    else if (q.qtype === "multi") answer = (k.key as number[]).map((j) => pl.options[j]).join(" + ");
    else if (q.qtype === "text") answer = q.explanation.model ?? "See explanation";
    else answer = pl.options[k.key as number];
    const { error } = await db.from("game_state").update({ phase: "reveal", reveal: { ...q.explanation, answer, poll: !q.scored }, updated_at: new Date().toISOString() }).eq("session_id", a.sessionId);
    if (error) return fail(error); await log(a.sessionId, "reveal", { q: g.question_id });
  }
  else if (a.action === "board") {
    const { data: rows } = await db.from("leaderboard").select("team_id,name,total").eq("session_id", a.sessionId).order("total", { ascending: false });
    const { error } = await db.from("game_state").update({ phase: "leaderboard", leaderboard: (rows ?? []).map((r, i) => ({ rank: i + 1, name: r.name, total: r.total })), updated_at: new Date().toISOString() }).eq("session_id", a.sessionId);
    if (error) return fail(error); await log(a.sessionId, "publish_board");
  }
  else if (a.action === "gradeText") {
    const { data: sc } = await db.from("scores").select("id,question_id").eq("submission_id", a.submissionId).single();
    const { data: q } = sc ? await db.from("questions").select("pts,qtype").eq("id", sc.question_id).single() : { data: null };
    if (!sc || !q || q.qtype !== "text" || a.points > q.pts) return fail({ message: "Not a short-answer question, or points exceed the maximum" });
    const { error } = await db.from("scores").update({ points: a.points, status: "graded" }).eq("id", sc.id); if (error) return fail(error);
    await log(null, "grade_text", { submission: a.submissionId, points: a.points });
  }
  else if (a.action === "question") {
    const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/question-images/`;
    if (a.imageUrl && !a.imageUrl.startsWith(base)) return fail({ message: "Image must come from this project's storage" });
    const { data: q } = await db.from("questions").select("public_payload").eq("id", a.questionId).single(); if (!q) return fail({ message: "Question not found" });
    const patch: any = {}; if (a.sec) patch.sec = a.sec; if (a.pts != null) patch.pts = a.pts; if (a.imageUrl) patch.public_payload = { ...q.public_payload, image: a.imageUrl };
    if (!Object.keys(patch).length) return fail({ message: "Nothing to change" });
    const { error } = await db.from("questions").update(patch).eq("id", a.questionId); if (error) return fail(error);
    await log(null, "edit_question", { q: a.questionId, sec: a.sec, pts: a.pts, image: a.imageUrl });
  }
  else if (a.action === "grade") {
    const { data: sc } = await db.from("scores").select("id,question_id").eq("submission_id", a.submissionId).single();
    const { data: q } = sc ? await db.from("questions").select("reason_pts").eq("id", sc.question_id).single() : { data: null };
    if (!sc || !q || a.points > q.reason_pts) return fail({ message: "Points exceed the allowed maximum" });
    const { error } = await db.from("scores").update({ reasoning_points: a.points, status: "graded" }).eq("id", sc.id); if (error) return fail(error);
    await log(null, "grade", { submission: a.submissionId, points: a.points });
  }
  else if (a.action === "adjust") {
    const { error } = await db.from("score_adjustments").insert({ session_id: a.sessionId, team_id: a.teamId, delta: a.delta, reason: a.reason, admin_id: u.user.id });
    if (error) return fail(error); await log(a.sessionId, "adjust", { team: a.teamId, delta: a.delta, reason: a.reason });
  }
  return NextResponse.json({ ok: true });
}
