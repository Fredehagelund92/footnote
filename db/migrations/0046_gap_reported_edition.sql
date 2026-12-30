-- A gap is also covered when its topic is answered by what was published without its card: the
-- gaps.detect job asks the engine about each open missing gap (FR-609). A topic someone reported as
-- missing something is answered only by what they had not seen, so a gap keeps the edition agents got
-- at its latest report: null when it has none, or when nothing was live then.
ALTER TABLE public.gaps ADD COLUMN reported_edition_seq bigint REFERENCES public.editions(seq);

-- For the reports already counted, the edition agents got when the gap's hour began.
UPDATE public.gaps g
   SET reported_edition_seq = (select max(e.seq) from editions e where e.created_at <= g.status_since)
 WHERE exists (select 1 from gap_weekly_counts w where w.gap_id = g.id and w.reports > 0);

CREATE OR REPLACE FUNCTION public.cl_gap_touch(p_topic uuid, p_type public.gap_type, p_case smallint, p_seen timestamp with time zone, p_first timestamp with time zone DEFAULT NULL::timestamp with time zone, p_reports integer DEFAULT 0, p_note text DEFAULT NULL::text, p_note_source text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  g gaps%rowtype;
  v_last date := (p_seen at time zone 'UTC')::date;
  v_first date := (coalesce(p_first, p_seen) at time zone 'UTC')::date;
begin
  perform pg_advisory_xact_lock(hashtextextended('cl.gap:' || p_topic || ':' || p_type, 0));
  select * into g from gaps where topic_id = p_topic and type = p_type
   order by status = 'open' desc, status = 'wont_fix' desc, status_since desc, created_at desc
   limit 1;
  if not found or (g.status = 'resolved' and p_seen > g.status_since) then
    insert into gaps (topic_id, type, opened_by_case, first_seen, last_seen)
    values (p_topic, p_type, p_case, v_first, v_last) returning * into g;
  elsif g.status = 'resolved' then
    return g.id;
  else
    update gaps set last_seen = greatest(last_seen, v_last) where id = g.id;
  end if;
  if p_reports > 0 then
    update gaps set reported_edition_seq = (select seq from live_edition) where id = g.id;
    insert into gap_weekly_counts (gap_id, week, reports)
    values (g.id, date_trunc('week', p_seen at time zone 'UTC')::date, p_reports)
    on conflict (gap_id, week) do update set reports = gap_weekly_counts.reports + excluded.reports;
  end if;
  if p_note is not null then
    insert into gap_notes (gap_id, source, note) values (g.id, p_note_source, p_note);
  end if;
  return g.id;
end $$;
