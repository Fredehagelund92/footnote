-- Later (FR-623): a person puts an Inbox card away until a day, for themselves only. It is their own
-- time, never a decision: the card stays in its other owners' Inboxes, a gap stays open and keeps
-- counting, and nobody is told. No job brings it back: the Inbox read compares `until` with now, and
-- a card whose day came is back until the person opens it or decides it, which takes its row away.
-- Agents never read it: nothing here is granted to the serving or the analytics role.
CREATE TABLE public.card_later (
    person_id uuid NOT NULL REFERENCES public.people(id),
    card text NOT NULL,
    until timestamp with time zone NOT NULL,
    put_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT card_later_pkey PRIMARY KEY (person_id, card),
    CONSTRAINT card_later_card_check CHECK ((card ~ '^[a-z]+:[A-Za-z0-9_.:-]{1,80}$'::text)),
    CONSTRAINT card_later_until_check CHECK ((until > put_at))
);

ALTER TABLE public.card_later ENABLE ROW LEVEL SECURITY;

CREATE POLICY card_later_own ON public.card_later USING ((person_id = public.cl_person())) WITH CHECK ((person_id = public.cl_person()));
