begin;

-- The marketplace does not have a profiles -> auth.users foreign key.
-- Prevent an already-issued token from recreating its own deleted profile.
create or replace function public.require_auth_user_for_own_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.id = auth.uid() then
    perform 1 from auth.users where id = new.id for key share;
    if not found then
      raise sqlstate 'PT401' using message = 'The account is no longer active.';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.require_auth_user_for_own_profile() from public, anon, authenticated;

drop trigger if exists require_auth_user_for_own_profile on public.profiles;
create trigger require_auth_user_for_own_profile
before insert on public.profiles
for each row execute function public.require_auth_user_for_own_profile();

create or replace function public.delete_my_account(confirmation text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  account_id uuid := auth.uid();
  history_profile_id uuid;
begin
  if account_id is null or not exists (
    select 1
    from auth.sessions
    where user_id = account_id
      and id::text = auth.jwt() ->> 'session_id'
      and (not_after is null or not_after > now())
  ) then
    raise sqlstate 'PT401' using message = 'An active session is required.';
  end if;

  if confirmation is distinct from 'DELETE' then
    raise sqlstate '22023' using message = 'Account deletion requires confirmation.';
  end if;

  -- Serialize deletion attempts and hold the account row until cleanup commits.
  perform 1 from auth.users where id = account_id for update;
  if not found then
    raise sqlstate 'PT401' using message = 'The account is no longer active.';
  end if;

  perform 1 from public.profiles where id = account_id for update;

  -- Preserve shared history with a new profile identifier and no personal fields.
  if exists (select 1 from public.connection_requests where customer_id = account_id)
    or exists (select 1 from public.messages where sender_id = account_id)
    or exists (select 1 from public.service_arrangements where customer_id = account_id)
    or exists (select 1 from public.reviews where customer_id = account_id)
    or exists (select 1 from public.complaints where filed_by = account_id)
  then
    history_profile_id := gen_random_uuid();
    insert into public.profiles (id, role, full_name)
    select history_profile_id, role, 'Deleted account'
    from public.profiles
    where id = account_id;

    update public.connection_requests set customer_id = history_profile_id where customer_id = account_id;
    update public.messages set sender_id = history_profile_id where sender_id = account_id;
    update public.service_arrangements set customer_id = history_profile_id where customer_id = account_id;
    update public.reviews set customer_id = history_profile_id where customer_id = account_id;
    update public.complaints set filed_by = history_profile_id where filed_by = account_id;
  end if;

  delete from public.cook_payout_details where cook_id = account_id;
  delete from public.cook_profiles where id = account_id;
  delete from public.profiles where id = account_id;
  delete from auth.users where id = account_id;

  return true;
end;
$$;

revoke all on function public.delete_my_account(text) from public, anon, authenticated;
grant execute on function public.delete_my_account(text) to authenticated;

commit;
