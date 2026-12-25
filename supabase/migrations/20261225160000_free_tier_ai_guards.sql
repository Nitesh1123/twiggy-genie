-- FINAL-23. Apply after deployment_guards. Keep inference_gate disabled until authorized.
-- Enforce verified Gemini Free Tier ceilings durably across workers:
--   - Global max 10 requests per rolling 1 minute (RPM)
--   - Global max 100 requests per rolling 24 hours (clamping any larger caller limit)
--   - Per-user max 50 requests per rolling 24 hours
--   - Fail-closed singleton operator switch (twiggy_private.inference_gate.enabled)
create or replace function public.commerce_chat(uid uuid, cmd text, rid uuid, thread uuid, payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  ts timestamptz;
  daily_cap int;
begin
  if cmd = 'meter' then
    if not exists(select from twiggy_private.inference_gate where enabled) then
      return '{"failure":"ai_unavailable"}';
    end if;
    perform pg_advisory_xact_lock(45891181);
    ts := clock_timestamp();
    daily_cap := least(100, greatest(0, coalesce(nullif(payload->>'limit', '')::int, 0)));
    if (select count(*) from twiggy_private.requests
        where inference and started >= ts - interval '1 minute') >= 10 then
      return '{"failure":"rate_limit"}';
    end if;
    if (select count(*) from twiggy_private.requests
        where inference and started >= ts - interval '24 hours') >= daily_cap then
      return '{"failure":"rate_limit"}';
    end if;
    if (select count(*) from twiggy_private.requests
        where owner_id = uid and inference and started >= ts - interval '24 hours') >= 50 then
      return '{"failure":"rate_limit"}';
    end if;
    payload := jsonb_set(coalesce(payload, '{}'::jsonb), '{limit}', to_jsonb(daily_cap), true);
  end if;
  return twiggy_private.commerce_chat(uid, cmd, rid, thread, payload);
end $$;
revoke all on function public.commerce_chat(uuid, text, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.commerce_chat(uuid, text, uuid, uuid, jsonb) to service_role;
