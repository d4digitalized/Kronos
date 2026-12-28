-- 0058: detail zvoleného měsíce na veřejné stránce hodin (?m=YYYY-MM).
--
--  * Úkoly a dny jednoho měsíce; součty a seznam měsíců dál dává
--    public_hours_stats. Pravidla, co smí ven, zůstávají z 0056.
--  * p_month = libovolný den měsíce. Budoucí dny se nevrací.

begin;

create or replace function public.public_hours_month(p_hash text, p_month date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with link as (
    select user_id, workspace_id
    from public.public_hours_links
    where token_hash = p_hash and revoked_at is null
  ),
  b as (
    select date_trunc('month', p_month::timestamp)::date as first_day,
           least((date_trunc('month', p_month::timestamp) + interval '1 month - 1 day')::date,
                 (now() at time zone 'Europe/Prague')::date) as last_day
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
      and te.started_at >= b.first_day::timestamp at time zone 'Europe/Prague'
      and te.started_at < (b.last_day + 1)::timestamp at time zone 'Europe/Prague'
  )
  select jsonb_build_object(
    'tasks', coalesce((
      select jsonb_agg(jsonb_build_object('title', x.title, 'seconds', x.sec) order by x.sec desc, x.title)
      from (select title, sum(sec) as sec from e group by title) x
    ), '[]'::jsonb),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', to_char(d.day, 'YYYY-MM-DD'),
        'seconds', coalesce((select sum(sec) from e where e.day = d.day::date), 0),
        'tasks', coalesce((
          select jsonb_agg(jsonb_build_object('title', x.title, 'seconds', x.sec) order by x.sec desc, x.title)
          from (select title, sum(sec) as sec from e where e.day = d.day::date group by title) x
        ), '[]'::jsonb)
      ) order by d.day desc)
      from generate_series(b.first_day::timestamp, b.last_day::timestamp, interval '1 day') as d(day)
    ), '[]'::jsonb)
  )
  from link l cross join b;
$$;

revoke all on function public.public_hours_month(text, date) from public, anon, authenticated;
grant execute on function public.public_hours_month(text, date) to service_role;

commit;
