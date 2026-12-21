import { createClient } from "@supabase/supabase-js";
import { createHash } from "crypto";
export const admin = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const hits = new Map<string, number[]>();
// Per-instance limiter. Use Upstash/Vercel KV for multi-instance production.
export function limited(key: string, max = 20, windowMs = 10_000) {
  const now = Date.now(), a = (hits.get(key) ?? []).filter(t => now - t < windowMs);
  a.push(now); hits.set(key, a); return a.length > max;
}

// Verifies a Supabase user JWT and returns a user-scoped client (RLS applies) if the user is a host/owner.
export async function hostFrom(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace("Bearer ", "");
  if (!token) return null;
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data: u } = await db.auth.getUser(token);
  if (!u.user) return null;
  const { data: a } = await db.from("admins").select("role").eq("user_id", u.user.id).maybeSingle();
  return a ? db : null;
}
