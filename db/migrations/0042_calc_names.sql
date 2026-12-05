-- A metric's calculation names (CON-207): the definitions it takes and the columns its own
-- calculation reads, by name, never the calculation. They are only read to find families "from a
-- rate" and what a family means (FR-142), never shown as a tree or as a relation between metrics,
-- so the columns take the name of what they hold. The refs index went with the tree that walked
-- them; the check follows the columns and keeps its rule.
drop index public.definitions_built_from_refs;

alter table public.definitions rename column built_from_refs to calc_refs;
alter table public.definitions rename column built_from_columns to calc_columns;
alter table public.definitions
  rename constraint definitions_built_from_check to definitions_calc_check;
