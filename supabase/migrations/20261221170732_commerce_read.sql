-- Additive only. Catalog and cart reads share one statement snapshot.
alter table public.carts add column restrictions jsonb not null default '{}';
alter table public.cart_items add column quoted_paise integer check(quoted_paise>0);
alter table public.order_confirmations add column checkout_state jsonb;

create function public.commerce_open(opens time, closes time, t time)
returns boolean language sql immutable security invoker set search_path='' as $$
 select case when opens>closes then t>=opens or t<closes else t>=opens and t<closes end
$$;

create function public.commerce_read(uid uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 with me as (select * from public.profiles where user_id=uid),
 basket as (select * from public.carts where user_id=uid),
 lines as (select l.item_id,l.quantity,l.quoted_paise from public.cart_items l join basket b on l.cart_id=b.id),
 local_places as (
 select r.*,r.is_open is true and public.commerce_open(r.opens,r.closes,(statement_timestamp() at time zone 'Asia/Kolkata')::time) as open
 from public.restaurants r,me
 where r.is_open is not null and (lower(trim(r.city))=lower(trim(me.city)) or exists(
 select from lines join public.menu_items m on m.id=lines.item_id where m.restaurant_id=r.id)))
 select jsonb_build_object(
 'profile',(select to_jsonb(me)-'address'-'user_id'-'created_at' from me),
 'revision',coalesce((select revision from basket),0),
 'constraints',coalesce((select restrictions from basket),'{}'),
 'lines',coalesce((select jsonb_agg(lines order by item_id) from lines),'[]'),
 'places',coalesce((select jsonb_agg(to_jsonb(r)-'description'-'created_at' order by r.id) from local_places r),'[]'),
 'dishes',coalesce((select jsonb_agg(to_jsonb(m)-'created_at' order by m.id) from public.menu_items m join local_places r on r.id=m.restaurant_id where m.spice_level is not null),'[]'))
$$;
revoke all on function public.commerce_read(uuid), public.commerce_open(time,time,time) from public, anon, authenticated;
grant execute on function public.commerce_read(uuid), public.commerce_open(time,time,time) to service_role;
