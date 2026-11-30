-- Shorts AI Studio · Supabase schema
-- Paste everything into Supabase → SQL Editor → New query → Run. Safe to run more than once.
-- Row Level Security is ON with no public policies: only the server (service role key, kept in
-- GitHub Secrets / Vercel env) can read or write. The browser never talks to these tables directly.

create table if not exists public.settings (
  id int primary key default 1,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint settings_single_row check (id = 1)
);

create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  slot_key text unique,                -- e.g. 2026-11-30T09:00 (America/Chicago). UNIQUE = no duplicate slot
  status text not null default 'generating'
    check (status in ('generating','pending_approval','approved','rejected','uploading','published','failed')),
  topic text,
  title text,
  language text,
  data jsonb not null default '{}'::jsonb   -- script, file paths, youtube_id, stats, credits, errors
);
create index if not exists videos_status_idx on public.videos (status);
create index if not exists videos_created_idx on public.videos (created_at desc);
-- a YouTube video id can only belong to one row (second guard against duplicate uploads)
create unique index if not exists videos_youtube_id_uq on public.videos ((data->>'youtube_id')) where data ? 'youtube_id' and data->>'youtube_id' is not null;

create table if not exists public.costs (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  provider text not null,
  usd numeric(12,6) not null default 0,
  detail text
);
create index if not exists costs_created_idx on public.costs (created_at desc);

create table if not exists public.errors (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  location text,
  message text,
  video_id uuid
);
create index if not exists errors_created_idx on public.errors (created_at desc);

-- OAuth refresh token for the YouTube channel. Server-only.
create table if not exists public.oauth_tokens (
  provider text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.settings enable row level security;
alter table public.videos enable row level security;
alter table public.costs enable row level security;
alter table public.errors enable row level security;
alter table public.oauth_tokens enable row level security;

insert into public.settings (id, data) values (1, '{}'::jsonb) on conflict (id) do nothing;

-- Private storage bucket for rendered videos and thumbnails (served to the dashboard via signed URLs).
insert into storage.buckets (id, name, public) values ('videos', 'videos', false) on conflict (id) do nothing;

-- Explicit grants: only the server role (service_role) may use these tables through the Data API.
-- anon/authenticated (browser roles) get nothing.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.settings, public.videos, public.costs, public.errors, public.oauth_tokens to service_role;
grant usage, select on all sequences in schema public to service_role;
revoke all on public.settings, public.videos, public.costs, public.errors, public.oauth_tokens from anon, authenticated;
