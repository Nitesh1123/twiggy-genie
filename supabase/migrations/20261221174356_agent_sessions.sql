-- One active conversation per principal, including isolated evaluator identities.
create schema if not exists twiggy_private;
revoke all on schema twiggy_private from public,anon,authenticated;
grant usage on schema twiggy_private to service_role;
create table twiggy_private.threads(
 owner_id uuid primary key references public.app_users(id) on delete cascade,
 id uuid not null unique default gen_random_uuid(),
 state jsonb not null default '{}',
 lease uuid, until_at timestamptz
);
create table twiggy_private.requests(
 owner_id uuid references twiggy_private.threads(owner_id) on delete cascade,
 request_id uuid not null, started timestamptz not null default clock_timestamp(),
 inference boolean not null default false, finished boolean not null default false,
 primary key(owner_id,request_id)
);
create index requests_recent on twiggy_private.requests(owner_id,started);
create index inference_recent on twiggy_private.requests(started) where inference;
alter table twiggy_private.threads enable row level security;
alter table twiggy_private.requests enable row level security;
revoke all on twiggy_private.threads,twiggy_private.requests from public,anon,authenticated;
grant select,insert,update on twiggy_private.threads,twiggy_private.requests to service_role;

create function public.commerce_chat(uid uuid, cmd text, rid uuid, thread uuid, payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare rec twiggy_private.threads; ts timestamptz:=clock_timestamp();
begin
 if not exists(select from public.profiles where user_id=uid) then return '{"failure":"profile_required"}'; end if;
 insert into twiggy_private.threads(owner_id) values(uid) on conflict do nothing;
 select * into rec from twiggy_private.threads where owner_id=uid for update;
 if thread is not null and thread<>rec.id then return '{"failure":"not_found"}'; end if;
 if cmd='read' then return jsonb_build_object('id',rec.id,'state',rec.state); end if;
 if rid is null then return '{"failure":"invalid_input"}'; end if;
 if cmd='begin' then
  if exists(select from twiggy_private.requests where owner_id=uid and request_id=rid) then return '{"failure":"duplicate"}'; end if;
  if rec.until_at>ts then return '{"failure":"busy"}'; end if;
  if (select count(*) from twiggy_private.requests where owner_id=uid and started>ts-interval '1 minute')>=20 then return '{"failure":"rate_limit"}'; end if;
  insert into twiggy_private.requests(owner_id,request_id) values(uid,rid);
  -- On crash never restore an earlier approval. Only the holder can publish a new one.
  update twiggy_private.threads set lease=rid,until_at=ts+interval '60 seconds',state=state-'pending' where owner_id=uid;
  return jsonb_build_object('id',rec.id,'state',rec.state);
 end if;
 if rec.lease is distinct from rid or rec.until_at<=ts then return '{"failure":"expired_request"}'; end if;
 if cmd='meter' then
  perform pg_advisory_xact_lock(45891181);
  if (select count(*) from twiggy_private.requests where inference and started>=ts-interval '24 hours')>=least(500,greatest(0,(payload->>'limit')::int)) then return '{"failure":"rate_limit"}'; end if;
  update twiggy_private.requests set inference=true where owner_id=uid and request_id=rid and not inference;
  if not found then return '{"failure":"duplicate"}'; end if;
 elsif cmd='finish' then
  update twiggy_private.threads set state=payload,lease=null,until_at=null where owner_id=uid;
  update twiggy_private.requests set finished=true where owner_id=uid and request_id=rid;
 else return '{"failure":"invalid_input"}';
 end if;
 return '{}';
end $$;
revoke all on function public.commerce_chat(uuid,text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.commerce_chat(uuid,text,uuid,uuid,jsonb) to service_role;

