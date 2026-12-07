-- The read of drivers (FR-150): get_context and Ask's reads tell the published drivers of what
-- they read, in a part of their own, while a lab switch production refuses is on
-- (FOOTNOTE_LAB_DRIVERS). So the published drivers of an edition also say what an item served to
-- an agent says: its version, risk and claim level, check date, owner, sources, don't conclude line
-- and how it was accepted. What a new driver's clash reads is as it was. serving_items still
-- leaves out every driver, so a driver never matches a question as context.
DROP FUNCTION public.serving_drivers(bigint);

CREATE FUNCTION public.serving_drivers(p_seq bigint) RETURNS TABLE(item_id text, version_id uuid, version_no integer, title text, summary text, area_id text, audience_groups text[], moves_from text, moves_to text, moves_way text, moves_part boolean, valid_from date, valid_until date, value_keys text[], dimension_keys text[], conflicts text[], replaces text[], risk public.risk_level, claim public.claim_level, review_date date, owner_id uuid, evidence jsonb, not_to_conclude text, accepted_on date, accepted_as public.decision_capacity, accepted_area text, first_edition text, without_review boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  select s.item_id, v.id, v.version_no, v.title, v.summary, v.area_id, v.audience_groups, v.moves_from, v.moves_to, v.moves_way, v.moves_part,
         v.valid_from, v.valid_until,
         coalesce((select array_agg(d.value_key order by d.value_key) from item_version_dimension_values d where d.version_id = v.id), '{}'),
         coalesce((select array_agg(d.dimension_key order by d.dimension_key) from item_version_dimensions d where d.version_id = v.id), '{}'),
         coalesce((select array_agg(c.other_item_id order by c.other_item_id) from item_version_conflicts c where c.version_id = v.id), '{}'),
         coalesce((select array_agg(x.replaced_item_id order by x.replaced_item_id) from item_version_replaces x where x.version_id = v.id), '{}'),
         v.risk, v.claim, v.review_date, v.owner_id,
         coalesce((select jsonb_agg(jsonb_build_object('url', ev.url, 'quote', ev.quote, 'read_on', ev.read_on) order by ev.position) from item_version_evidence ev where ev.version_id = v.id), '[]'),
         v.not_to_conclude,
         r.accepted_on, r.accepted_as, r.accepted_area, r.first_edition, r.without_review
    from item_version_service s
    join item_versions v on v.id = s.version_id
    cross join lateral cl_version_review(v.id) r
   where s.editions @> p_seq and v.kind = 'driver' $$;
