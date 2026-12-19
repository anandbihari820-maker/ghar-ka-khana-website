alter table public.cook_profiles
  add column if not exists bio text;

notify pgrst, 'reload schema';
