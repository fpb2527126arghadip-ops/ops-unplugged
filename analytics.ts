import type { SupabaseClient } from "@supabase/supabase-js";
// RFC-4180 CSV; cells starting with = + - @ are prefixed so spreadsheets never run team names as formulas.
export const csv = (rows: (string | number | null)[][]) => rows.map(r => r.map(v => {
  let s = v == null ? "" : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",")).join("\r\n");
const pct = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : null);

export async function computeAnalytics(db: SupabaseClient, sid: string) {
  const [qs, teams, board] = await Promise.all([db.rpc("question_stats", { p_session: sid }),
    db.from("teams").select("id,members").eq("session_id", sid),
    db.from("leaderboard").select("team_id,name,total").eq("session_id", sid).order("total", { ascending: false })]);
  if (qs.error) throw qs.error;
  const questions = (qs.data ?? []).map((r: any) => ({ ...r, accuracy: pct(r.correct, r.attempts), participation: pct(r.attempts, r.teams) }));
  const agg = (key: (r: any) => string) => { const m = new Map<string, { attempts: number; correct: number }>();
    for (const r of questions) { const k = key(r); const x = m.get(k) ?? { attempts: 0, correct: 0 }; x.attempts += r.attempts; x.correct += r.correct; m.set(k, x); }
    return [...m].map(([name, x]) => ({ name, ...x, accuracy: pct(x.correct, x.attempts) })); };
  const rounds = agg(r => "Round " + r.round_id).sort((a, b) => a.name.localeCompare(b.name));
  const concepts = agg(r => r.concept ?? "Unknown").sort((a, b) => (b.accuracy ?? 0) - (a.accuracy ?? 0));
  const answered = questions.filter((q: any) => q.attempts > 0);
  const hardest = [...answered].sort((a: any, b: any) => a.accuracy - b.accuracy)[0] ?? null;
  const timed = questions.filter((q: any) => q.avg_sec != null); const w = timed.reduce((s: number, q: any) => s + q.attempts, 0);
  return { teams: teams.data?.length ?? 0, participants: (teams.data ?? []).reduce((s, t: any) => s + t.members, 0),
    avgSec: w ? Math.round((timed.reduce((s: number, q: any) => s + q.avg_sec * q.attempts, 0) / w) * 10) / 10 : null,
    hardest, mostUnderstood: concepts[0] ?? null, needsExplanation: [...concepts].reverse().slice(0, 3),
    questions, rounds, concepts, ranking: (board.data ?? []).map((r: any, i: number) => ({ rank: i + 1, ...r })) };
}
