-- Store the checked state of each shopping item separately from the display text.
-- Existing lists keep working: the application falls back to description lines.
alter table public.chores
  add column if not exists shopping_items jsonb not null default '[]'::jsonb;

alter table public.chores
  drop constraint if exists chores_shopping_items_check;

alter table public.chores
  add constraint chores_shopping_items_check
  check (jsonb_typeof(shopping_items) = 'array');

comment on column public.chores.shopping_items is
  'Shopping items as [{text, checked}] JSON objects; description remains a readable legacy fallback.';
