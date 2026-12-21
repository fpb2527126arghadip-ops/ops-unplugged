"use client";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { QRCodeSVG } from "qrcode.react";
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

export default function Host() {
  const [authed, setAuthed] = useState(false); const [cred, setCred] = useState({ email: "", password: "" });
  const [sessions, setSessions] = useState<any[]>([]); const [sel, setSel] = useState<string>("");
  const [qs, setQs] = useState<any[]>([]); const [teams, setTeams] = useState<any[]>([]); const [subs, setSubs] = useState<any[]>([]);
  const [gs, setGs] = useState<any>(null); const [board, setBoard] = useState<any[]>([]); const [msg, setMsg] = useState(""); const [name, setName] = useState("");
  const session = sessions.find(s => s.id === sel);
  const [cq, setCq] = useState(""); const [csec, setCsec] = useState(""); const [cpts, setCpts] = useState(""); const [file, setFile] = useState<File | null>(null);
  async function saveContent() {
    if (!cq) return; let imageUrl: string | undefined;
    if (file) {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 2097152) return setMsg("Image must be PNG, JPG or WebP under 2 MB");
      const path = `${cq}-${Date.now()}.${file.type.split("/")[1]}`;
      const { error } = await sb.storage.from("question-images").upload(path, file, { contentType: file.type }); if (error) return setMsg(error.message);
      imageUrl = sb.storage.from("question-images").getPublicUrl(path).data.publicUrl;
    }
    await call({ action: "question", questionId: cq, ...(csec ? { sec: +csec } : {}), ...(cpts ? { pts: +cpts } : {}), ...(imageUrl ? { imageUrl } : {}) }); setFile(null);
  }

  const refresh = useCallback(async () => {
    const { data: ss } = await sb.from("sessions").select("*").order("created_at", { ascending: false }); setSessions(ss ?? []);
    const { data: q } = await sb.from("questions").select("id,position,qtype,pts,sec,public_payload").order("position"); setQs(q ?? []);
    if (!sel) return;
    const [t, g, b] = await Promise.all([sb.from("teams").select("id,name,leader,members,last_seen").eq("session_id", sel),
      sb.from("game_state").select("*").eq("session_id", sel).single(), sb.from("leaderboard").select("team_id,name,total").eq("session_id", sel).order("total", { ascending: false })]);
    setTeams(t.data ?? []); setGs(g.data); setBoard(b.data ?? []);
    if (g.data?.question_id) { const { data: s } = await sb.from("submissions").select("id,team_id,answer,reasoning,submitted_at").eq("session_id", sel).eq("question_id", g.data.question_id); setSubs(s ?? []); } else setSubs([]);
  }, [sel]);
  useEffect(() => { sb.auth.getSession().then(r => setAuthed(!!r.data.session)); }, []);
  useEffect(() => { if (!authed) return; refresh(); const t = setInterval(refresh, 2000); return () => clearInterval(t); }, [authed, refresh]);

  async function call(body: any) {
    const { data } = await sb.auth.getSession();
    const r = await fetch("/api/host", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + data.session?.access_token }, body: JSON.stringify(body) });
    const d = await r.json(); setMsg(r.ok ? "" : d.error); await refresh(); return d;
  }
  async function login() { const { error } = await sb.auth.signInWithPassword(cred); error ? setMsg(error.message) : setAuthed(true); }

  const card = "rounded-xl bg-white/5 border border-white/10 p-4"; const b = "rounded-lg bg-[#FFC400] text-[#0B1B3A] font-bold px-3 py-2 text-sm"; const b2 = "rounded-lg bg-[#2F6BFF] font-bold px-3 py-2 text-sm";
  if (!authed) return (<main className="min-h-screen bg-[#0B1B3A] text-white p-8 max-w-sm mx-auto"><h1 className="text-2xl font-black text-[#FFC400] mb-4">Host login</h1>
    <input className="w-full mb-2 p-3 rounded text-black" placeholder="Email" onChange={e => setCred({ ...cred, email: e.target.value })} />
    <input type="password" className="w-full mb-3 p-3 rounded text-black" placeholder="Password" onChange={e => setCred({ ...cred, password: e.target.value })} />
    {msg && <p className="text-red-300 mb-2">{msg}</p>}<button className={b + " w-full"} onClick={login}>Sign in</button></main>);

  const curQ = qs.find(x => x.id === gs?.question_id); const submitted = new Set(subs.map(s => s.team_id)); const pending = teams.filter(t => !submitted.has(t.id));
  const joinUrl = typeof window !== "undefined" && session ? `${location.origin}/join?pin=${session.pin}` : "";
  return (
    <main className="min-h-screen bg-[#0B1B3A] text-white p-6 grid gap-4 lg:grid-cols-3">
      <header className="lg:col-span-3 flex flex-wrap items-center gap-3"><h1 className="text-2xl font-black text-[#FFC400]">Host Control Centre</h1>
        <select className="text-black p-2 rounded" value={sel} onChange={e => setSel(e.target.value)}><option value="">Select session</option>{sessions.map(s => <option key={s.id} value={s.id}>{s.name} ({s.pin})</option>)}</select>
        <input className="text-black p-2 rounded" placeholder="New session name" value={name} onChange={e => setName(e.target.value)} />
        <button className={b} onClick={async () => { const d = await call({ action: "create", name }); if (d.id) setSel(d.id); }}>Create</button>
        {sel && <a className={b2} href={"/host/analytics?sessionId=" + sel}>Analytics</a>}{msg && <span className="text-red-300">{msg}</span>}</header>
      {session && <>
        <section className={card}><h2 className="font-bold mb-2">Join details</h2>
          <p className="text-4xl font-black tracking-widest text-[#FFC400]">{session.pin}</p>
          <div className="bg-white p-2 inline-block rounded my-3"><QRCodeSVG value={joinUrl} size={150} /></div><p className="text-xs break-all opacity-70">{joinUrl}</p>
          <div className="flex gap-2 mt-3 flex-wrap"><button className={b2} onClick={() => call({ action: "registration", sessionId: sel, open: !session.registration_open })}>{session.registration_open ? "Close registration" : "Open registration"}</button>
            {[1, 2, 3, 4, 5, 6].map(r => <button key={r} className={b2} onClick={() => call({ action: "phase", sessionId: sel, phase: "intro", roundId: r })}>Intro R{r}</button>)}
            <button className={b2} onClick={() => call({ action: "phase", sessionId: sel, phase: "finale" })}>Finale</button></div>
          <h3 className="font-bold mt-4">Teams ({teams.length})</h3><ul className="text-sm max-h-40 overflow-auto">{teams.map(t => <li key={t.id}>{t.name} · {t.leader} · {t.members}</li>)}</ul></section>
        <section className={card}><h2 className="font-bold mb-2">Live question: {gs?.question_id ?? "none"} <span className="opacity-60 text-sm">({gs?.phase})</span></h2>
          <p className="text-3xl font-mono">{subs.length}/{teams.length} <span className="text-sm opacity-70">submitted</span></p>
          {pending.length > 0 && <p className="text-xs opacity-70 mt-1">Pending: {pending.map(t => t.name).join(", ")}</p>}
          <div className="flex gap-2 flex-wrap mt-3">{(["pause", "resume", "extend", "close", "reveal", "board"] as const).map(x => <button key={x} className={b} onClick={() => call({ action: x, sessionId: sel })}>{x === "extend" ? "+30s" : x === "board" ? "Publish leaderboard" : x[0].toUpperCase() + x.slice(1)}</button>)}</div>
          <h3 className="font-bold mt-4">Responses</h3><ul className="text-sm max-h-48 overflow-auto space-y-1">{subs.map(s => <li key={s.id} className="border-b border-white/10 pb-1">
            {teams.find(t => t.id === s.team_id)?.name}: <code>{JSON.stringify(s.answer)}</code> <span className="opacity-50">{new Date(s.submitted_at).toLocaleTimeString()}</span>
            {curQ?.qtype === "text" && <input type="number" min={0} max={curQ.pts} className="w-16 text-black rounded ml-2" placeholder={"0-" + curQ.pts} onBlur={e => e.target.value && call({ action: "gradeText", submissionId: s.id, points: +e.target.value })} />}
            {s.reasoning && <div className="opacity-80">“{s.reasoning}” <input type="number" min={0} max={5} className="w-14 text-black rounded ml-2" placeholder="0-5" onBlur={e => e.target.value && call({ action: "grade", submissionId: s.id, points: +e.target.value })} /></div>}</li>)}</ul></section>
        <section className={card}><h2 className="font-bold mb-2">Scores</h2><ol className="text-sm mb-3">{board.map((r, i) => <li key={r.team_id} className="flex justify-between"><span>{i + 1}. {r.name}</span><b>{r.total}</b></li>)}</ol>
          <h2 className="font-bold mb-2">Questions</h2><ul className="text-sm max-h-64 overflow-auto space-y-1">{qs.map(q => <li key={q.id} className="flex justify-between gap-2"><span className="truncate">{q.id} · {q.qtype} · {q.pts}pts</span>
            <button className={b2} onClick={() => call({ action: "launch", sessionId: sel, questionId: q.id })}>Launch</button></li>)}</ul></section>
        <section className={card + " lg:col-span-3"}><h2 className="font-bold mb-2">Content: time, points and photo (applies from the next launch)</h2>
          <div className="flex flex-wrap gap-3 items-center">
            <select className="text-black p-2 rounded" value={cq} onChange={e => { const q = qs.find(x => x.id === e.target.value); setCq(e.target.value); setCsec(q ? String(q.sec) : ""); setCpts(q ? String(q.pts) : ""); }}>
              <option value="">Choose question</option>{qs.map(q => <option key={q.id} value={q.id}>{q.id}{q.public_payload?.image ? " 🖼" : ""}</option>)}</select>
            <label className="text-sm">Seconds <input type="number" min={10} max={300} className="w-20 text-black rounded p-1" value={csec} onChange={e => setCsec(e.target.value)} /></label>
            <label className="text-sm">Points <input type="number" min={0} max={100} className="w-20 text-black rounded p-1" value={cpts} onChange={e => setCpts(e.target.value)} /></label>
            <input type="file" accept="image/png,image/jpeg,image/webp" className="text-sm" onChange={e => setFile(e.target.files?.[0] ?? null)} />
            <button className={b} onClick={saveContent} disabled={!cq}>Save</button></div>
          <p className="text-xs opacity-60 mt-2">Changing points after scoring does not re-score that question. Photos are public, so never put answers in an image.</p></section></>}
    </main>);
}
