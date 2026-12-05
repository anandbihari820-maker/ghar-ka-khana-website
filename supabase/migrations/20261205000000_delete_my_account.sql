begin;

create or replace function public.delete_my_account(confirmation text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  account_id uuid := auth.uid();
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
