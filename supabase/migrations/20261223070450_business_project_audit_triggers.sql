create or replace function public.audit_business_project_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid;
  action_name text;
  target_id text;
  org_id text;
  summary_text text;
begin
  actor := coalesce(auth.uid(), case when TG_OP = 'DELETE' then OLD.created_by else NEW.created_by end);
  if TG_OP = 'DELETE' then
    target_id := OLD.id;
    org_id := OLD.organization_id;
    action_name := 'business_project_deleted';
    summary_text := 'Projeto empresarial "' || OLD.name || '" removido.';
  elsif TG_OP = 'INSERT' then
    target_id := NEW.id;
    org_id := NEW.organization_id;
    action_name := 'business_project_created';
    summary_text := 'Projeto empresarial "' || NEW.name || '" criado.';
  else
    target_id := NEW.id;
    org_id := NEW.organization_id;
    action_name := 'business_project_updated';
    summary_text := 'Projeto empresarial "' || NEW.name || '" atualizado.';
  end if;
  insert into public.platform_audit_logs (actor_uid, action, target_type, target_id, summary, metadata)
  values (actor, action_name, 'business_project', target_id, summary_text,
    jsonb_build_object('organization_id', org_id, 'status', case when TG_OP='DELETE' then OLD.status else NEW.status end));
  return case when TG_OP = 'DELETE' then OLD else NEW end;
end;
$$;

drop trigger if exists business_projects_audit_trigger on public.business_projects;
create trigger business_projects_audit_trigger
after insert or update or delete on public.business_projects
for each row execute function public.audit_business_project_change();

create or replace function public.audit_project_link_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid;
  project text;
  client text;
  org text;
  action_name text;
begin
  actor := coalesce(auth.uid(), case when TG_OP = 'DELETE' then OLD.created_by else NEW.created_by end);
  project := case when TG_OP = 'DELETE' then OLD.project_id else NEW.project_id end;
  client := case when TG_OP = 'DELETE' then OLD.client_id else NEW.client_id end;
  org := case when TG_OP = 'DELETE' then OLD.organization_id else NEW.organization_id end;
  action_name := case when TG_OP = 'DELETE' then 'project_client_unlinked' else 'project_client_linked' end;
  insert into public.platform_audit_logs (actor_uid, action, target_type, target_id, summary, metadata)
  values (actor, action_name, 'business_project_client', project,
    case when TG_OP = 'DELETE' then 'Cliente desvinculado do projeto.' else 'Cliente vinculado ao projeto.' end,
    jsonb_build_object('organization_id', org, 'client_id', client, 'project_id', project));
  return case when TG_OP = 'DELETE' then OLD else NEW end;
end;
$$;

drop trigger if exists business_project_clients_audit_trigger on public.business_project_clients;
create trigger business_project_clients_audit_trigger
after insert or delete on public.business_project_clients
for each row execute function public.audit_project_link_change();

create or replace function public.audit_project_context_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid;
  record_id text;
  org text;
begin
  if OLD.project_id is not distinct from NEW.project_id then return NEW; end if;
  actor := coalesce(auth.uid(), NEW.created_by);
  record_id := NEW.id;
  org := NEW.organization_id;
  insert into public.platform_audit_logs (actor_uid, action, target_type, target_id, summary, metadata)
  values (actor, 'record_project_context_changed', TG_TABLE_NAME, record_id,
    'Registro associado a projeto empresarial.',
    jsonb_build_object('organization_id', org, 'previous_project_id', OLD.project_id, 'project_id', NEW.project_id));
  return NEW;
end;
$$;

do $$
declare item record;
begin
  for item in select * from (values
    ('jobs','jobs_project_context_audit'),
    ('properties','properties_project_context_audit'),
    ('documents','documents_project_context_audit'),
    ('property_evidence','property_evidence_project_context_audit'),
    ('reports','reports_project_context_audit')
  ) as t(table_name, trigger_name)
  loop
    execute format('drop trigger if exists %I on public.%I', item.trigger_name, item.table_name);
    execute format('create trigger %I after update of project_id on public.%I for each row execute function public.audit_project_context_change()', item.trigger_name, item.table_name);
  end loop;
end $$;
