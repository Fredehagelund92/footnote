-- A driver (FR-150): what moves a metric, as its owner's dated claim, with a reason, a source, an
-- owner, a place, dates and a check date. It is a context item of its own kind, so versions,
-- review, publish, editions and undo work as they do for any item. What it says is four columns
-- of its version: the metric that moves, the metric it moves, which way, and whether it is part
-- of how the second is calculated. Its two metrics are never its scope, so a question never
-- matches it as context.
ALTER TABLE public.item_versions
  ADD COLUMN moves_from text,
  ADD COLUMN moves_to text,
  ADD COLUMN moves_way text,
  ADD COLUMN moves_part boolean,
  -- Set exactly for a driver, all four together.
  ADD CONSTRAINT item_versions_moves_check CHECK (
    ((kind = 'driver'::public.item_kind) = (moves_from IS NOT NULL))
    AND ((moves_from IS NULL) = (moves_to IS NULL))
    AND ((moves_from IS NULL) = (moves_way IS NULL))
    AND ((moves_from IS NULL) = (moves_part IS NULL))),
  ADD CONSTRAINT item_versions_moves_keys_check CHECK (
    (moves_from IS NULL)
    OR ((moves_from ~ '^(metric|group):[a-z0-9_]+$'::text) AND (moves_to ~ '^(metric|group):[a-z0-9_]+$'::text)
        AND (moves_from <> moves_to) AND (moves_way = ANY (ARRAY['same'::text, 'opposite'::text, 'either'::text])))),
  -- A driver always has a check date, even with an end date: it cannot be switched off (FR-127).
  ADD CONSTRAINT item_versions_driver_review_check CHECK (
    (kind <> 'driver'::public.item_kind) OR (review_date IS NOT NULL));

-- A driver names its two metrics in what it moves, never in its scope, which holds only the place
-- it holds in: none is every market. Every other item still names something it applies to.
CREATE OR REPLACE FUNCTION public.item_versions_scope_nonempty() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  if new.kind = 'driver' then
    if exists (select 1 from item_version_metrics where version_id = new.id) then
      raise exception 'driver version % names a metric in its scope', new.id using errcode = 'check_violation';
    end if;
  elsif not exists (select 1 from item_version_metrics where version_id = new.id)
     and not exists (select 1 from item_version_dimension_values where version_id = new.id)
     and not exists (select 1 from item_version_dimensions where version_id = new.id) then
    raise exception 'item version % names no metric, no dimension value and no dimension', new.id using errcode = 'check_violation';
  end if;
  return null;
end $$;

-- What moves a metric and what it moves are read by either end.
CREATE INDEX item_versions_moves_from_idx ON public.item_versions (moves_from) WHERE (moves_from IS NOT NULL);
CREATE INDEX item_versions_moves_to_idx ON public.item_versions (moves_to) WHERE (moves_to IS NOT NULL);

