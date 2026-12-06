begin;

alter table public.payments
  add column if not exists gateway_payment_id text,
  add column if not exists gateway_order_id text;

create unique index if not exists payments_gateway_payment_id_key
  on public.payments (gateway_payment_id);

notify pgrst, 'reload schema';

commit;
