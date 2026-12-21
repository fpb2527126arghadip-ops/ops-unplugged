"use client";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
type GS = { phase: string; question_id: string | null; public_payload: any; deadline: string | null; paused_remaining_ms: number | null; reveal: any };

export default function Join() {
  const [id, setId] = useState<{ token: string; sessionId: string; name: string } | null>(null);
  const [gs, setGs] = useState<GS | null>(null);
  const [form, setForm] = useState({ pin: "", name: "", leader: "", members: 4 });
  const [err, setErr] = useState(""); const [done, setDone] = useState<string | null>(null);
  const [ans, setAns] = useState<any>(null); const [left, setLeft] = useState(0);

  useEffect(() => { const s = localStorage.getItem("ou_team"); if (s) setId(JSON.parse(s)); const pin = new URLSearchParams(location.search).get("pin"); if (pin) setForm(f => ({ ...f, pin })); }, []);   // survives refresh
  useEffect(() => {
    if (!id) return;
    const load = () => sb.from("game_state").select("*").eq("session_id", id.sessionId).single().then(r => r.data && setGs(r.data as GS));
    load();
    const ch = sb.channel("gs").on("postgres_changes", { event: "*", schema: "public", table: "game_state",
      filter: `session_id=eq.${id.sessionId}` }, p => setGs(p.new as GS)).subscribe(st => st === "SUBSCRIBED" && load()); // refetch on reconnect
    return () => { sb.removeChannel(ch); };
  }, [id]);
  useEffect(() => {
    const t = setInterval(() => setLeft(gs?.deadline ? Math.max(0, Math.ceil((Date.parse(gs.deadline) - Date.now()) / 1000)) : 0), 250);
    return () => clearInterval(t);
  }, [gs?.deadline]);
  useEffect(() => { setAns(null); setErr(""); }, [gs?.question_id]);
  useEffect(() => { setDone(localStorage.getItem("ou_done_" + gs?.question_id)); }, [gs?.question_id]);

  const q = gs?.public_payload;
  const items: string[] = useMemo(() => q?.items ?? [], [q]);
  useEffect(() => { if (q?.type === "sequence") setAns(items.map((_, i) => i)); }, [q, items]);

  async function register() {
    const r = await fetch("/api/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) });
    const d = await r.json(); if (!r.ok) return setErr(d.error);
    const v = { token: d.token, sessionId: d.sessionId, name: form.name }; localStorage.setItem("ou_team", JSON.stringify(v)); setId(v);
  }
  async function submit() {
    const r = await fetch("/api/submit", { method: "POST", headers: { "content-type": "application/json", "x-team-token": id!.token },
      body: JSON.stringify({ questionId: gs!.question_id, answer: ans }) });
    const d = await r.json();
    if (r.ok || r.status === 409 && d.error === "Already submitted") { localStorage.setItem("ou_done_" + gs!.question_id, "1"); setDone("1"); }
    else setErr(d.error);
  }
  const move = (i: number, d: number) => setAns((a: number[]) => { const b = [...a]; const j = i + d; if (j < 0 || j >= b.length) return a; [b[i], b[j]] = [b[j], b[i]]; return b; });

  const box = "min-h-screen bg-[#0B1B3A] text-white p-5 max-w-md mx-auto";
  const btn = "w-full rounded-xl bg-[#FFC400] text-[#0B1B3A] font-bold py-3 disabled:opacity-40";
  if (!id) return (
    <main className={box}><h1 className="text-2xl font-black text-[#FFC400]">OPERATIONS UNPLUGGED</h1>
      <p className="mb-4 text-sm opacity-80">Join with your game PIN.</p>
      {(["pin", "name", "leader"] as const).map(k => <input key={k} className="w-full mb-3 p-3 rounded-lg text-black" placeholder={k === "pin" ? "6-digit PIN" : k === "name" ? "Team name" : "Team leader's name"}
        inputMode={k === "pin" ? "numeric" : "text"} value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} />)}
      <label className="text-sm">Team members</label>
      <input type="number" min={1} max={10} className="w-full mb-3 p-3 rounded-lg text-black" value={form.members} onChange={e => setForm({ ...form, members: +e.target.value })} />
      {err && <p className="text-red-300 mb-2">{err}</p>}<button className={btn} onClick={register}>Join game</button></main>);

  if (!gs || gs.phase !== "question") return (
    <main className={box}><p className="text-[#FFC400] font-bold">{id.name}</p>
      {gs?.phase === "reveal" && gs.reveal ? <div className="mt-4"><p className="text-2xl font-black text-[#FFC400]">{gs.reveal.answer}</p><h2 className="font-bold mt-2">{gs.reveal.concept}</h2><p className="mt-2">{gs.reveal.why}</p><p className="mt-2 text-[#4DA3FF]">{gs.reveal.takeaway}</p></div>
        : <p className="mt-6 opacity-80">Waiting for the host…</p>}</main>);

  return (
    <main className={box}>
      <div className="flex justify-between text-sm"><span className="text-[#FFC400]">{id.name}</span><span className="font-mono text-xl">{left}s</span></div>
      {q.poll && <p className="mt-4 text-sm font-bold uppercase tracking-widest text-[#4DA3FF]">What would you do? Unscored poll</p>}<p className="mt-4 opacity-80">{q.scenario}</p>{q.image && <img src={q.image} alt={q.visual} className="mt-3 w-full rounded-xl" />}<h2 className="mt-2 text-lg font-bold">{q.prompt}</h2>
      {done ? <p className="mt-6 text-green-300">Answer submitted. Waiting for the reveal.</p> : left === 0 ? <p className="mt-6">{gs?.paused_remaining_ms != null ? "Paused by the host." : "Time is up."}</p> : (<div className="mt-4 space-y-2">
        {q.options?.map((o: string, i: number) => <button key={i} onClick={() => q.type === "multi" ? setAns((a: number[] | null) => { const s = new Set(a ?? []); s.has(i) ? s.delete(i) : s.add(i); return [...s].sort(); }) : setAns(i)} className={`w-full text-left p-3 rounded-xl border ${(q.type === "multi" ? ans?.includes(i) : ans === i) ? "bg-[#2F6BFF] border-[#FFC400]" : "border-white/30"}`}>{o}</button>)}
        {q.type === "sequence" && ans?.map((idx: number, pos: number) => <div key={idx} className="flex items-center gap-2 p-3 rounded-xl border border-white/30">
          <span className="w-6 text-[#FFC400]">{pos + 1}</span><span className="flex-1">{items[idx]}</span>
          <button onClick={() => move(pos, -1)} aria-label="Move up">▲</button><button onClick={() => move(pos, 1)} aria-label="Move down">▼</button></div>)}
        {q.type === "numeric" && <div className="flex gap-2"><input type="number" step="any" className="flex-1 p-3 rounded-lg text-black" placeholder="Your answer"
          onChange={e => setAns({ value: parseFloat(e.target.value), unit: ans?.unit ?? q.units[0] })} />
          <select className="p-3 rounded-lg text-black" onChange={e => setAns({ value: ans?.value, unit: e.target.value })}>{q.units.map((u: string) => <option key={u}>{u}</option>)}</select></div>}
        {q.type === "text" && <textarea rows={5} maxLength={500} className="w-full p-3 rounded-lg text-black" placeholder="Your answer (max 500 characters)" onChange={e => setAns(e.target.value)} />}
        {err && <p className="text-red-300">{err}</p>}
        <button className={btn} disabled={ans == null || ans === "" || (Array.isArray(ans) && ans.length === 0) || (typeof ans === "object" && !Array.isArray(ans) && !Number.isFinite(ans.value))} onClick={submit}>Submit final answer</button></div>)}
    </main>);
}
