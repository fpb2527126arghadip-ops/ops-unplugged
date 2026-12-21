"use client";
import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

export default function Analytics() {
  const [a, setA] = useState<any>(null); const [err, setErr] = useState(""); const [sid, setSid] = useState("");
  const authed = async () => (await sb.auth.getSession()).data.session?.access_token;
  useEffect(() => { const id = new URLSearchParams(location.search).get("sessionId") ?? ""; setSid(id);
    authed().then(t => fetch("/api/analytics?sessionId=" + id, { headers: { authorization: "Bearer " + t } }).then(async r => { const d = await r.json(); r.ok ? setA(d) : setErr(d.error); })); }, []);
  async function download(kind: string) {
    const r = await fetch(`/api/export?sessionId=${sid}&kind=${kind}`, { headers: { authorization: "Bearer " + (await authed()) } });
    if (!r.ok) return setErr("Export failed");
    const u = URL.createObjectURL(await r.blob()); const l = document.createElement("a"); l.href = u; l.download = `ops-unplugged-${kind}.csv`; l.click(); URL.revokeObjectURL(u);
  }
  const card = "rounded-xl bg-white/5 border border-white/10 p-4"; const btn = "rounded-lg bg-[#FFC400] text-[#0B1B3A] font-bold px-3 py-2 text-sm";
  if (err) return <main className="min-h-screen bg-[#0B1B3A] text-white p-8">{err}</main>;
  if (!a) return <main className="min-h-screen bg-[#0B1B3A] text-white p-8">Loading…</main>;
  const Stat = ({ k, v }: { k: string; v: any }) => <div className={card}><p className="text-sm opacity-70">{k}</p><p className="text-2xl font-black text-[#FFC400]">{v ?? "–"}</p></div>;
  const Chart = ({ data, x }: { data: any[]; x: string }) => <ResponsiveContainer width="100%" height={240}><BarChart data={data}><CartesianGrid stroke="#ffffff22" /><XAxis dataKey={x} stroke="#fff" tick={{ fontSize: 11 }} /><YAxis domain={[0, 100]} stroke="#fff" /><Tooltip /><Bar dataKey="accuracy" fill="#2F6BFF" name="Accuracy %" /></BarChart></ResponsiveContainer>;
  return (
    <main className="min-h-screen bg-[#0B1B3A] text-white p-6 space-y-4">
      <div className="flex flex-wrap gap-3 items-center"><h1 className="text-2xl font-black text-[#FFC400] mr-auto">Event analytics</h1>
        {["results", "submissions", "concepts"].map(k => <button key={k} className={btn} onClick={() => download(k)}>Export {k} CSV</button>)}</div>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3"><Stat k="Teams" v={a.teams} /><Stat k="Participants (members)" v={a.participants} /><Stat k="Avg response time" v={a.avgSec != null ? a.avgSec + " s" : null} />
        <Stat k="Hardest question" v={a.hardest ? `${a.hardest.question_id} (${a.hardest.accuracy}%)` : null} /><Stat k="Best-understood concept" v={a.mostUnderstood ? `${a.mostUnderstood.name} (${a.mostUnderstood.accuracy}%)` : null} /></div>
      <div className="grid lg:grid-cols-2 gap-4"><div className={card}><h2 className="font-bold mb-2">Question-wise accuracy</h2><Chart data={a.questions.map((q: any) => ({ name: q.question_id, accuracy: q.accuracy ?? 0 }))} x="name" /></div>
        <div className={card}><h2 className="font-bold mb-2">Round-wise accuracy</h2><Chart data={a.rounds} x="name" /></div></div>
      <div className="grid lg:grid-cols-2 gap-4"><div className={card}><h2 className="font-bold mb-2">Concepts needing more explanation</h2>
        <ul className="text-sm space-y-1">{a.needsExplanation.map((c: any) => <li key={c.name} className="flex justify-between"><span>{c.name}</span><b>{c.accuracy}%</b></li>)}</ul>
        <h2 className="font-bold mt-4 mb-2">All concepts</h2><ul className="text-sm space-y-1">{a.concepts.map((c: any) => <li key={c.name} className="flex justify-between"><span>{c.name}</span><span>{c.correct}/{c.attempts} · {c.accuracy}%</span></li>)}</ul></div>
        <div className={card}><h2 className="font-bold mb-2">Final ranking</h2><ol className="text-sm space-y-1">{a.ranking.map((r: any) => <li key={r.team_id} className="flex justify-between"><span>{r.rank}. {r.name}</span><b>{r.total}</b></li>)}</ol></div></div>
      <p className="text-xs opacity-60">Accuracy = teams earning full marks ÷ teams that submitted. Response time is measured from launch and includes any host pauses.</p>
    </main>);
}
