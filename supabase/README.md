# Supabase setup

Run these migrations in order with the Supabase CLI or SQL editor:

1. `supabase/migrations/202611270001_lwazi_core.sql`
2. `supabase/migrations/202611270002_lwazi_vault.sql`
3. `supabase/migrations/202611270003_lwazi_verified_listings.sql`

Enable Anonymous sign-ins in **Authentication > Providers** before cloud sync is used.
