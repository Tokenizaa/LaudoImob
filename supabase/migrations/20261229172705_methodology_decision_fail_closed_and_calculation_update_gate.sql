-- Fail-closed professional decisions and enforce the methodology gate on every calculation update.
alter table public.methodology_catalog_criteria
  drop constraint if exists methodology_catalog_criteria_severity_check;
alter table public.methodology_catalog_criteria
  add constraint methodology_catalog_criteria_severity_check
  check (severity in ('informational','requirement','condition','preference','hard_blocker'));

drop policy if exists methodology_decisions_insert_org on public.methodology_decisions;
create policy methodology_decisions_insert_org
on public.methodology_decisions
for insert to authenticated
with check (
  public.has_org_permission(organization_id, 'valuation.execute')
  and confirmed_by = (select auth.uid())
  and exists (
    select 1 from public.jobs j
    where j.id = job_id and j.organization_id = methodology_decisions.organization_id
  )
  and exists (
    select 1 from public.methodology_catalog_versions v
    where v.version = catalog_version and v.status = 'published'
  )
  and (
    professional_id is null
    or exists (
      select 1 from public.professionals p
      where p.id = professional_id
        and p.organization_id = methodology_decisions.organization_id
        and p.registration_number = professional_registration
        and p.name = professional_name
        and p.deleted_at is null
    )
  )
  and evaluation_snapshot->>'methodId' = method_id
  and evaluation_snapshot->>'catalogVersion' = catalog_version
  and evaluation_snapshot->>'decisionStatus' = candidate_status
  and evaluation_snapshot->>'contextFingerprint' = context_fingerprint
  and jsonb_typeof(evaluation_snapshot->'criteriaEvaluations') = 'array'
  and jsonb_array_length(evaluation_snapshot->'criteriaEvaluations') > 0
  and coalesce(jsonb_array_length(evaluation_snapshot->'missingContext'), 0) = 0
  and coalesce(jsonb_array_length(evaluation_snapshot->'missingEvidence'), 0) = 0
  and coalesce(jsonb_array_length(evaluation_snapshot->'unknownEvidence'), 0) = 0
  and coalesce(jsonb_array_length(evaluation_snapshot->'unverifiedEvidence'), 0) = 0
  and coalesce(jsonb_array_length(evaluation_snapshot->'conflictingEvidence'), 0) = 0
  and coalesce(jsonb_array_length(evaluation_snapshot->'pendingEvidence'), 0) = 0
  and coalesce(jsonb_array_length(evaluation_snapshot->'conflicts'), 0) = 0
  and exists (
    select 1 from public.methodology_catalog_criteria c
    where c.catalog_version = methodology_decisions.catalog_version
      and c.method_id = methodology_decisions.method_id
      and c.lifecycle = 'approved'
  )
  and not exists (
    select 1
    from public.methodology_catalog_criteria c
    where c.catalog_version = methodology_decisions.catalog_version
      and c.method_id = methodology_decisions.method_id
      and c.lifecycle = 'approved'
      and (
        jsonb_typeof(c.source_references) <> 'array'
        or jsonb_array_length(c.source_references) = 0
        or exists (
          select 1
          from jsonb_array_elements(c.source_references) s
          where coalesce(s->>'verificationStatus','') <> 'verified'
             or coalesce(s->>'licenseStatus','') <> 'cleared'
             or coalesce(s->>'documentId','') = ''
             or coalesce(s->>'excerptId','') = ''
             or (
               s->>'authority' = 'primary_normative'
               and (
                 coalesce(s->>'edition','') = ''
                 or coalesce(s->>'clauseOrItem','') = ''
                 or coalesce(s->>'page','') = ''
                 or coalesce(s->>'verifiedAt','') = ''
               )
             )
        )
        or not exists (
          select 1
          from jsonb_array_elements(evaluation_snapshot->'criteriaEvaluations') ce
          where ce->>'criterionId' = c.id
            and (
              ce->>'status' = 'satisfied'
              or (
                candidate_status = 'eligible_with_conditions'
                and conditions_reviewed
                and c.severity = 'condition'
                and ce->>'status' = 'not_satisfied'
              )
            )
            and not exists (
              select 1
              from jsonb_array_elements(c.source_references) s
              where not exists (
                select 1
                from jsonb_array_elements_text(coalesce(ce->'sourceIds','[]'::jsonb)) source_id
                where source_id = s->>'sourceId'
              )
            )
        )
      )
  )
  and not exists (
    select 1
    from jsonb_array_elements(evaluation_snapshot->'criteriaEvaluations') ce
    where not exists (
      select 1 from public.methodology_catalog_criteria c
      where c.id = ce->>'criterionId'
        and c.catalog_version = methodology_decisions.catalog_version
        and c.method_id = methodology_decisions.method_id
        and c.lifecycle = 'approved'
    )
  )
);

drop policy if exists methodology_decision_events_insert_org on public.methodology_decision_events;
create policy methodology_decision_events_insert_org
on public.methodology_decision_events
for insert to authenticated
with check (
  public.has_org_permission(organization_id, 'valuation.execute')
  and actor_id = (select auth.uid())
  and exists (
    select 1 from public.methodology_decisions d
    where d.id = decision_id and d.organization_id = methodology_decision_events.organization_id
  )
  and (
    event_type <> 'revalidated'
    or exists (
      select 1
      from public.methodology_decision_events previous
      where previous.decision_id = methodology_decision_events.decision_id
        and previous.organization_id = methodology_decision_events.organization_id
        and previous.event_type = 'invalidated'
        and not exists (
          select 1
          from public.methodology_decision_events newer
          where newer.decision_id = previous.decision_id
            and newer.organization_id = previous.organization_id
            and (newer.created_at, newer.id) > (previous.created_at, previous.id)
        )
    )
  )
);

drop trigger if exists calculations_require_methodology_decision on public.calculations;
create trigger calculations_require_methodology_decision
before insert or update on public.calculations
for each row execute function public.enforce_calculation_methodology_decision();
