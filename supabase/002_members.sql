begin;

create table public.item_usage (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  user_id uuid not null references public.profiles,
  item_name text not null,
  quantity numeric(10,2) not null check (quantity > 0),
  unit text not null,
  taken_at timestamptz not null default now()
);
create index usage_by_household_week on public.item_usage (household_id, taken_at desc);
alter table public.item_usage enable row level security;
revoke all on public.item_usage from public, anon, authenticated;

-- use_item holds the item lock. OLD and NEW are the actual quantities,
-- including when two roommates use the same item or one chooses Use all.
create function public.log_item_usage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.item_usage (household_id, user_id, item_name, quantity, unit)
  values (old.household_id, auth.uid(), old.name, old.quantity - new.quantity, old.unit);
  return new;
end $$;
revoke all on function public.log_item_usage() from public, anon, authenticated;
create trigger item_quantity_used after update of quantity on public.items
for each row when (new.quantity < old.quantity and auth.uid() is not null)
execute function public.log_item_usage();

create function public.fridge_members(fridge uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  zone constant text := 'America/New_York';
  monday date := date_trunc('week', now() at time zone zone)::date;
begin
  if not exists (select 1 from public.household_members
                 where household_id = fridge and user_id = auth.uid()) then
    raise exception 'Fridge unavailable' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'monday', monday,
    'members', coalesce((
      select jsonb_agg(p.display_name order by lower(p.display_name), p.id)
      from public.household_members m join public.profiles p on p.id = m.user_id
      where m.household_id = fridge
    ), '[]'::jsonb),
    'usage', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', u.id, 'member', p.display_name, 'item', u.item_name,
        'quantity', u.quantity, 'unit', u.unit, 'day', (u.taken_at at time zone zone)::date
      ) order by u.taken_at desc, u.id)
      from public.item_usage u join public.profiles p on p.id = u.user_id
      where u.household_id = fridge and u.taken_at >= (monday::timestamp at time zone zone)
    ), '[]'::jsonb)
  );
end $$;
revoke all on function public.fridge_members(uuid) from public, anon, authenticated;
grant execute on function public.fridge_members(uuid) to authenticated;
commit;
