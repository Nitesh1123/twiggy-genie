-- Additive hardening for the dedicated development schema.
-- Grant schema access explicitly even when Data API auto-grants are off.
grant usage on schema public to authenticated, service_role;
grant select, insert, update on public.profiles to authenticated;
grant select on public.carts, public.cart_items, public.orders,
 public.order_items, public.order_status_history to authenticated;
grant execute on function public.issue_eval(text,text,text[],integer,text) to service_role;
grant execute on function public.seed_catalog(jsonb,jsonb) to service_role;

-- Set both fields on insert even when JSON recordset imports supply SQL nulls.
create function public.stamp_twiggy_row() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
 if tg_op = 'INSERT' then
   new.created_at := now();
 else
   new.created_at := old.created_at;
 end if;
 new.updated_at := now();
 return new;
end;
$$;
revoke all on function public.stamp_twiggy_row() from public, anon, authenticated;
do $$
declare rel text;
begin
 foreach rel in array array['app_users','profiles','eval_identities','eval_tokens','restaurants','menu_items','carts','cart_items','order_confirmations','orders','order_items','order_status_history']
 loop
  execute format('alter table public.%I add column if not exists created_at timestamptz not null default now(), add column updated_at timestamptz not null default now()',rel);
  execute format('create trigger stamp_twiggy_row before insert or update on public.%I for each row execute function public.stamp_twiggy_row()',rel);
 end loop;
end;
$$;

-- A preview can transition to consumed once. Day 2 must also lock the cart,
-- recheck eligibility and create the order within that transaction.
create function public.protect_twiggy_preview() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
 if old.consumed_at is not null or
  (old.id,old.user_id,old.cart_id,old.cart_revision,old.total_paise,old.expires_at)
   is distinct from
  (new.id,new.user_id,new.cart_id,new.cart_revision,new.total_paise,new.expires_at) then
   raise exception 'Confirmation cannot be changed';
 end if;
 if new.consumed_at is not null then
   new.consumed_at := clock_timestamp();
 end if;
 return new;
end;
$$;
revoke all on function public.protect_twiggy_preview() from public, anon, authenticated;
create trigger protect_twiggy_preview before update on public.order_confirmations
for each row execute function public.protect_twiggy_preview();
create index confirmations_by_owner on public.order_confirmations(user_id,expires_at)
 where consumed_at is null;

-- Accounts that registered before the signup trigger need only an identity.
insert into public.app_users(id, auth_id, kind)
select id, id, 'customer' from auth.users
on conflict(id) do nothing;
