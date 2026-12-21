-- A read advances the simulator under the same lock as a cancellation.
create function public.commerce_order(uid uuid, oid uuid, cancel_requested boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare o public.orders; phases public.delivery_status[]:='{PLACED,ACCEPTED,PREPARING,OUT_FOR_DELIVERY,DELIVERED}';
 step int; moment timestamptz; next_status public.delivery_status;
begin
 select * into o from public.orders where id=oid and user_id=uid for update;
 if not found then return '{"error":"not_found"}'; end if;
 moment:=clock_timestamp();
 if o.status not in ('CANCELLED','DELIVERED') then
  step:=least(5,1+floor(extract(epoch from moment-o.created_at)/60)::int);
  step:=greatest(step,array_position(phases,o.status));
  insert into public.order_status_history(order_id,status,recorded_at)
   select oid,phases[i],o.created_at+(i-1)*interval '1 minute' from generate_series(1,step) i
   on conflict do nothing;
  next_status:=phases[step];
  if cancel_requested and step<=2 then
   next_status:='CANCELLED';
   insert into public.order_status_history(order_id,status,recorded_at) values(oid,next_status,moment);
  end if;
  if next_status<>o.status then
   update public.orders set status=next_status where id=oid;
   o.status:=next_status;
  end if;
 end if;
 if cancel_requested and o.status<>'CANCELLED' then return '{"error":"too_late"}'; end if;
 return jsonb_build_object('orderId',oid,'status',o.status,'totalPaise',o.total_paise,
  'items',(select jsonb_agg(jsonb_build_object('itemId',item_id,'name',name,'quantity',quantity,'unitPaise',unit_paise) order by item_id)
           from public.order_items where order_id=oid),
  'history',(select jsonb_agg(jsonb_build_object('status',status,'at',recorded_at) order by recorded_at,status)
             from public.order_status_history where order_id=oid));
end $$;

create function public.commerce_checkout(uid uuid, expected jsonb, credential uuid, extra boolean, blocked text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.carts; ticket public.order_confirmations; failure text; amount bigint; oid uuid;
begin
 -- Consistent lock order across all placement attempts, including different tickets.
 select * into c from public.carts where user_id=uid for update;
 if credential is not null then
  select * into ticket from public.order_confirmations where id=credential and user_id=uid for update;
  if not found or ticket.cart_id is distinct from c.id then return '{"error":"confirmation_invalid"}'; end if;
  if ticket.consumed_at is not null then return '{"error":"confirmation_used"}'; end if;
  if ticket.expires_at<=clock_timestamp() then return '{"error":"confirmation_expired"}'; end if;
  if ticket.cart_revision<>c.revision then return '{"error":"stale_cart"}'; end if;
 end if;
 if c.revision is distinct from (expected->>'revision')::bigint then return '{"error":"stale_cart"}'; end if;
 if blocked is not null then return jsonb_build_object('error',blocked); end if;
 failure:=public.commerce_lock(uid,expected,false);
 if failure is not null then return jsonb_build_object('error',failure); end if;
 -- Compare actual persisted quantities and quotes against the validated snapshot.
 if exists(
  select from (select item_id,quantity,quoted_paise from public.cart_items where cart_id=c.id) l
  full join jsonb_to_recordset(expected->'items') as x(id text,qty int,price int) on x.id=l.item_id
  where (l.quantity,l.quoted_paise) is distinct from (x.qty,x.price)
 ) then return '{"error":"stale_cart"}'; end if;
 select sum(l.quantity::bigint*d.price_paise) into amount from public.cart_items l
 join public.menu_items d on d.id=l.item_id where l.cart_id=c.id;
 if amount is null then return '{"error":"empty_cart"}'; end if;
 if amount>(select budget_paise from public.profiles where user_id=uid) then return '{"error":"budget"}'; end if;
 if credential is null then
  insert into public.order_confirmations(user_id,cart_id,cart_revision,total_paise,expires_at,checkout_state)
  values(uid,c.id,c.revision,amount,clock_timestamp()+interval '5 minutes',expected) returning * into ticket;
  return jsonb_build_object('confirmationId',ticket.id,'expiresAt',ticket.expires_at,'requiresExtraApproval',amount>200000);
 end if;
 if ticket.checkout_state is distinct from expected or ticket.total_paise<>amount then return '{"error":"preview_changed"}'; end if;
 if amount>200000 and extra is not true then return '{"error":"extra_approval_required"}'; end if;
 update public.order_confirmations set consumed_at=clock_timestamp(),
  extra_approved_at=case when amount>200000 then clock_timestamp() end
  where id=ticket.id and consumed_at is null and expires_at>clock_timestamp();
 if not found then return '{"error":"confirmation_expired"}'; end if;
 insert into public.orders(user_id,confirmation_id,total_paise) values(uid,ticket.id,amount) returning id into oid;
 insert into public.order_items(order_id,item_id,name,unit_paise,quantity)
  select oid,d.id,d.name,d.price_paise,l.quantity from public.cart_items l join public.menu_items d on d.id=l.item_id where cart_id=c.id;
 delete from public.cart_items where cart_id=c.id;
 update public.carts set revision=revision+1,restrictions='{}' where id=c.id;
 return public.commerce_order(uid,oid,false);
end $$;
revoke all on function public.commerce_order(uuid,uuid,boolean),public.commerce_checkout(uuid,jsonb,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.commerce_order(uuid,uuid,boolean),public.commerce_checkout(uuid,jsonb,uuid,boolean,text) to service_role;
