-- 07D. Apply after agent_sessions. No seed, scheduled deletion or model activation.
-- Require the expected application relations and RLS. The read-only preflight
-- also detects disabled Data API exposure or a stale PostgREST schema cache.
create function public.eval_import_ready()
returns boolean language sql stable security invoker set search_path='' as $$
 select count(*)=16 and bool_and(c.relrowsecurity)
 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
 where c.relkind='r' and (
   (n.nspname='public' and c.relname in ('app_users','profiles','eval_identities','eval_tokens',
    'restaurants','menu_items','carts','cart_items','order_confirmations','orders',
    'order_items','order_status_history'))
   or (n.nspname='twiggy_private' and c.relname in ('threads','requests','traffic','inference_gate'))
 );
$$;
revoke all on function public.eval_import_ready() from public,anon,authenticated;
grant execute on function public.eval_import_ready() to service_role;

-- Only the evaluation importer uses this write path. Lock both relations before
-- the empty check so drift between preflight and commit cannot be overwritten.
create function public.import_eval_catalog(p_restaurants jsonb, p_dishes jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare changes jsonb;
begin
 if jsonb_array_length(p_restaurants) is distinct from 120 or
    jsonb_array_length(p_dishes) is distinct from 3000 then
  raise exception 'Invalid catalog size';
 end if;
 lock table public.restaurants, public.menu_items in share row exclusive mode;
 if public.eval_import_ready() is not true then raise exception 'Catalog schema is not ready'; end if;
 if exists(select from public.restaurants) or exists(select from public.menu_items) then
  raise exception 'Catalog no longer empty';
 end if;
 changes := public.seed_official_catalog(p_restaurants,p_dishes);
 if changes is distinct from '{"restaurantsChanged":120,"dishesChanged":3000}'::jsonb then
  raise exception 'Unexpected import count';
 end if;
 return changes;
end $$;
revoke all on function public.import_eval_catalog(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.import_eval_catalog(jsonb,jsonb) to service_role;

-- Enforce rolling issuance limits atomically across workers. Count revoked and
-- expired identities too. The public flow accepts evaluator batches from one NAT.
create index eval_created on public.app_users(created_at) where kind='eval';
alter function public.issue_eval(text,text,text[],integer,text) set schema twiggy_private;
create function public.issue_eval(p_city text,p_diet text,p_allergens text[],p_budget integer,p_digest text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare ts timestamptz;
begin
 perform pg_advisory_xact_lock(45891182);
 ts := clock_timestamp();
 if (select count(*) from public.app_users where kind='eval' and created_at>ts-interval '1 minute')>=120
 or (select count(*) from public.app_users where kind='eval' and created_at>ts-interval '24 hours')>=1000
 then return null; end if;
 return twiggy_private.issue_eval(p_city,p_diet,p_allergens,p_budget,p_digest);
end $$;
revoke all on function public.issue_eval(text,text,text[],integer,text) from public,anon,authenticated;
grant execute on function public.issue_eval(text,text,text[],integer,text) to service_role;

-- One bounded rolling minute of reservations. No IP addresses, headers, text or tokens.
create table twiggy_private.traffic(
 lane text not null, owner_id uuid not null references public.app_users(id) on delete cascade,
 admitted timestamptz not null, ticket uuid unique
);
create index traffic_recent on twiggy_private.traffic(lane,admitted);
alter table twiggy_private.traffic enable row level security;
revoke all on twiggy_private.traffic from public,anon,authenticated;
grant select,insert,delete,update on twiggy_private.traffic to service_role;

create function public.commerce_limit(uid uuid, kind text, lease uuid default null)
returns boolean language plpgsql security invoker set search_path='' as $$
declare personal int; aggregate_cap int; ts timestamptz; own_count int; total_count int;
begin
 select per_owner,per_lane into personal,aggregate_cap from (values
  ('read',120,1200), ('write',60,600), ('mcp',180,1800),
  ('chat',30,600), ('stream',20,300)
 ) as limits(name,per_owner,per_lane) where name=kind;
 if personal is null or uid is null or (kind='stream')<>(lease is not null) then return false; end if;
 perform pg_advisory_xact_lock(45891183,hashtext(kind));
 ts:=clock_timestamp();
 delete from twiggy_private.traffic where lane=kind and admitted<=ts-interval '1 minute';
 select count(*),count(*) filter(where owner_id=uid) into total_count,own_count
 from twiggy_private.traffic where lane=kind;
 if own_count>=personal or total_count>=aggregate_cap then return false; end if;
 if kind='stream' then
  -- 60s lease exceeds the 50s function lifetime. Disconnects release early.
  select count(*),count(*) filter(where owner_id=uid) into total_count,own_count
  from twiggy_private.traffic where lane=kind and ticket is not null;
  if own_count>=3 or total_count>=120 then return false; end if;
 end if;
 insert into twiggy_private.traffic(lane,owner_id,admitted,ticket) values(kind,uid,ts,lease);
 return true;
end $$;
create function public.commerce_release(uid uuid, lease uuid)
returns void language sql security invoker set search_path='' as $$
 update twiggy_private.traffic set ticket=null where owner_id=uid and ticket=lease;
$$;
revoke all on function public.commerce_limit(uuid,text,uuid), public.commerce_release(uuid,uuid) from public,anon,authenticated;
grant execute on function public.commerce_limit(uuid,text,uuid), public.commerce_release(uuid,uuid) to service_role;

-- A missing or disabled operator switch blocks every new inference reservation.
-- Preserve the existing serialized aggregate meter and duplicate/lease checks.
create table twiggy_private.inference_gate(
 singleton boolean primary key default true check(singleton), enabled boolean not null default false
);
insert into twiggy_private.inference_gate default values;
alter table twiggy_private.inference_gate enable row level security;
revoke all on twiggy_private.inference_gate from public,anon,authenticated,service_role;
grant select on twiggy_private.inference_gate to service_role;
alter function public.commerce_chat(uuid,text,uuid,uuid,jsonb) set schema twiggy_private;
create function public.commerce_chat(uid uuid,cmd text,rid uuid,thread uuid,payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if cmd='meter' then
  if not exists(select from twiggy_private.inference_gate where enabled) then
   return '{"failure":"ai_unavailable"}';
  end if;
  perform pg_advisory_xact_lock(45891181);
  if (select count(*) from twiggy_private.requests
      where owner_id=uid and inference and started>=clock_timestamp()-interval '24 hours')>=50 then
   return '{"failure":"rate_limit"}';
  end if;
 end if;
 return twiggy_private.commerce_chat(uid,cmd,rid,thread,payload);
end $$;
revoke all on function public.commerce_chat(uuid,text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.commerce_chat(uuid,text,uuid,uuid,jsonb) to service_role;

-- Operator-only maintenance. Preview first, then separately authorize each bounded
-- batch. Older than the rolling billing window, even for early revocation.
create function twiggy_private.retire_evaluators(apply_changes boolean default false)
returns integer language plpgsql security invoker set search_path='' as $$
declare ids uuid[];
begin
 select array_agg(user_id) into ids from (
  select t.user_id from public.eval_tokens t join public.app_users a on a.id=t.user_id
  where a.kind='eval' and a.auth_id is null
    and least(t.expires_at,t.revoked_at)<clock_timestamp()-interval '48 hours'
    and a.created_at<clock_timestamp()-interval '48 hours'
    and not exists(select from twiggy_private.requests r where r.owner_id=t.user_id
                   and r.started>=clock_timestamp()-interval '24 hours')
  order by t.expires_at,t.user_id limit 100 for update of t,a skip locked
 ) old;
 if apply_changes and ids is not null then
  delete from public.order_status_history h using public.orders o where h.order_id=o.id and o.user_id=any(ids);
  delete from public.order_items i using public.orders o where i.order_id=o.id and o.user_id=any(ids);
  delete from public.orders where user_id=any(ids);
  delete from public.order_confirmations where user_id=any(ids);
  delete from public.carts where user_id=any(ids);
  delete from public.app_users where kind='eval' and auth_id is null and id=any(ids);
 end if;
 return coalesce(cardinality(ids),0);
end $$;
revoke all on function twiggy_private.retire_evaluators(boolean) from public,anon,authenticated,service_role;
