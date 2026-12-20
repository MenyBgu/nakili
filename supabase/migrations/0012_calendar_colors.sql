-- Existing connections keep working without a selected color.
alter table public.household_google_calendars
  add column color text,
  add column color_household_id uuid,
  add constraint calendar_color_valid check (color in ('red', 'blue', 'white')),
  add constraint calendar_color_has_household check ((color is null) = (color_household_id is null)),
  add constraint calendar_color_unique_per_household unique (color_household_id, color);

-- Keep the existing PostgREST relationship unambiguous during a rolling deploy.
create function public.check_calendar_color_household()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.color is not null and not exists (
    select 1 from public.household_members
    where id = new.member_id and household_id = new.color_household_id
  ) then
    raise foreign_key_violation using message = 'Calendar color must belong to the member household';
  end if;
  return new;
end;
$$;

create trigger check_calendar_color_household
before insert or update of color, color_household_id, member_id on public.household_google_calendars
for each row execute function public.check_calendar_color_household();

create function public.move_calendar_color_household()
returns trigger language plpgsql set search_path = '' as $$
begin
  update public.household_google_calendars
  set color_household_id = new.household_id
  where member_id = new.id and color is not null;
  return new;
end;
$$;

create trigger move_calendar_color_household
after update of household_id on public.household_members
for each row when (old.household_id is distinct from new.household_id)
execute function public.move_calendar_color_household();
