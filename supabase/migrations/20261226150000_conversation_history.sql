-- Keep the original owner row, lease and request meter for the life of the account.
-- Only the current conversation is writable by commerce_chat.
alter table twiggy_private.threads
  add column title text,
  add column last_message_at timestamptz;

create table twiggy_private.chat_history (
  owner_id uuid not null references twiggy_private.threads(owner_id) on delete cascade,
  id uuid not null,
  title text not null,
  last_message_at timestamptz not null,
  state jsonb not null check (not (state ? 'pending')),
  primary key (owner_id, id)
);
alter table twiggy_private.chat_history enable row level security;
revoke all on twiggy_private.chat_history from public, anon, authenticated;
grant select, insert, delete on twiggy_private.chat_history to service_role;

-- Older threads only have the retained turn window and request timestamps.
update twiggy_private.threads t set
  title = left(t.state #>> '{turns,0,content}', 52),
  last_message_at = coalesce((select max(started) from twiggy_private.requests
    where owner_id=t.owner_id and finished), statement_timestamp())
where t.state #>> '{turns,0,role}' = 'user';

create function twiggy_private.chat_metadata() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.id = old.id and (new.state->'turns') is distinct from (old.state->'turns')
     and new.state #>> '{turns,0,role}' = 'user' then
    -- The chat handler has already redacted the message. Pin the first title
    -- before the rolling message window can evict it.
    new.title := coalesce(old.title, left(new.state #>> '{turns,0,content}', 52));
    new.last_message_at := clock_timestamp();
  end if;
  return new;
end $$;
revoke all on function twiggy_private.chat_metadata() from public, anon, authenticated;
create trigger chat_metadata before update of state on twiggy_private.threads
  for each row execute function twiggy_private.chat_metadata();

create function public.commerce_history(uid uuid, active uuid, cmd text, target uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  current_chat twiggy_private.threads;
  previous twiggy_private.chat_history;
  next_id uuid;
begin
  if not exists(select from public.app_users where id=uid and kind='customer') then
    return '{"failure":"forbidden"}';
  end if;
  select * into current_chat from twiggy_private.threads where owner_id=uid for update;
  if not found or current_chat.id is distinct from active then
    return '{"failure":"not_found"}';
  end if;
  if cmd='list' then
    return (select jsonb_build_object('chats',coalesce(jsonb_agg(
      jsonb_build_object('id',h.id,'title',h.title,'updatedAt',h.last_message_at)
      order by h.last_message_at desc,h.id), '[]'::jsonb))
      from (
        select id,title,last_message_at from twiggy_private.chat_history where owner_id=uid
        union all
        select id,title,last_message_at from twiggy_private.threads where owner_id=uid and title is not null
      ) h);
  end if;
  if current_chat.until_at > clock_timestamp() then return '{"failure":"busy"}'; end if;
  if cmd='delete' and target<>active then
    delete from twiggy_private.chat_history where owner_id=uid and id=target;
    if not found then return '{"failure":"not_found"}'; end if;
    return jsonb_build_object('id',active);
  elsif cmd='open' then
    delete from twiggy_private.chat_history where owner_id=uid and id=target returning * into previous;
    if not found then return '{"failure":"not_found"}'; end if;
  elsif cmd='clear' then
    delete from twiggy_private.chat_history where owner_id=uid;
  elsif cmd is null or (cmd<>'new' and not (cmd='delete' and target is not distinct from active)) then
    return '{"failure":"invalid_input"}';
  end if;
  -- Invalidate the underlying chat ticket too. Never touch another client's
  -- preview or an already consumed order confirmation.
  update public.order_confirmations set checkout_state=null
    where user_id=uid and consumed_at is null
      and id=(current_chat.state #>> '{pending,ticket,confirmationId}')::uuid;
  if cmd in ('new','open') and current_chat.title is not null then
    insert into twiggy_private.chat_history(owner_id,id,title,last_message_at,state)
      values(uid,active,current_chat.title,current_chat.last_message_at,current_chat.state-'pending');
  end if;
  next_id := coalesce(previous.id,gen_random_uuid());
  update twiggy_private.threads set id=next_id, title=previous.title,
    last_message_at=previous.last_message_at, state=coalesce(previous.state,'{}'::jsonb),
    lease=null, until_at=null where owner_id=uid;
  return jsonb_build_object('id',next_id);
end $$;
revoke all on function public.commerce_history(uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.commerce_history(uuid,uuid,text,uuid) to service_role;
