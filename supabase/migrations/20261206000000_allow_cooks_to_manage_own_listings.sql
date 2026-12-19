begin;

-- Keep verification and other system-managed fields outside the listing form's write access.
revoke insert, update on table public.cook_profiles from authenticated;
grant insert (
  id, accepting_customers, capacity_total, capacity_used, cuisine, bio,
  veg_type, meals, price_per_month, pickup_available, delivery_available
) on table public.cook_profiles to authenticated;
grant update (
  accepting_customers, capacity_total, capacity_used, cuisine, bio,
  veg_type, meals, price_per_month, pickup_available, delivery_available
) on table public.cook_profiles to authenticated;

-- A cook needs to read their own listing even while it is closed to customers.
drop policy if exists "cooks read own listing" on public.cook_profiles;
create policy "cooks read own listing" on public.cook_profiles
  for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists "cooks create own listing" on public.cook_profiles;
create policy "cooks create own listing" on public.cook_profiles
  for insert to authenticated
  with check (
    id = (select auth.uid())
    and exists (
      select 1 from public.profiles
      where profiles.id = cook_profiles.id and profiles.role = 'cook'
    )
  );

drop policy if exists "cooks update own listing" on public.cook_profiles;
create policy "cooks update own listing" on public.cook_profiles
  for update to authenticated
  using (
    id = (select auth.uid())
    and exists (
      select 1 from public.profiles
      where profiles.id = cook_profiles.id and profiles.role = 'cook'
    )
  )
  with check (id = (select auth.uid()));

notify pgrst, 'reload schema';

commit;
