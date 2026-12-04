-- A fifth kind of context item, a driver (FR-150): what moves a metric, as its owner's dated
-- claim. Its own migration, since the next one uses the new value in its checks and functions.
ALTER TYPE public.item_kind ADD VALUE 'driver';
