# Supabase setup

Run the numbered SQL migration(s) in this folder in the Supabase SQL Editor or with the Supabase CLI. The initial migration creates:

- `profiles`, `check_history`, `checklists`, and `reminders`
- Row-level security policies scoped to `auth.uid()` for the `authenticated` role
- A private `user-exports` Storage bucket with per-user-folder read/write/delete policies

Lwazi uses Supabase anonymous Auth so each browser gets an isolated user ID without a sign-up screen. Anonymous identities are tied to the browser session and are not recoverable on another device. Enable **Allow anonymous sign-ins** in Supabase Auth before configuring the app.

Only the project URL and anon/publishable key belong in the browser app. Never expose a service-role key. The app does not upload poster screenshots, raw poster text, identity documents, phone numbers, or training data. The optional JSON backup contains the local profile, checklists, and already-scrubbed check history.

The Storage bucket is private. Every object path must start with the owner's user UUID, for example `<auth.uid()>/vula-backup-....json`; the migration enforces this with Storage RLS policies and limits the bucket to 1 MB JSON files.
