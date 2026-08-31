-- ============================================================================
-- Nimbus — optional Supabase persistence schema
-- ============================================================================
--
-- Nimbus does NOT require Supabase. This schema is only needed if you want the
-- POST /api/runs route to persist simulation runs. Apply it with:
--
--   psql "$SUPABASE_DB_URL" -f supabase/schema.sql
--
-- or paste it into the Supabase SQL editor.
--
-- The /api/runs route talks to PostgREST using the service-role key from the
-- server environment only. No authentication is layered on top.
-- ============================================================================

create extension if not exists "pgcrypto";

create table if not exists public.simulation_runs (
  id                uuid primary key default gen_random_uuid(),
  created_at        timestamptz not null default now(),
  controller_mode   text not null check (controller_mode in ('naive', 'reactive', 'nimbus')),
  event_type        text,
  final_battery_pct numeric(5, 2),
  result_summary    text,
  telemetry_json    jsonb
);

create index if not exists simulation_runs_created_at_idx
  on public.simulation_runs (created_at desc);

create index if not exists simulation_runs_controller_mode_idx
  on public.simulation_runs (controller_mode);

-- Row Level Security: enabled, with no public policies. The service-role key
-- used by the server route bypasses RLS; browser clients get nothing.
alter table public.simulation_runs enable row level security;
