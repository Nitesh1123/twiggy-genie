-- Only the trusted backend may replace a basket. Serialize all writers per owner.
grant delete on public.cart_items to service_role;
create function public.commerce_lock(uid uuid, expected jsonb, removal boolean)
returns text language plpgsql security invoker set search_path='' as $$
declare rev bigint; stamp timestamptz; row_data record; place text; count_items int:=0;
begin
 insert into public.carts(user_id) values(uid) on conflict(user_id) do nothing;
 select revision into rev from public.carts where user_id=uid for update;
 if rev is distinct from (expected->>'revision')::bigint then return 'stale_cart'; end if;
 select updated_at into stamp from public.profiles where user_id=uid for share;
 if stamp is null or stamp is distinct from (expected->>'profile')::timestamptz then return 'preview_changed'; end if;
 for row_data in
 select d.restaurant_id,d.updated_at,d.price_paise,x.version,x.qty,x.price
 from jsonb_to_recordset(expected->'items') as x(id text,version timestamptz,qty int,price int)
 join public.menu_items d on d.id=x.id order by d.id for share of d
 loop
  count_items:=count_items+1;
  if row_data.updated_at is distinct from row_data.version or row_data.price_paise is distinct from row_data.price
    or row_data.qty not between 1 and 99 then return 'preview_changed'; end if;
  if place is not null and place<>row_data.restaurant_id then return 'mixed_restaurants'; end if;
  place:=row_data.restaurant_id;
 end loop;
 if count_items<>jsonb_array_length(expected->'items') then return 'not_found'; end if;
 if place is not null then
  select updated_at into stamp from public.restaurants where id=place for share;
  if stamp is distinct from (expected->>'restaurant')::timestamptz then return 'preview_changed'; end if;
  if not removal and not exists(select from public.restaurants where id=place and is_open is true and
    public.commerce_open(opens,closes,(clock_timestamp() at time zone 'Asia/Kolkata')::time)) then return 'closed'; end if;
 end if;
 return null;
end $$;

create function public.commerce_cart(uid uuid,expected jsonb,rules jsonb,removal boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare failure text; cid uuid;
begin
 failure:=public.commerce_lock(uid,expected,removal);
 if failure is not null then return jsonb_build_object('error',failure); end if;
 update public.carts set revision=revision+1,restrictions=rules where user_id=uid returning id into cid;
 delete from public.cart_items l where cart_id=cid and not exists(
 select from jsonb_array_elements(expected->'items') x where x->>'id'=l.item_id);
 if not removal then
  insert into public.cart_items(cart_id,item_id,quantity,quoted_paise)
  select cid,id,qty,price from jsonb_to_recordset(expected->'items') as x(id text,qty int,price int)
  on conflict(cart_id,item_id) do update set quantity=excluded.quantity,quoted_paise=excluded.quoted_paise;
 end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.commerce_lock(uuid,jsonb,boolean),public.commerce_cart(uuid,jsonb,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.commerce_lock(uuid,jsonb,boolean),public.commerce_cart(uuid,jsonb,jsonb,boolean) to service_role;
