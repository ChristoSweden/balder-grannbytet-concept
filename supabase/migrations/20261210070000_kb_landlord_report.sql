-- Landlord sustainability report (Kvartersbyte premium feature, 2026-12-10).
-- Aggregates only, for one period, behind the same moderator key as the other
-- kb_moderator_* functions. Test listings (is_test) are left out.
-- A "reuse" is a completed hand-over of something given, sold or asked for
-- ("wanted"); a "loan" is a completed hand-over of something lent.
-- Areas with fewer than 3 completed hand-overs are grouped as "övriga områden",
-- and the household count is shown only from 3 upwards.
create or replace function public.kb_moderator_impact(p_key text, p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  c record;
  t_from timestamptz;
  t_to timestamptz;
  result jsonb;
begin
  if not public.kb_moderator_ok(p_key) then
    raise exception 'Fel nyckel.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'Välj en period på högst ett år.' using errcode = '22023';
  end if;
  t_from := p_from::timestamptz;
  t_to := (p_to + 1)::timestamptz;
  select company, area into c from public.kb_pilot_config where id = true;

  with done as (
    select l.kind, l.category, l.building, t.seller_hash, t.buyer_hash
      from public.kb_handoffs h
      join public.kb_threads t on t.id = h.thread_id
      join public.kb_listings l on l.id = t.listing_id
     where h.status = 'completed'
       and coalesce(l.is_test, false) = false
       and l.company = c.company
       and h.updated_at >= t_from and h.updated_at < t_to
  ), people as (
    select seller_hash as p from done union select buyer_hash from done
  ), areas as (
    select building, count(*) as n from done group by building
  )
  select jsonb_build_object(
    'company', c.company,
    'area', c.area,
    'from', p_from,
    'to', p_to,
    'generated_at', now(),
    'completed', (select count(*) from done),
    'reused', (select count(*) from done where kind in ('give', 'sell', 'wanted')),
    'loans', (select count(*) from done where kind = 'lend'),
    'by_kind', jsonb_build_object(
      'give', (select count(*) from done where kind = 'give'),
      'sell', (select count(*) from done where kind = 'sell'),
      'wanted', (select count(*) from done where kind = 'wanted'),
      'lend', (select count(*) from done where kind = 'lend')),
    'by_category', coalesce((
      select jsonb_agg(jsonb_build_object('category', category, 'reused', r, 'loans', lo) order by category)
        from (select category,
                     count(*) filter (where kind in ('give', 'sell', 'wanted')) as r,
                     count(*) filter (where kind = 'lend') as lo
                from done group by category) x), '[]'::jsonb),
    'by_area', coalesce((
      select jsonb_agg(jsonb_build_object('area', a, 'completed', n) order by n desc, a)
        from (select case when n >= 3 then building else 'övriga områden' end as a, sum(n)::int as n
                from areas group by 1) y), '[]'::jsonb),
    'households', (select case when count(*) >= 3 then count(*) end from people),
    'listings_published', (select count(*) from public.kb_listings
                            where company = c.company and coalesce(is_test, false) = false
                              and created_at >= t_from and created_at < t_to)
  ) into result;
  return result;
end;
$$;
revoke all on function public.kb_moderator_impact(text, date, date) from public;
grant execute on function public.kb_moderator_impact(text, date, date) to anon, authenticated, service_role;
