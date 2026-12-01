-- A personal recovery code per household member: it does not expire, can be used again on any
-- device, and is replaced (the old one stops working) whenever the member creates a new one.
create table if not exists public.household_member_recovery_codes (
  member_id uuid primary key references public.household_members (id) on delete cascade,
  code_hash text not null unique,
  created_at timestamptz not null default now()
);

alter table public.household_member_recovery_codes enable row level security;

-- Only the server (service role) reads or writes recovery codes; no client access at all.
revoke all on public.household_member_recovery_codes from anon, authenticated;
grant all privileges on public.household_member_recovery_codes to service_role;
