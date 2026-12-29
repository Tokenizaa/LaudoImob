create table if not exists public.methodology_catalog_versions (
 version text primary key, status text not null check(status in ('draft','published','deprecated')),
 catalog_snapshot jsonb not null, published_at timestamptz, created_at timestamptz not null default now(),
 check(status <> 'published' or published_at is not null)
);
create table if not exists public.methodology_catalog_methods (
 catalog_version text not null references public.methodology_catalog_versions(version) on delete restrict,
 method_id text not null check(method_id in ('comparativo_direto','involutivo','evolutivo','capitalizacao_renda','comparacao_direta_custo','quantificacao_custo')),
 label text not null, objective text not null check(objective in ('identify_value','identify_cost','economic_feasibility')),
 definition jsonb not null, primary key(catalog_version,method_id)
);
create table if not exists public.methodology_catalog_criteria (
 id text primary key, catalog_version text not null references public.methodology_catalog_versions(version) on delete restrict,
 method_id text not null, criterion_version text not null,
 lifecycle text not null check(lifecycle in ('draft','needs_source_validation','reviewed','approved','deprecated')),
 severity text not null check(severity in ('informational','condition','hard_blocker')),
 criterion jsonb not null, source_references jsonb not null default '[]'::jsonb, created_at timestamptz not null default now(),
 foreign key(catalog_version,method_id) references public.methodology_catalog_methods(catalog_version,method_id) on delete restrict
);
create table if not exists public.methodology_decisions (
 id text primary key, organization_id text not null references public.organizations(id) on delete cascade,
 job_id text not null references public.jobs(id) on delete cascade,
 appraisal_id text references public.appraisals(id) on delete set null,
 method_id text not null check(method_id in ('comparativo_direto','involutivo','evolutivo','capitalizacao_renda','comparacao_direta_custo','quantificacao_custo')),
 catalog_version text not null references public.methodology_catalog_versions(version) on delete restrict,
 candidate_status text not null check(candidate_status in ('eligible','eligible_with_conditions')),
 decision_status text not null check(decision_status in ('confirmed','rejected','superseded')),
 rationale text not null check(char_length(btrim(rationale)) >= 20),
 conditions_reviewed boolean not null default false,
 professional_id text references public.professionals(id) on delete restrict,
 professional_name text not null check(char_length(btrim(professional_name)) >= 3),
 professional_council text not null check(char_length(btrim(professional_council)) >= 2),
 professional_registration text not null check(char_length(btrim(professional_registration)) >= 2),
 professional_user_id uuid references auth.users(id) on delete set null,
 confirmed_by uuid not null references auth.users(id) on delete restrict,
 confirmed_at timestamptz not null, context_fingerprint text not null,
 evaluation_snapshot jsonb not null,
 supersedes_decision_id text references public.methodology_decisions(id) on delete restrict,
 created_at timestamptz not null default now(),
 check(candidate_status <> 'eligible_with_conditions' or conditions_reviewed)
);
create index if not exists idx_methodology_decisions_job on public.methodology_decisions(organization_id,job_id,created_at desc);
create table if not exists public.methodology_decision_events (
 id bigint generated always as identity primary key,
 organization_id text not null references public.organizations(id) on delete cascade,
 decision_id text not null references public.methodology_decisions(id) on delete restrict,
 event_type text not null check(event_type in ('invalidated','revalidated','note')),
 reason text not null check(char_length(btrim(reason)) >= 10),
 payload jsonb not null default '{}'::jsonb, actor_id uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now()
);
create index if not exists idx_methodology_decision_events_decision on public.methodology_decision_events(decision_id,created_at desc);
alter table public.calculations add column if not exists methodology_decision_id text references public.methodology_decisions(id) on delete restrict;
alter table public.calculations drop constraint if exists calculations_method_check;
alter table public.calculations add constraint calculations_method_check check(method in ('comparativo_direto','evolutivo','involutivo','capitalizacao_renda','comparacao_direta_custo','quantificacao_custo'));
create or replace function public.enforce_methodology_decision_immutability()
returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'Registros metodológicos são imutáveis; registre nova versão ou evento.'; end;
$$;
drop trigger if exists methodology_decisions_immutable on public.methodology_decisions;
create trigger methodology_decisions_immutable before update or delete on public.methodology_decisions for each row execute function public.enforce_methodology_decision_immutability();
drop trigger if exists methodology_decision_events_immutable on public.methodology_decision_events;
create trigger methodology_decision_events_immutable before update or delete on public.methodology_decision_events for each row execute function public.enforce_methodology_decision_immutability();
create or replace function public.enforce_calculation_methodology_decision()
returns trigger language plpgsql set search_path = '' as $$
declare v_decision public.methodology_decisions%rowtype; v_invalidated boolean;
begin
 if new.methodology_decision_id is null then raise exception 'Cálculo bloqueado: decisão metodológica profissional confirmada é obrigatória.'; end if;
 select * into v_decision from public.methodology_decisions d where d.id=new.methodology_decision_id;
 if not found or v_decision.organization_id<>new.organization_id or v_decision.job_id<>new.job_id or v_decision.method_id<>new.method or v_decision.decision_status<>'confirmed' then
   raise exception 'Cálculo bloqueado: decisão metodológica não corresponde à empresa, trabalho, método ou estado confirmado.';
 end if;
 select exists(select 1 from public.methodology_decision_events e where e.decision_id=v_decision.id and e.event_type='invalidated') into v_invalidated;
 if v_invalidated then raise exception 'Cálculo bloqueado: decisão metodológica invalidada; reavalie e confirme novamente.'; end if;
 return new;
