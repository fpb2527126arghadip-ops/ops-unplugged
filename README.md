# Operations Unplugged: start here

Folder layout (keep it as is):
- `schema.sql`: run once in a NEW Supabase project (SQL Editor).
- `question_bank.json`, `question_bank_extras.json`: the questions (loaded by the seed step).
- `ops-unplugged/`: the web app (host, display, participant portals).

## Run it
1. Supabase: create a project. SQL Editor: paste and run all of `schema.sql`.
2. Supabase: Authentication > Users > Add user (email + password, auto-confirm). Then run in the SQL Editor:
   `insert into admins(user_id, role) select id, 'owner' from auth.users where email = 'YOUR_EMAIL';`
3. In `ops-unplugged/`: copy `.env.example` to `.env.local` and fill the project URL, anon key and service_role key (Project Settings > API). Never share the service_role key.
4. Needs Node.js 20.6 or newer. In `ops-unplugged/` run:
   `npm install`, then `npm run seed`, then `npm run dev -- -H 0.0.0.0`
5. Open `http://YOUR-LAPTOP-IP:3000/host` (not localhost, so phone QR codes work), sign in, create a session.
   Projector: `/display?pin=PIN`. Phones: scan the QR code.
6. For the real event deploy to Vercel (import the `ops-unplugged` folder, add the same 3 env vars) and use that address.

## What was tested (and what was not)
Tested: TypeScript typecheck and production build pass; schema applies to PostgreSQL 16; scoring (single, numeric with units and tolerance, sequence partial credit, multi-select partial credit, poll unscored), duplicate-submission blocking, leaderboard totals, counts-only display stats, and row-level security (anonymous users, non-admins and viewers cannot read answer keys or write).
NOT tested: the running web app against a real Supabase project, realtime sync, multiple phones, reconnection, QR scanning, sound, projector readability, CSV export, image upload, and Vercel deployment. Do a full dry run with 3 to 4 phones before the event.

## Known limitations
No drag-and-drop (tap arrows only); the editor changes only time, points and one photo per question; photos are not included (use images you have rights to); the rate limiter is per server instance; a 6-digit PIN can be guessed by brute force; the welcome montage is not built. Event documents (script, SOP, scoring, concept guide, manuals, offline kit) are in the separate Event Pack document.

