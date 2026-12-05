-- Takes a value of a dimension out of service in an edition, as merging it into another value does
-- (FR-136): its words become the other value's, and the items that applied to it apply to that
-- one in the same edition. An owner of the value's domain or an admin, as for publishing it; an
-- item agents get must never name a value that is gone, so the items move first. A term of any
-- other kind is retired by deleting its domain, and a family by splitting it.
CREATE FUNCTION public.edition_close_value(p_seq bigint, p_key text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare v_area text;
begin
  select v.area_id into v_area
    from vocab_term_service s join vocab_term_versions v on v.id = s.version_id
    join vocab_terms t on t.key = s.term_key
   where s.term_key = p_key and upper_inf(s.editions) and t.kind = 'dimension_value';
  if not found then
    raise exception '% is no value agents get now', p_key using errcode = 'no_data_found';
  end if;
  if not (cl_is_admin_now() or (v_area is not null and coalesce(cl_is_owner_now(v_area), false))) then
    raise exception 'only an owner of its domain or an administrator takes a value out'
      using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from item_version_service s join item_version_dimension_values d on d.version_id = s.version_id
              where upper_inf(s.editions) and d.value_key = p_key) then
    raise exception 'context items still name %', p_key using errcode = 'foreign_key_violation';
  end if;
  update vocab_term_service set editions = int8range(lower(editions), p_seq)
   where term_key = p_key and upper_inf(editions);
end $$;
