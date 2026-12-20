-- The API verifies the viewer before reading listings. The existing
-- authenticated owner policy still allows cooks to manage their own rows.
alter table public.cook_profiles enable row level security;
drop policy if exists "cook profiles are publicly readable" on public.cook_profiles;
revoke select on public.cook_profiles from anon, public;
