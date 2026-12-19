-- One opt-in connection per household member. Google credentials never go to browsers.
create table if not exists public.household_google_calendars (
  member_id uuid primary key references public.household_members (id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  mode text not null check (mode in ('busy', 'titles')),
  calendar_id text,
  refresh_token text not null,
  check (mode <> 'busy' or calendar_id is not distinct from 'primary')
);

alter table public.household_google_calendars enable row level security;
revoke all on public.household_google_calendars from public, anon, authenticated;
grant select, insert, update, delete on public.household_google_calendars to service_role;
