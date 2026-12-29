create or replace function public.enforce_published_methodology_catalog_immutability()
returns trigger language plpgsql set search_path = '' as $$
declare v_version text; v_status text;
begin
  if tg_table_name = 'methodology_catalog_versions' then
    if old.status = 'published' then raise exception 'Versão publicada do catálogo é imutável; publique uma nova versão.'; end if;
  else
    v_version := coalesce(to_jsonb(old)->>'catalog_version', to_jsonb(new)->>'catalog_version');
    select status into v_status from public.methodology_catalog_versions where version = v_version;
    if v_status = 'published' then raise exception 'Conteúdo de versão publicada do catálogo é imutável; publique uma nova versão.'; end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end; $$;
drop trigger if exists methodology_catalog_versions_immutable on public.methodology_catalog_versions;
create trigger methodology_catalog_versions_immutable before update or delete on public.methodology_catalog_versions for each row execute function public.enforce_published_methodology_catalog_immutability();
drop trigger if exists methodology_catalog_methods_immutable on public.methodology_catalog_methods;
create trigger methodology_catalog_methods_immutable before insert or update or delete on public.methodology_catalog_methods for each row execute function public.enforce_published_methodology_catalog_immutability();
drop trigger if exists methodology_catalog_criteria_immutable on public.methodology_catalog_criteria;
create trigger methodology_catalog_criteria_immutable before insert or update or delete on public.methodology_catalog_criteria for each row execute function public.enforce_published_methodology_catalog_immutability();
revoke all on function public.enforce_published_methodology_catalog_immutability() from public, anon, authenticated;
grant select, insert, update, delete on public.methodology_catalog_versions, public.methodology_catalog_methods, public.methodology_catalog_criteria to service_role;

create or replace function public.enforce_calculation_methodology_decision()
returns trigger language plpgsql set search_path = '' as $$
declare v_decision public.methodology_decisions%rowtype; v_latest_event text;
begin
  if new.methodology_decision_id is null then raise exception 'Cálculo bloqueado: decisão metodológica profissional confirmada é obrigatória.'; end if;
  select * into v_decision from public.methodology_decisions d where d.id = new.methodology_decision_id;
  if not found or v_decision.organization_id <> new.organization_id or v_decision.job_id <> new.job_id
    or v_decision.method_id <> new.method or v_decision.decision_status <> 'confirmed'
    or v_decision.candidate_status not in ('eligible','eligible_with_conditions') then
    raise exception 'Cálculo bloqueado: decisão metodológica não corresponde à empresa, trabalho, método ou estado confirmado.';
  end if;
  select e.event_type into v_latest_event from public.methodology_decision_events e
  where e.decision_id = v_decision.id and e.event_type in ('invalidated','revalidated')
  order by e.created_at desc, e.id desc limit 1;
  if v_latest_event = 'invalidated' then raise exception 'Cálculo bloqueado: a decisão metodológica foi invalidada; reavalie e confirme novamente.'; end if;
  return new;
end; $$;
