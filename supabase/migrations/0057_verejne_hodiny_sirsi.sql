-- 0057: širší statistika na veřejné stránce hodin (/hodiny/<token>).
--
--  * Nově součty za posledních 12 měsíců a úkoly za tento měsíc,
--    dny 30 místo 14. Pravidla, co smí ven, zůstávají z 0056.
--  * create or replace nechává práva z 0056 (jen service role).

begin;

create or replace function public.public_hours_stats(p_hash text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with link as (
    select user_id, workspace_id, label
    from public.public_hours_links
    where token_hash = p_hash and revoked_at is null
  ),
  t as (
    select (now() at time zone 'Europe/Prague')::date as today
  ),
  b as (
    select today,
           date_trunc('week', today::timestamp)::date as week_start,
           date_trunc('month', today::timestamp)::date as month_start,
           (date_trunc('month', today::timestamp) - interval '1 month')::date as prev_start
    from t
  ),
  e as (
    select (te.started_at at time zone 'Europe/Prague')::date as day,
           extract(epoch from te.stopped_at - te.started_at) as sec,
           coalesce(nullif(btrim(tk.title), ''), nullif(btrim(te.description), ''), 'Bez úkolu') as title
    from public.time_entries te
    left join public.tasks tk on tk.id = te.task_id
    join link l on te.user_id = l.user_id
      and (l.workspace_id is null or te.workspace_id = l.workspace_id)
    cross join b
    where te.stopped_at is not null
      -- hrubý ořez kvůli indexu, přesné dny řeší filtry níž
      and te.started_at >= b.month_start::timestamp - interval '11 months 1 day'
  )
  select jsonb_build_object(
    'label', l.label,
    'today', coalesce((select sum(sec) from e where day = b.today), 0),
    'week', coalesce((select sum(sec) from e where day between b.week_start and b.today), 0),
    'month', coalesce((select sum(sec) from e where day between b.month_start and b.today), 0),
    'prev_month', coalesce((select sum(sec) from e
                            where day >= b.prev_start and day < b.month_start), 0),
    'months', (
      select jsonb_agg(jsonb_build_object(
        'month', to_char(m.start, 'YYYY-MM'),
        'seconds', coalesce((select sum(sec) from e
                             where day >= m.start::date
                               and day < (m.start + interval '1 month')::date), 0)
      ) order by m.start)
      from generate_series(b.month_start::timestamp - interval '11 months',
                           b.month_start::timestamp, interval '1 month') as m(start)
    ),
    'month_tasks', coalesce((
      select jsonb_agg(jsonb_build_object('title', x.title, 'seconds', x.sec) order by x.sec desc, x.title)
      from (select title, sum(sec) as sec from e
            where day between b.month_start and b.today group by title) x
    ), '[]'::jsonb),
    'days', (
      select jsonb_agg(jsonb_build_object(
        'day', to_char(b.today - n, 'YYYY-MM-DD'),
        'seconds', coalesce((select sum(sec) from e where day = b.today - n), 0),
        'tasks', coalesce((
          select jsonb_agg(jsonb_build_object('title', x.title, 'seconds', x.sec) order by x.sec desc, x.title)
          from (select title, sum(sec) as sec from e where day = b.today - n group by title) x
        ), '[]'::jsonb)
      ) order by n)
      from generate_series(0, 29) as n
    )
  )
  from link l cross join b;
$$;

commit;
