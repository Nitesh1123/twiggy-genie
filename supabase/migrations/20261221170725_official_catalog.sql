-- Nullable additions quarantine legacy rows without inventing safety data.
alter table public.restaurants
 add column is_open boolean,
 add column price_band smallint check(price_band between 1 and 4);
alter table public.menu_items
 add column spice_level smallint check(spice_level between 0 and 5),
 add column rating numeric check(rating between 0 and 5);
create index restaurants_city_normalized on public.restaurants(lower(trim(city))) where is_open is not null;

-- The importer validates both mirrors before one transaction. Leave unchanged
-- versions untouched so a repeat seed cannot invalidate an active preview.
create function public.seed_official_catalog(p_restaurants jsonb,p_dishes jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare nr int; nd int;
begin
 if jsonb_array_length(p_restaurants)=0 or jsonb_array_length(p_dishes)=0 then
  raise exception 'Empty catalog';
 end if;
 insert into public.restaurants as r(id,name,city,cuisine,description,latitude,longitude,rating,opens,closes,is_open,price_band)
 select id,name,city,cuisine,description,latitude,longitude,rating,opens,closes,is_open,price_band
 from jsonb_populate_recordset(null::public.restaurants,p_restaurants)
 on conflict(id) do update set name=excluded.name,city=excluded.city,cuisine=excluded.cuisine,
 description=excluded.description,latitude=excluded.latitude,longitude=excluded.longitude,
 rating=excluded.rating,opens=excluded.opens,closes=excluded.closes,is_open=excluded.is_open,price_band=excluded.price_band
 where (r.name,r.city,r.cuisine,r.description,r.latitude,r.longitude,r.rating,r.opens,r.closes,r.is_open,r.price_band)
 is distinct from (excluded.name,excluded.city,excluded.cuisine,excluded.description,excluded.latitude,excluded.longitude,excluded.rating,excluded.opens,excluded.closes,excluded.is_open,excluded.price_band);
 get diagnostics nr=row_count;
 insert into public.menu_items as d(id,restaurant_id,name,price_paise,kind,jain,allergens,prep_minutes,spice_level,rating)
 select id,restaurant_id,name,price_paise,kind,jain,allergens,prep_minutes,spice_level,rating
 from jsonb_populate_recordset(null::public.menu_items,p_dishes)
 on conflict(id) do update set name=excluded.name,restaurant_id=excluded.restaurant_id,
 price_paise=excluded.price_paise,kind=excluded.kind,jain=excluded.jain,allergens=excluded.allergens,
 prep_minutes=excluded.prep_minutes,spice_level=excluded.spice_level,rating=excluded.rating
 where (d.restaurant_id,d.name,d.price_paise,d.kind,d.jain,d.allergens,d.prep_minutes,d.spice_level,d.rating)
 is distinct from (excluded.restaurant_id,excluded.name,excluded.price_paise,excluded.kind,excluded.jain,excluded.allergens,excluded.prep_minutes,excluded.spice_level,excluded.rating);
 get diagnostics nd=row_count;
 return jsonb_build_object('restaurantsChanged',nr,'dishesChanged',nd);
end $$;
revoke all on function public.seed_official_catalog(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.seed_official_catalog(jsonb,jsonb) to service_role;
