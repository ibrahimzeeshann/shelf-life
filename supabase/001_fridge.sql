-- Run once on a fresh Supabase project, as the project database owner.
begin;
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null
);
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  invite_code text unique not null default upper(left(replace(gen_random_uuid()::text,'-',''),12)),
  created_by uuid not null references public.profiles,
  created_at timestamptz not null default now()
);
create table public.household_members (
  household_id uuid references public.households on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (household_id,user_id)
);
create index memberships_by_user on public.household_members(user_id);
create table public.items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households on delete cascade,
  name text not null check(length(trim(name)) between 1 and 100),
  quantity numeric(10,2) not null check(quantity >= 0),
  unit text not null check(length(trim(unit)) between 1 and 24),
  expires_on date, added_by uuid not null references public.profiles,
  created_at timestamptz not null default now()
);
create index items_by_household on public.items(household_id);
create function public.new_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.profiles values (new.id,coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'),''),'Roommate'));
  return new;
end $$;
create trigger profile_on_signup after insert on auth.users for each row execute function public.new_profile();
insert into public.profiles select id,coalesce(nullif(trim(raw_user_meta_data->>'display_name'),''),'Roommate') from auth.users;
alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.items enable row level security;
revoke all on public.profiles,public.households,public.household_members,public.items from public,anon,authenticated;
grant select on public.profiles,public.households,public.household_members,public.items to authenticated;
grant insert (household_id,name,quantity,unit,expires_on,added_by) on public.items to authenticated;
create policy own_profile on public.profiles for select using(id=auth.uid());
create policy own_memberships on public.household_members for select using(user_id=auth.uid());
create policy member_fridges on public.households for select using(id in (select household_id from public.household_members));
create policy member_items on public.items for select using(household_id in (select household_id from public.household_members));
create policy add_item on public.items for insert with check(added_by=auth.uid() and quantity>0 and household_id in (select household_id from public.household_members));
create function public.create_fridge(fridge_name text) returns uuid language plpgsql security definer set search_path='' as $$
declare fridge uuid;
begin
  insert into public.households(name,created_by) values(trim(fridge_name),auth.uid()) returning id into fridge;
  insert into public.household_members(household_id,user_id) values(fridge,auth.uid());
  return fridge;
end $$;
create function public.join_fridge(code text) returns uuid language plpgsql security definer set search_path='' as $$
declare fridge uuid;
begin
  select id into fridge from public.households where invite_code=upper(trim(code));
  if fridge is null then raise exception 'Unknown invite code' using errcode='P0002'; end if;
  insert into public.household_members(household_id,user_id) values(fridge,auth.uid()) on conflict do nothing;
  return fridge;
end $$;
create function public.use_item(item_id uuid, amount numeric, use_all boolean) returns numeric language plpgsql security definer set search_path='' as $$
declare stock public.items%rowtype;
begin
  select i.* into stock from public.items i join public.household_members m on m.household_id=i.household_id
    where i.id=item_id and m.user_id=auth.uid() for update of i;
  if not found then raise exception 'Item unavailable' using errcode='P0002'; end if;
  if use_all is true then stock.quantity:=0;
  else
    if amount is null or amount<=0 or round(amount,2)<>amount then raise exception 'Invalid amount' using errcode='22023'; end if;
    if amount>stock.quantity then raise exception 'Insufficient quantity' using errcode='P0001'; end if;
    stock.quantity:=stock.quantity-amount;
  end if;
  update public.items set quantity=stock.quantity where id=item_id;
  return stock.quantity;
end $$;
revoke all on function public.new_profile(),public.create_fridge(text),public.join_fridge(text),public.use_item(uuid,numeric,boolean) from public,anon,authenticated;
grant execute on function public.create_fridge(text),public.join_fridge(text),public.use_item(uuid,numeric,boolean) to authenticated;
commit;
