begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cook-listing-photos', 'cook-listing-photos', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

-- Only the server can issue photo links or modify the objects in this bucket.
drop policy if exists "cook photos require server access" on storage.objects;
create policy "cook photos require server access" on storage.objects
  as restrictive for all to anon, authenticated
  using (bucket_id <> 'cook-listing-photos')
  with check (bucket_id <> 'cook-listing-photos');

alter table public.reviews enable row level security;
revoke insert, update, delete on public.reviews from public, anon, authenticated;
grant select on public.reviews to authenticated, service_role;

drop policy if exists "review records are private" on public.reviews;
create policy "review records are private" on public.reviews
  as restrictive for select to anon, authenticated
  using (customer_id = (select auth.uid()));

drop policy if exists "customers read own reviews" on public.reviews;
create policy "customers read own reviews" on public.reviews
  for select to authenticated
  using (customer_id = (select auth.uid()));

create or replace function public.submit_arrangement_review(
  p_arrangement_id uuid,
  p_food integer,
  p_comment text
) returns public.reviews
language plpgsql
security definer
set search_path = ''
as $$
declare
  customer uuid := auth.uid();
  arrangement public.service_arrangements%rowtype;
  review public.reviews%rowtype;
  review_comment text := nullif(btrim(p_comment), '');
begin
  if customer is null then
    raise sqlstate 'PT401' using message = 'Sign in to leave a review.';
  end if;
  if p_food is null or p_food not between 1 and 5 or length(review_comment) > 1000 then
    raise sqlstate 'PT400' using message = 'Choose a rating from 1 to 5 and use at most 1000 characters.';
  end if;

  -- Lock the arrangement so simultaneous retries cannot post multiple reviews.
  select a.* into arrangement
  from public.service_arrangements a
  join public.connection_requests r on r.id = a.request_id
    and r.customer_id = a.customer_id and r.cook_id = a.cook_id
  where a.id = p_arrangement_id and a.customer_id = customer
    and a.status in ('active', 'paused', 'ended') and r.status = 'accepted'
  for update of a;
  if not found then
    raise sqlstate 'PT403' using message = 'A confirmed meal arrangement is required.';
  end if;

  select * into review
  from public.reviews
  where arrangement_id = arrangement.id and customer_id = customer
  order by created_at, id
  limit 1;
  if found then return review; end if;

  insert into public.reviews (arrangement_id, customer_id, cook_id, food, comment)
  values (arrangement.id, customer, arrangement.cook_id, p_food, review_comment)
  returning * into review;
  return review;
end;
$$;

revoke all on function public.submit_arrangement_review(uuid, integer, text) from public, anon;
grant execute on function public.submit_arrangement_review(uuid, integer, text) to authenticated;
notify pgrst, 'reload schema';

commit;
