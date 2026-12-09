begin;

alter table public.profiles
  add column if not exists state text,
  add column if not exists district text,
  add column if not exists pincode text check (pincode ~ '^[1-9][0-9]{5}$');

create index if not exists profiles_pincode_idx
  on public.profiles (pincode)
  where pincode is not null;

notify pgrst, 'reload schema';

commit;
