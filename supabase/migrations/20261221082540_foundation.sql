-- Apply once to a fresh Supabase project. No catalog data is bundled.
create table public.app_users (
 id uuid primary key default gen_random_uuid(),
 auth_id uuid unique references auth.users(id) on delete cascade,
 kind text not null check (kind in ('customer','eval')),
 created_at timestamptz not null default now(),
 unique (id,kind),
 check ((kind='customer' and auth_id is not null and auth_id=id) or (kind='eval' and auth_id is null))
);
create table public.profiles (
 user_id uuid primary key references public.app_users on delete cascade,
 city text not null check (length(trim(city)) between 2 and 80),
 address text check (length(trim(address)) between 5 and 300),
 diet text not null check (diet in ('veg','jain','eggetarian','nonveg')),
 allergens text[] not null default '{}' check (cardinality(allergens)<=32 and array_position(allergens,null) is null),
 budget_paise integer not null check (budget_paise between 1 and 1000000000)
);
create table public.eval_identities (
 user_id uuid primary key,
 kind text not null default 'eval' check (kind='eval'),
 foreign key (user_id,kind) references public.app_users(id,kind) on delete cascade
);
create table public.eval_tokens (
 digest text primary key check (digest ~ '^[0-9a-f]{64}$'),
 user_id uuid not null unique references public.eval_identities on delete cascade,
 expires_at timestamptz not null default now()+interval '24 hours',
 revoked_at timestamptz
);
create index eval_tokens_expiry on public.eval_tokens(expires_at);

create function public.register_customer() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.app_users(id,auth_id,kind) values (new.id,new.id,'customer');
 return new;
end;
$$;
revoke all on function public.register_customer() from public, anon, authenticated;
create trigger register_customer after insert on auth.users
for each row execute function public.register_customer();

create function public.issue_eval(p_city text,p_diet text,p_allergens text[],p_budget integer,p_digest text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare principal uuid;
begin
 insert into public.app_users(kind) values ('eval') returning id into principal;
 insert into public.eval_identities(user_id) values (principal);
 insert into public.profiles(user_id,city,diet,allergens,budget_paise)
 values (principal,p_city,p_diet,p_allergens,p_budget);
 insert into public.eval_tokens(digest,user_id) values (p_digest,principal);
 return principal;
end;
$$;
revoke all on function public.issue_eval(text,text,text[],integer,text) from public, anon, authenticated;
grant execute on function public.issue_eval(text,text,text[],integer,text) to service_role;

-- Provisional catalog. Source IDs stay textual until the official formats are known.
create table public.restaurants (
 id text primary key, name text not null, city text not null, cuisine text not null,
 description text, latitude numeric not null check(latitude between -90 and 90),
 longitude numeric not null check(longitude between -180 and 180),
 rating numeric check(rating between 0 and 5), opens time not null, closes time not null
);
create index restaurants_search on public.restaurants(city,cuisine);
create table public.menu_items (
 id text primary key, restaurant_id text not null references public.restaurants,
 name text not null, price_paise integer not null check(price_paise>0),
 kind text check(kind in ('veg','egg','meat')), jain boolean, allergens text[],
 prep_minutes integer not null check(prep_minutes>0),
 check (jain is not true or kind is not distinct from 'veg')
);
create index menu_by_restaurant on public.menu_items(restaurant_id,price_paise);

create table public.carts (
 id uuid primary key default gen_random_uuid(), user_id uuid not null unique references public.app_users,
 revision bigint not null default 0 check(revision>=0), unique(id,user_id)
);
create table public.cart_items (
 cart_id uuid not null references public.carts on delete cascade,
 item_id text not null references public.menu_items,
 quantity integer not null check(quantity>0), primary key(cart_id,item_id)
);
create index cart_items_menu on public.cart_items(item_id);
create table public.order_confirmations (
 id uuid primary key default gen_random_uuid(), user_id uuid not null,
 cart_id uuid not null, cart_revision bigint not null check(cart_revision>=0),
 total_paise integer not null check(total_paise>0),
 created_at timestamptz not null default now(), expires_at timestamptz not null,
 extra_approved_at timestamptz, consumed_at timestamptz,
 foreign key(cart_id,user_id) references public.carts(id,user_id),
 unique(id,user_id,total_paise),
 check(expires_at>created_at),
 check(consumed_at is null or (consumed_at>=created_at and consumed_at<expires_at
 and (total_paise<=200000 or extra_approved_at between created_at and consumed_at and extra_approved_at is not null)))
);
create index confirmations_by_cart on public.order_confirmations(cart_id,user_id,cart_revision);
create type public.delivery_status as enum ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED');
create table public.orders (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.app_users,
 confirmation_id uuid not null unique, total_paise integer not null check(total_paise>0),
 foreign key(confirmation_id,user_id,total_paise) references public.order_confirmations(id,user_id,total_paise),
 status public.delivery_status not null default 'PLACED', created_at timestamptz not null default now()
);
create index orders_by_user on public.orders(user_id,created_at desc);
create table public.order_items (
 order_id uuid not null references public.orders,
 item_id text not null references public.menu_items, name text not null,
 unit_paise integer not null check(unit_paise>0), quantity integer not null check(quantity>0),
 primary key(order_id,item_id)
);
create index order_items_menu on public.order_items(item_id);
create table public.order_status_history (
 order_id uuid not null references public.orders, status public.delivery_status not null,
 recorded_at timestamptz not null default now(), primary key(order_id,status)
);

-- Supabase can grant API roles access by default. Reset only this migration's relations.
do $$
declare relation text;
begin
 foreach relation in array array['app_users','profiles','eval_identities','eval_tokens','restaurants','menu_items','carts','cart_items','order_confirmations','orders','order_items','order_status_history']
 loop
  execute format('alter table public.%I enable row level security',relation);
  execute format('revoke all on public.%I from public,anon,authenticated',relation);
  execute format('grant select,insert,update on public.%I to service_role',relation);
 end loop;
end;
$$;
grant select,insert,update on public.profiles to authenticated;
create policy own_profile on public.profiles for all to authenticated
 using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()) and address is not null);
grant select on public.carts,public.cart_items,public.orders,public.order_items,public.order_status_history to authenticated;
create policy own_cart on public.carts for select to authenticated using(user_id=(select auth.uid()));
create policy own_order on public.orders for select to authenticated using(user_id=(select auth.uid()));
create policy own_cart_items on public.cart_items for select to authenticated
 using(exists(select 1 from public.carts c where c.id=cart_id and c.user_id=(select auth.uid())));
create policy own_order_items on public.order_items for select to authenticated
 using(exists(select 1 from public.orders o where o.id=order_id and o.user_id=(select auth.uid())));
create policy own_status on public.order_status_history for select to authenticated
 using(exists(select 1 from public.orders o where o.id=order_id and o.user_id=(select auth.uid())));
