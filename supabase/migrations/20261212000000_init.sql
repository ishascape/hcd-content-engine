-- HealthCare Direct content engine: initial schema.
-- Each collection is a table of JSON documents. The app talks to these tables
-- only from the server with the service role key; RLS is enabled with no
-- public policies, so the anon key cannot read or write them from a browser.

create extension if not exists pgcrypto;

do $$
declare t text;
begin
  foreach t in array array[
    'brands','company','products','assets','posts','post_versions','campaigns',
    'conversations','agent_runs','jobs','audit_events','feedback_events',
    'import_runs','creative_preferences'
  ] loop
    execute format('create table if not exists public.%I (
      id text primary key,
      doc jsonb not null,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create index if not exists %I on public.%I (created_at)', t || '_created_idx', t);
  end loop;
end $$;

-- Expression indexes for the filters the app uses.
create index if not exists posts_status_idx on public.posts ((doc->>'status'));
create index if not exists posts_conversation_idx on public.posts ((doc->>'conversationId'));
create index if not exists posts_campaign_idx on public.posts ((doc->>'campaignId'));
create index if not exists post_versions_post_idx on public.post_versions ((doc->>'postId'));
create index if not exists assets_product_idx on public.assets ((doc->>'productId'));
create index if not exists assets_kind_idx on public.assets ((doc->>'kind'));
create index if not exists agent_runs_job_idx on public.agent_runs ((doc->>'jobId'));
create index if not exists audit_entity_idx on public.audit_events ((doc->>'entityId'));
create index if not exists products_status_idx on public.products ((doc->>'status'));

-- The audit log is append-only, even for the service role.
create or replace function public.audit_events_immutable() returns trigger language plpgsql as $$
begin
  raise exception 'audit_events is append-only';
end $$;
drop trigger if exists audit_events_no_update on public.audit_events;
create trigger audit_events_no_update before update or delete on public.audit_events
  for each row execute function public.audit_events_immutable();

-- User roles. Rows are created by an admin; new sign-ups default to viewer.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  role text not null default 'viewer' check (role in ('admin','marketer','reviewer','viewer')),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles for select using (auth.uid() = id);

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name) values (new.id, new.raw_user_meta_data->>'full_name') on conflict do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Private bucket for product photos, renders and documents.
insert into storage.buckets (id, name, public) values ('content-engine', 'content-engine', false) on conflict (id) do nothing;
