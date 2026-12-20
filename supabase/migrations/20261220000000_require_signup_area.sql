begin;

-- Add to existing insert permissions without granting any new access.
-- Only new client signups are affected. Existing profiles and the privileged
-- account-deletion history records do not need a postal area.
drop policy if exists require_signup_area on public.profiles;
create policy require_signup_area on public.profiles
  as restrictive for insert to anon, authenticated
  with check (
    state ~ '[^[:space:]]'
    and district ~ '[^[:space:]]'
    and pincode ~ '^[1-9][0-9]{5}$'
  );

commit;
