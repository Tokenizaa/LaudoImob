-- Harden append-only evidence history against direct authenticated mutations.
REVOKE ALL ON public.property_research_candidate_observations FROM anon;
REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON public.property_research_candidate_observations FROM authenticated;
GRANT SELECT, INSERT
  ON public.property_research_candidate_observations TO authenticated;