end; $$;
drop trigger if exists calculations_require_methodology_decision on public.calculations;
create trigger calculations_require_methodology_decision before insert or update of organization_id,job_id,method,methodology_decision_id on public.calculations for each row execute function public.enforce_calculation_methodology_decision();
alter table public.methodology_catalog_versions enable row level security;
alter table public.methodology_catalog_methods enable row level security;
alter table public.methodology_catalog_criteria enable row level security;
alter table public.methodology_decisions enable row level security;
alter table public.methodology_decision_events enable row level security;
create policy methodology_catalog_versions_read_published on public.methodology_catalog_versions for select to authenticated using(status='published');
create policy methodology_catalog_methods_read_published on public.methodology_catalog_methods for select to authenticated using(exists(select 1 from public.methodology_catalog_versions v where v.version=catalog_version and v.status='published'));
create policy methodology_catalog_criteria_read_published on public.methodology_catalog_criteria for select to authenticated using(lifecycle='approved' and exists(select 1 from public.methodology_catalog_versions v where v.version=catalog_version and v.status='published'));
create policy methodology_decisions_select_org on public.methodology_decisions for select to authenticated using(public.is_active_org_member(organization_id));
create policy methodology_decisions_insert_org on public.methodology_decisions for insert to authenticated with check(
 public.has_org_permission(organization_id,'valuation.execute') and confirmed_by=(select auth.uid())
 and exists(select 1 from public.jobs j where j.id=job_id and j.organization_id=methodology_decisions.organization_id)
 and exists(select 1 from public.methodology_catalog_versions v where v.version=catalog_version and v.status='published')
 and (professional_id is null or exists(select 1 from public.professionals p where p.id=professional_id and p.organization_id=methodology_decisions.organization_id and p.registration_number=professional_registration and p.name=professional_name and p.deleted_at is null))
);
create policy methodology_decision_events_select_org on public.methodology_decision_events for select to authenticated using(public.is_active_org_member(organization_id));
create policy methodology_decision_events_insert_org on public.methodology_decision_events for insert to authenticated with check(
 public.has_org_permission(organization_id,'valuation.execute') and actor_id=(select auth.uid())
 and exists(select 1 from public.methodology_decisions d where d.id=decision_id and d.organization_id=methodology_decision_events.organization_id)
);
grant select on public.methodology_catalog_versions,public.methodology_catalog_methods,public.methodology_catalog_criteria to authenticated;
grant select,insert on public.methodology_decisions,public.methodology_decision_events to authenticated;
grant select,insert on public.methodology_catalog_versions,public.methodology_catalog_methods,public.methodology_catalog_criteria,public.methodology_decisions,public.methodology_decision_events to service_role;
insert into public.methodology_catalog_versions(version,status,catalog_snapshot,published_at)
values('methodology-catalog/1.1.0','published',jsonb_build_object('version','methodology-catalog/1.1.0','source','src/catalog/methodologyCatalog.ts','normativeApproval','fail_closed','approvedNormativeCriteria',0),now()) on conflict(version) do nothing;
insert into public.methodology_catalog_methods(catalog_version,method_id,label,objective,definition) values
('methodology-catalog/1.1.0','comparativo_direto','Método Comparativo Direto de Dados de Mercado','identify_value','{"engine":"valuationEngine","available":true}'::jsonb),
('methodology-catalog/1.1.0','involutivo','Método Involutivo','identify_value','{"engine":"valuationEngine","available":true}'::jsonb),
('methodology-catalog/1.1.0','evolutivo','Método Evolutivo','identify_value','{"engine":"valuationEngine","available":true}'::jsonb),
('methodology-catalog/1.1.0','capitalizacao_renda','Método da Capitalização da Renda','identify_value','{"engine":"valuationEngine","available":true}'::jsonb),
('methodology-catalog/1.1.0','comparacao_direta_custo','Método da Comparação Direta de Custo','identify_cost','{"engine":"pending","available":false}'::jsonb),
('methodology-catalog/1.1.0','quantificacao_custo','Método da Quantificação de Custo','identify_cost','{"engine":"pending","available":false}'::jsonb)
on conflict(catalog_version,method_id) do nothing;
