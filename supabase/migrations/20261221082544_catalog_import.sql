-- Idempotent upsert only. Missing source rows never cause a deletion.
create function public.seed_catalog(p_restaurants jsonb,p_dishes jsonb) returns void
language plpgsql security invoker set search_path='' as $$
begin
 insert into public.restaurants
 select * from jsonb_populate_recordset(null::public.restaurants,p_restaurants)
 on conflict(id) do update set name=excluded.name,city=excluded.city,cuisine=excluded.cuisine,
 description=excluded.description,latitude=excluded.latitude,longitude=excluded.longitude,
 rating=excluded.rating,opens=excluded.opens,closes=excluded.closes;
 insert into public.menu_items
 select * from jsonb_populate_recordset(null::public.menu_items,p_dishes)
 on conflict(id) do update set name=excluded.name,restaurant_id=excluded.restaurant_id,
 price_paise=excluded.price_paise,kind=excluded.kind,jain=excluded.jain,allergens=excluded.allergens,
 prep_minutes=excluded.prep_minutes;
end;
$$;
revoke all on function public.seed_catalog(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.seed_catalog(jsonb,jsonb) to service_role;