-- An item's document says what a driver says.
CREATE OR REPLACE VIEW public.v_item_doc AS
 SELECT l.id,
    l.status,
    l.area_id,
    l.kind,
    l.updated_at,
    l.title,
    (jsonb_strip_nulls(jsonb_build_object('body', l.body, 'summaryMarkup', l.summary_markup, 'bodyMarkup', l.body_markup)) || jsonb_build_object('id', l.id, 'kind', l.kind, 'areaId', l.area_id, 'status', l.status, 'version', l.version_no, 'title', l.title, 'summary', l.summary, 'references', COALESCE(( SELECT jsonb_agg(r.definition_ref ORDER BY r.definition_ref) AS jsonb_agg
           FROM public.item_version_refs r
          WHERE (r.version_id = l.version_id)), '[]'::jsonb), 'scope', jsonb_build_object('metrics', COALESCE(( SELECT jsonb_agg(CASE WHEN (m.metric_key ~~ 'metric:%'::text) THEN substr(m.metric_key, 8) ELSE m.metric_key END ORDER BY m.metric_key) AS jsonb_agg
           FROM public.item_version_metrics m
          WHERE (m.version_id = l.version_id)), '[]'::jsonb), 'dimensions', COALESCE(( SELECT jsonb_agg(substr(d.dimension_key, 5) ORDER BY d.dimension_key) AS jsonb_agg
           FROM public.item_version_dimensions d
          WHERE (d.version_id = l.version_id)), '[]'::jsonb), 'dimensionValues', COALESCE(( SELECT jsonb_agg(jsonb_build_object('dimension', substr(d.dimension_key, 5), 'value', split_part(d.value_key, '/'::text, 2)) ORDER BY d.value_key) AS jsonb_agg
           FROM public.item_version_dimension_values d
          WHERE (d.version_id = l.version_id)), '[]'::jsonb)), 'validity', jsonb_build_object('start', l.valid_from, 'end', l.valid_until), 'reviewDate', l.review_date, 'reviewQuestion',
        CASE
            WHEN (((l.kind)::text = 'issue'::text) AND (l.valid_until IS NULL)) THEN 'still_going_on'::text
            ELSE 'still_correct'::text
        END, 'evidence', COALESCE(( SELECT jsonb_agg(jsonb_build_object('url', ev.url, 'quote', ev.quote, 'date', ev.read_on) ORDER BY ev."position") AS jsonb_agg
           FROM public.item_version_evidence ev
          WHERE (ev.version_id = l.version_id)), '[]'::jsonb), 'claimLevel', l.claim, 'riskLevel', l.risk, 'notToConclude', l.not_to_conclude, 'checkFlag', f.flag, 'audience',
        CASE
            WHEN (l.audience_groups IS NULL) THEN jsonb_build_object('kind', 'everyone')
            ELSE jsonb_build_object('kind', 'groups', 'groups', to_jsonb(l.audience_groups))
        END, 'changeMarks', COALESCE(( SELECT jsonb_object_agg(r.definition_ref, r.change_mark) AS jsonb_object_agg
           FROM public.item_version_refs r
          WHERE (r.version_id = l.version_id)), '{}'::jsonb), 'ownerId', l.owner_id, 'proposerId', l.proposer_id, 'createdVia', l.created_via, 'createdAt', to_char((l.created_at AT TIME ZONE 'UTC'::text), 'YYYY-MM-DD"T"HH24:MI:SS"Z"'::text), 'updatedAt', to_char((l.updated_at AT TIME ZONE 'UTC'::text), 'YYYY-MM-DD"T"HH24:MI:SS"Z"'::text)) || COALESCE(( SELECT jsonb_build_object('moves', jsonb_build_object('from', v.moves_from, 'to', v.moves_to, 'way', v.moves_way, 'part', v.moves_part))
           FROM public.item_versions v
          WHERE ((v.id = l.version_id) AND (v.moves_from IS NOT NULL))), '{}'::jsonb)) AS doc,
    l.version_id,
    l.summary,
    l.valid_from,
    l.audience_groups
   FROM (public.v_item_current_all l
     LEFT JOIN ( SELECT DISTINCT ON (o.item_id) o.item_id,
            o.flag
           FROM public.v_overlay_on o
          WHERE ((o.kind = 'flag_on'::text) AND (o.item_id IS NOT NULL))
          ORDER BY o.item_id, (o.flag = 'source_missing'::public.source_flag) DESC) f ON ((f.item_id = l.id)));

