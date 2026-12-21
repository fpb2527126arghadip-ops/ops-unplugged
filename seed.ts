// Splits question_bank.json into public payload / protected key. Shuffles sequence items
// so the order in game_state never reveals the answer.
import { readFileSync, existsSync } from "fs";
import { createClient } from "@supabase/supabase-js";
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const bank = [...JSON.parse(readFileSync("../question_bank.json", "utf8")).questions,
  ...(existsSync("../question_bank_extras.json") ? JSON.parse(readFileSync("../question_bank_extras.json", "utf8")).questions : [])];
const names = ["The Hidden Operations","What's Your Call?","Behind the Scenes","The Numbers Behind It","The Operations Showdown","The Final Call"];
const themes = ["Operations is everywhere.","You are the Operations Manager.","How does it actually work?","Decode the mathematics of everyday operations.","Think fast. Decide smart.","Tie-breakers"];
const shuffle = <T,>(a: T[]) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
(async () => {
  await db.from("rounds").upsert(names.map((n, i) => ({ id: i + 1, position: i + 1, name: n, theme: themes[i] })));
  let pos = 0;
  for (const q of bank) {
    const pub: any = { type: q.type, scenario: q.scenario, prompt: q.prompt, visual: q.visual, reasoning: !!q.reason_pts, poll: q.scored === false };
    const { data: ex } = await db.from("questions").select("public_payload").eq("id", q.id).maybeSingle();
    if (ex?.public_payload?.image) pub.image = ex.public_payload.image;   // keep uploaded photos when re-seeding
    let key: any = q.key ?? {}, tol = 0;
    if (q.type === "sequence") {
      const order: number[] = shuffle<number>(q.items.map((_: any, i: number) => i));         // order[j] = original index shown at slot j
      pub.items = order.map((o: number) => q.items[o]);
      key = q.items.map((_: any, p: number) => order.indexOf(p));            // key[p] = displayed index that belongs at position p
    } else if (q.options) pub.options = q.options;
    if (q.type === "numeric") {
      tol = q.key.tol ?? 0;
      pub.units = q.key.accept ? q.key.accept.map((a: any) => a.unit) : [q.key.unit];
      key = q.key.accept ? { accept: q.key.accept } : { value: q.key.value, unit: q.key.unit };
    }
    const { error: e1 } = await db.from("questions").upsert({ id: q.id, round_id: q.round, position: ++pos, qtype: q.type, scored: q.scored !== false,
      sec: q.sec, pts: q.pts, reason_pts: q.reason_pts ?? 0, public_payload: pub,
      explanation: { why: q.why, concept: q.concept, implication: q.implication, takeaway: q.takeaway, formula: q.formula ?? null, model: q.model ?? null } });
    const { error: e2 } = await db.from("answer_keys").upsert({ question_id: q.id, key, tolerance: tol, rubric: q.rubric ?? null });
    if (e1 || e2) throw e1 ?? e2;
  }
  console.log("Seeded", bank.length, "questions");
})();
