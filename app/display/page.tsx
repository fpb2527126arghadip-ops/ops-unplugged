"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { QRCodeSVG } from "qrcode.react";
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
const CONCEPTS = ["Inventory management", "Facility location", "Scheduling", "Capacity planning", "Bottlenecks", "Process mapping", "Takt time", "Productivity", "Capacity utilization"];

export default function Display() {
  const [sid, setSid] = useState(""); const [pin, setPin] = useState("");
  const [gs, setGs] = useState<any>(null); const [st, setSt] = useState<any>({}); const [left, setLeft] = useState(0);
  const [on, setOn] = useState(false); const onRef = useRef(false); const ac = useRef<AudioContext | null>(null);
  const [moves, setMoves] = useState<Record<string, number>>({}); const lastRank = useRef<Record<string, number>>({}); const lastJson = useRef("");

  const tone = useCallback((notes: [number, number][], type: OscillatorType = "sine") => {   // original synthesized cues, no audio files
    const c = ac.current; if (!onRef.current || !c) return; let t = c.currentTime;
    for (const [f, d] of notes) { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(g).connect(c.destination); o.start(t); o.stop(t + d); t += d; }
  }, []);
  const toggleSound = () => { if (!ac.current) ac.current = new AudioContext(); onRef.current = !onRef.current; setOn(onRef.current); };

  useEffect(() => { const p = new URLSearchParams(location.search).get("pin") ?? ""; setPin(p);
    if (p) sb.rpc("session_by_pin", { p_pin: p }).then(r => r.data && setSid(r.data as string)); }, []);
  useEffect(() => {
    if (!sid) return;
    const load = () => sb.from("game_state").select("*").eq("session_id", sid).single().then(r => r.data && setGs(r.data));
    load(); const ch = sb.channel("disp").on("postgres_changes", { event: "*", schema: "public", table: "game_state", filter: `session_id=eq.${sid}` },
      p => setGs(p.new)).subscribe(s => s === "SUBSCRIBED" && load());
    const poll = setInterval(() => sb.rpc("display_stats", { p_session: sid }).then(r => r.data && setSt(r.data)), 2000);
    return () => { sb.removeChannel(ch); clearInterval(poll); };
  }, [sid]);
  useEffect(() => { const t = setInterval(() => setLeft(gs?.deadline ? Math.max(0, Math.ceil((Date.parse(gs.deadline) - Date.now()) / 1000)) : 0), 250); return () => clearInterval(t); }, [gs?.deadline]);

  const phase = gs?.phase;
  useEffect(() => {   // sound cues per phase
    if (phase === "intro") tone([[523, .15], [659, .15], [784, .3]]);
    if (phase === "reveal") tone([[784, .12], [988, .25]]);
    if (phase === "closed") tone([[196, .4]], "sawtooth");
    if (phase === "finale") tone([[523, .15], [659, .15], [784, .15], [1047, .5]]);
  }, [phase, tone]);
  useEffect(() => { if (phase === "question" && left > 0 && left <= 5) tone([[880, .08]], "square"); }, [left, phase, tone]);
  useEffect(() => {   // rank movement, computed only when the published board really changes
    const b = gs?.leaderboard, j = JSON.stringify(b ?? null); if (!b || j === lastJson.current) return; lastJson.current = j;
    const cur = Object.fromEntries(b.map((r: any) => [r.name, r.rank])); const m: Record<string, number> = {};
    for (const n in cur) if (lastRank.current[n]) m[n] = lastRank.current[n] - cur[n];
    setMoves(m); lastRank.current = cur;
  }, [gs?.leaderboard]);

  const q = gs?.public_payload, rv = gs?.reveal, board: any[] = gs?.leaderboard ?? [];
  const shell = "h-screen w-screen overflow-hidden bg-[#0B1B3A] text-white flex flex-col";
  const Head = (
    <header className="flex items-center justify-between px-14 py-5 border-b border-white/10">
      <div className="text-xl tracking-widest uppercase text-[#4DA3FF]">Indus Business Academy · Operations Club · Operations Week</div>
      <button onClick={toggleSound} className="text-lg px-4 py-1 rounded-full border border-white/30">{on ? "🔊 Sound on" : "🔇 Enable sound"}</button></header>);

  if (!sid) return <main className={shell}>{Head}<div className="m-auto text-4xl">Open <code className="text-[#FFC400]">/display?pin=XXXXXX</code></div></main>;
  const total = st.teams ?? 0, sub = st.submitted ?? 0;
  const paused = gs?.paused_remaining_ms != null;
  const timerCls = left <= 10 && left > 0 ? "text-red-400 animate-pulse" : "text-[#FFC400]";

  return (
    <main className={shell}>{Head}
      <section className="flex-1 px-14 py-8 flex flex-col justify-center transition-opacity duration-500">
        {(phase === "lobby" || !phase) && <div className="grid grid-cols-2 gap-16 items-center">
          <div><h1 className="text-8xl font-black leading-none text-[#FFC400]">OPERATIONS<br />UNPLUGGED</h1>
            <p className="mt-6 text-3xl">Discover the Extraordinary Operations Behind Your Ordinary Day.</p>
            <p className="mt-10 text-5xl"><span className="font-black text-[#FFC400]">{total}</span> teams joined</p>
            <div className="mt-4 flex flex-wrap gap-3">{(st.recent ?? []).map((n: string) => <span key={n} className="px-4 py-2 rounded-full bg-[#2F6BFF]/30 text-2xl">{n}</span>)}</div></div>
          <div className="text-center"><div className="inline-block bg-white p-5 rounded-2xl"><QRCodeSVG value={`${location.origin}/join?pin=${pin}`} size={330} /></div>
            <p className="mt-4 text-3xl">Game PIN</p><p className="text-8xl font-black tracking-widest text-[#FFC400]">{pin}</p></div></div>}

        {phase === "intro" && <div className="text-center"><p className="text-3xl text-[#4DA3FF] uppercase tracking-widest">Round {q?.round?.position}</p>
          <h1 className="text-9xl font-black text-[#FFC400] mt-4">{q?.round?.name ?? "Get ready"}</h1><p className="text-5xl mt-8">{q?.round?.theme}</p></div>}

        {phase === "question" && q && <div className="grid grid-cols-[1fr_auto] gap-12">
          <div>{q.poll && <p className="text-2xl font-bold text-[#4DA3FF] uppercase tracking-widest mb-3">What would you do? · Unscored poll</p>}<p className="text-3xl opacity-80 leading-snug">{q.scenario}</p><h2 className="text-6xl font-black mt-6 leading-tight">{q.prompt}</h2>
            {q.image ? <img src={q.image} alt={q.visual} className="mt-6 max-h-[36vh] rounded-2xl object-cover" /> : <div className="mt-6 inline-block px-5 py-3 rounded-xl border border-dashed border-[#4DA3FF]/60 text-xl text-[#4DA3FF]">Visual: {q.visual}</div>}
            {q.options && <div className="grid grid-cols-2 gap-4 mt-8">{q.options.map((o: string, i: number) => <div key={i} className="rounded-2xl bg-white/10 px-6 py-5 text-4xl"><b className="text-[#FFC400] mr-3">{"ABCD"[i]}</b>{o}</div>)}</div>}
            {q.items && <ol className="mt-8 grid grid-cols-2 gap-3 text-3xl">{q.items.map((o: string) => <li key={o} className="rounded-xl bg-white/10 px-5 py-3">{o}</li>)}</ol>}
            {q.type === "numeric" && <p className="mt-8 text-3xl text-[#4DA3FF]">Enter your answer on your device ({q.units?.join(" / ")}).</p>}
            {q.type === "text" && <p className="mt-8 text-3xl text-[#4DA3FF]">Write your answer on your device.</p>}</div>
          <div className="text-center"><div className={`text-[12rem] font-black font-mono leading-none ${timerCls}`}>{paused ? "⏸" : left}</div>
            <p className="text-2xl">{paused ? "Paused" : "seconds"}</p>
            <div className="mt-8 w-72 mx-auto h-4 rounded bg-white/10 overflow-hidden"><div className="h-full bg-[#2F6BFF] transition-all duration-700" style={{ width: total ? `${(100 * sub) / total}%` : 0 }} /></div>
            <p className="mt-2 text-3xl">{sub} / {total} submitted</p></div></div>}

        {phase === "closed" && !q?.poll && <h1 className="text-8xl font-black text-center">Submissions closed.<br /><span className="text-[#FFC400]">Eyes on the screen…</span></h1>}
        {phase === "closed" && q?.poll && <div className="max-w-5xl mx-auto w-full"><p className="text-3xl uppercase tracking-widest text-[#4DA3FF]">How the room voted</p>
          <h2 className="text-5xl font-black mt-2 mb-8">{q.prompt}</h2><div className="space-y-5">{q.options.map((o: string, i: number) => { const c = st.dist?.[String(i)] ?? 0; return <div key={i}>
            <div className="flex justify-between text-4xl"><span><b className="text-[#FFC400] mr-3">{"ABCD"[i]}</b>{o}</span><span>{c}</span></div>
            <div className="h-5 rounded bg-white/10 mt-1"><div className="h-full rounded bg-[#2F6BFF] transition-all duration-1000" style={{ width: `${sub ? (100 * c) / sub : 0}%` }} /></div></div>; })}</div>
          <p className="mt-8 text-3xl text-[#FFC400]">Ask a team: why did you choose that?</p></div>}

        {phase === "reveal" && rv && <div className="grid grid-cols-[1.2fr_1fr] gap-14">
          <div><p className="text-3xl text-[#4DA3FF] uppercase tracking-widest">{rv.poll ? "Recommended decision" : "Correct answer"}</p>
            <h2 className="text-6xl font-black text-[#FFC400] mt-2 leading-tight">{rv.answer}</h2>
            <p className="text-3xl mt-6 leading-snug">{rv.why}</p>
            {rv.formula && <p className="mt-5 inline-block px-5 py-3 rounded-xl bg-[#2F6BFF]/30 text-3xl font-mono">{rv.formula}</p>}
            <p className="text-2xl mt-6 opacity-80"><b className="text-[#FFC400]">Why it matters:</b> {rv.implication}</p>
            <p className="text-3xl mt-4 font-bold text-[#4DA3FF]">Takeaway: {rv.takeaway}</p></div>
          <div className="rounded-2xl bg-white/5 p-8"><p className="text-2xl uppercase tracking-widest text-[#4DA3FF]">{rv.concept}</p>
            <h3 className="text-3xl font-bold mt-6">How teams responded</h3>
            {q?.options && q.type !== "multi" ? <div className="mt-4 space-y-3">{q.options.map((o: string, i: number) => { const c = st.dist?.[String(i)] ?? 0; const pct = sub ? (100 * c) / Math.max(1, total) : 0;
              return <div key={i}><div className="flex justify-between text-2xl"><span className={o === rv.answer ? "text-[#FFC400] font-bold" : ""}>{o}</span><span>{c}</span></div>
                <div className="h-4 rounded bg-white/10"><div className={`h-full rounded transition-all duration-1000 ${o === rv.answer ? "bg-[#FFC400]" : "bg-[#2F6BFF]"}`} style={{ width: `${pct}%` }} /></div></div>; })}</div>
              : <p className="text-6xl font-black mt-6 text-[#FFC400]">{st.correct ?? 0}<span className="text-3xl text-white"> of {total} teams got it right</span></p>}</div></div>}

        {phase === "leaderboard" && <div><h1 className="text-6xl font-black text-[#FFC400] mb-6">Leaderboard</h1>
          <div className="relative" style={{ height: Math.min(board.length, 8) * 84 }}>{board.slice(0, 8).map(r => <div key={r.name} className="absolute left-0 right-0 flex items-center gap-6 rounded-2xl bg-white/10 px-8 text-4xl transition-all duration-1000" style={{ top: (r.rank - 1) * 84, height: 72 }}>
            <span className="w-14 font-black text-[#FFC400]">{r.rank}</span><span className="flex-1 truncate">{r.name}</span>
            <span className={`w-20 text-2xl ${(moves[r.name] ?? 0) > 0 ? "text-green-400" : (moves[r.name] ?? 0) < 0 ? "text-red-400" : "opacity-30"}`}>{(moves[r.name] ?? 0) > 0 ? `▲${moves[r.name]}` : (moves[r.name] ?? 0) < 0 ? `▼${-moves[r.name]}` : "–"}</span>
            <b className="w-28 text-right">{r.total}</b></div>)}</div></div>}

        {phase === "finale" && <div className="text-center"><p className="text-3xl uppercase tracking-widest text-[#4DA3FF]">Everyday Operations Champion</p>
          <h1 className="text-9xl font-black text-[#FFC400] animate-pulse mt-2">{board[0]?.name ?? "—"}</h1><p className="text-5xl mt-2">{board[0]?.total} points</p>
          <div className="flex justify-center gap-10 mt-8 text-4xl">{board.slice(1, 3).map(r => <div key={r.name} className="rounded-2xl bg-white/10 px-8 py-4"><span className="text-[#FFC400] font-black mr-3">{r.rank}</span>{r.name} · {r.total}</div>)}</div>
          <p className="mt-10 text-2xl opacity-80">Concepts you met today</p>
          <div className="flex flex-wrap justify-center gap-3 mt-3">{CONCEPTS.map(c => <span key={c} className="px-4 py-2 rounded-full border border-[#4DA3FF]/50 text-2xl">{c}</span>)}</div></div>}
      </section></main>);
}