-- Whether an item is a driver, by its id; an id that names no item is not.
CREATE FUNCTION public.cl_is_driver(p_item text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$ select exists (select 1 from items i where i.id = p_item and i.kind = 'driver') $$;

-- No agent is told a driver until a test shows it gives better answers (FR-150): what agents get
-- leaves out every driver, and every link, conflict, replacement and archived row that names one.
CREATE OR REPLACE FUNCTION public.serving_items(p_seq bigint) RETURNS TABLE(item_id text, version_id uuid, version_no integer, kind public.item_kind, area_id text, title text, summary text, body text, risk public.risk_level, claim public.claim_level, audience_groups text[], valid_from date, valid_until date, review_date date, owner_id uuid, content_digest bytea, metrics text[], value_keys text[], ref_marks jsonb, conflicts text[], replaces text[], evidence jsonb, dimension_keys text[], not_to_conclude text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select s.item_id, v.id, v.version_no, v.kind, v.area_id, v.title, v.summary, v.body, v.risk, v.claim, v.audience_groups,
         v.valid_from, v.valid_until, v.review_date, v.owner_id, v.content_digest,
         coalesce((select array_agg(m.metric_key order by m.metric_key) from item_version_metrics m where m.version_id = v.id), '{}'),
         coalesce((select array_agg(d.value_key order by d.value_key) from item_version_dimension_values d where d.version_id = v.id), '{}'),
         coalesce((select jsonb_object_agg(r.definition_ref, r.change_mark) from item_version_refs r where r.version_id = v.id), '{}'),
         coalesce((select array_agg(c.other_item_id order by c.other_item_id) from item_version_conflicts c
                    where c.version_id = v.id and not cl_is_driver(c.other_item_id)), '{}'),
         coalesce((select array_agg(x.replaced_item_id order by x.replaced_item_id) from item_version_replaces x
                    where x.version_id = v.id and not cl_is_driver(x.replaced_item_id)), '{}'),
         coalesce((select jsonb_agg(jsonb_build_object('url', ev.url, 'quote', ev.quote, 'read_on', ev.read_on) order by ev.position) from item_version_evidence ev where ev.version_id = v.id), '[]'),
         coalesce((select array_agg(d.dimension_key order by d.dimension_key) from item_version_dimensions d where d.version_id = v.id), '{}'),
         v.not_to_conclude
    from item_version_service s
    join item_versions v on v.id = s.version_id
   where s.editions @> p_seq and v.kind <> 'driver' $$;

CREATE OR REPLACE FUNCTION public.serving_links(p_seq bigint) RETURNS TABLE(from_item text, rel text, to_kind text, to_id text, label text, definition_ref text, change_mark text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select s.item_id, l.rel, l.to_kind, l.to_id, l.label, l.definition_ref, l.change_mark
    from item_version_service s join v_version_links l on l.version_id = s.version_id
   where s.editions @> p_seq and not cl_is_driver(s.item_id)
     and not (l.to_kind = 'item' and cl_is_driver(l.to_id)) $$;

CREATE OR REPLACE FUNCTION public.serving_reviews(p_seq bigint) RETURNS TABLE(item_id text, accepted_on date, accepted_as public.decision_capacity, accepted_area text, first_edition text, without_review boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select s.item_id, r.accepted_on, r.accepted_as, r.accepted_area, r.first_edition, r.without_review
    from item_version_service s cross join lateral cl_version_review(s.version_id) r
   where s.editions @> p_seq and not cl_is_driver(s.item_id) $$;

CREATE OR REPLACE FUNCTION public.serving_metadata(p_seq bigint) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select jsonb_build_object(
    'areas', coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'team',a.owner_team,
        'summary',a.summary,'description',a.description) order by a.id)
      from areas a where a.archived_at is null or exists (select 1 from item_version_service s
        join item_versions v on v.id=s.version_id where s.editions @> p_seq and v.area_id=a.id and v.kind <> 'driver')), '[]'),
    'retired', coalesce((select jsonb_agg(jsonb_build_object('id',x.item_id,'areaId',v.area_id,
      'audience',v.audience_groups,'validity',jsonb_build_object('start',v.valid_from,'end',v.valid_until),
      'replacedBy',(select r.item_id from item_version_replaces rpl join item_versions r on r.id=rpl.version_id
        join item_version_service rs on rs.version_id=r.id where rpl.replaced_item_id=x.item_id and rs.editions @> p_seq order by r.item_id limit 1)))
      from (select distinct on (item_id) item_id,version_id,editions from item_version_service
        where lower(editions)<=p_seq order by item_id,lower(editions) desc) x
      join item_versions v on v.id=x.version_id where not (x.editions @> p_seq) and v.kind <> 'driver'), '[]'))
$$;

-- The published drivers of an edition, with what each says, where and when it holds and what it
-- names as replaced or disagreeing: what a new driver's clash is read from (FR-225). Never served
-- to an agent.
CREATE FUNCTION public.serving_drivers(p_seq bigint) RETURNS TABLE(item_id text, version_id uuid, title text, summary text, area_id text, audience_groups text[], moves_from text, moves_to text, moves_way text, moves_part boolean, valid_from date, valid_until date, value_keys text[], dimension_keys text[], conflicts text[], replaces text[])
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select s.item_id, v.id, v.title, v.summary, v.area_id, v.audience_groups, v.moves_from, v.moves_to, v.moves_way, v.moves_part,
         v.valid_from, v.valid_until,
         coalesce((select array_agg(d.value_key order by d.value_key) from item_version_dimension_values d where d.version_id = v.id), '{}'),
         coalesce((select array_agg(d.dimension_key order by d.dimension_key) from item_version_dimensions d where d.version_id = v.id), '{}'),
         coalesce((select array_agg(c.other_item_id order by c.other_item_id) from item_version_conflicts c where c.version_id = v.id), '{}'),
         coalesce((select array_agg(x.replaced_item_id order by x.replaced_item_id) from item_version_replaces x where x.version_id = v.id), '{}')
    from item_version_service s
    join item_versions v on v.id = s.version_id
   where s.editions @> p_seq and v.kind = 'driver' $$;
