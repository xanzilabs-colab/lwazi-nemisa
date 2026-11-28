# Lwazi web app

Lwazi is a mobile-first Next.js app with static export for web hosting and future Capacitor packaging. It calls the AI service for checks, eligibility, stamps and Radar; local checklists, profiles and scrubbed history are saved in IndexedDB.

## Run locally

From `apps/web`:

```powershell
npm install
npm run dev
```

The AI service defaults to `http://localhost:8000`. Configure its address in Settings or set `NEXT_PUBLIC_API_BASE` in `.env.local`.

## Supabase setup

1. Copy your Supabase project URL and **anon/publishable key** into `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local`.
2. Enable anonymous sign-ins in Supabase Auth.
3. Run the SQL migration in `supabase/migrations/` in your Supabase project.
4. Restart the Next.js development server. Profile, checklist, and scrubbed check-history sync is optional; the local app works without Supabase.

Never put a Supabase service-role/secret key in `.env.local` or any `NEXT_PUBLIC_*` variable. The private Storage bucket is only for user-requested JSON backups; poster images and identity documents are not uploaded to Supabase.

To enable the limited offline text check, copy the trained `vula_scam_model.json` into `public/models/`. Until that model file is installed, Lwazi explicitly reports that offline checking is not installed.

## Standalone single-file app

`public/vula-standalone.html` is a self-contained interactive version of the earlier VULA workflows. It is separate from the Lwazi Next.js interface and is copied to `out/vula-standalone.html` during builds.

Open the HTML directly for its local profile, check history, checklists, business planner, and limited offline text checks. For API-backed checks, study suggestions, stamp verification, Radar, issuer tools, and optional Supabase sync, open it from a web server and configure the service addresses in Settings. The configured API must allow that page's origin through CORS. Supabase sync uses the anon/publishable key and the same migration and anonymous-auth setup above; it stores only scrubbed checks, profile data, and checklists. Browser storage is device-local and is not a secure place for secrets, so do not save an admin token on a shared device or use a Supabase service-role/secret key.

The standalone file is a separate implementation, not a generated copy of the Next.js interface. Changes to Next.js components do not automatically change this file; update and test both when behavior is intended to match.

## Validate and export

```powershell
npm run lint
npx tsc --noEmit
npm run build
```

`npm run build` produces the static site in `out/`. See `docs/CAPACITOR.md` at the repository root before creating an Android app.
