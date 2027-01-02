revoke all on public.property_research_runs from anon;
revoke all on public.property_research_candidates from anon;
revoke all on public.property_research_candidate_observations from anon;
revoke all on public.market_samples from anon;
revoke all on function public.enforce_market_sample_approved_provenance() from public, anon, authenticated;
