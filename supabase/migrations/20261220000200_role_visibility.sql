-- Requests and messages go through the API, which checks both current roles.
-- The backend service role and the account history functions retain access.
revoke all on public.connection_requests, public.messages from public, anon, authenticated;

-- Do not let a listing owner claim the customer role while retaining a listing.
drop policy if exists listing_owner_keeps_cook_role on public.profiles;
create policy listing_owner_keeps_cook_role on public.profiles
  as restrictive for update to authenticated
  using (true)
  with check (
    role = 'cook'
    or not exists (
      select 1 from public.cook_profiles where id = (select auth.uid())
    )
  );
