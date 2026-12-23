-- ============================================================================
-- Laudo Fácil V2 (BaseTécnica) — RLS, RBAC & Atomic Security RPCs
-- Migration: 20261222000002_rls_and_rbac.sql
--
-- Security invariants:
-- 1. All SECURITY DEFINER helpers fix search_path = public, auth.
-- 2. Non-recursive policies (queries go through SECURITY DEFINER helpers).
-- 3. Org A can NEVER access Org B.
-- 4. Suspended users can NEVER perform protected operations.
-- 5. consulta role is strictly read-only.
-- 6. colaborador cannot administer users, org, or templates.
-- 7. admin cannot promote self/others to owner or superadmin.
-- 8. owner cannot be removed without transfer_organization_ownership().
-- 9. Superadmin flag is exclusively controlled by backend/service_role.
-- ============================================================================

-- ============================================================================
-- 1. SECURITY DEFINER HELPER FUNCTIONS (NO RLS RECURSION)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_superadmin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND up.is_superadmin = true
      AND up.status = 'ativo'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_org_member(p_org_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT public.is_superadmin() OR EXISTS (
    SELECT 1
    FROM public.organization_members m
    JOIN public.user_profiles up ON up.id = m.user_id
    WHERE m.organization_id = p_org_id
      AND m.user_id = auth.uid()
      AND m.status = 'ativo'
      AND up.status = 'ativo'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_org_role(p_org_id text, p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT public.is_superadmin() OR EXISTS (
    SELECT 1
    FROM public.organization_members m
    JOIN public.user_profiles up ON up.id = m.user_id
    WHERE m.organization_id = p_org_id
      AND m.user_id = auth.uid()
      AND m.status = 'ativo'
      AND up.status = 'ativo'
      AND m.role = ANY (p_roles)
  );
$$;

CREATE OR REPLACE FUNCTION public.has_org_permission(p_org_id text, p_permission text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT public.is_superadmin() OR EXISTS (
    SELECT 1
    FROM public.organization_members m
    JOIN public.user_profiles up ON up.id = m.user_id
    JOIN public.role_permissions rp ON rp.role = m.role
    WHERE m.organization_id = p_org_id
      AND m.user_id = auth.uid()
      AND m.status = 'ativo'
      AND up.status = 'ativo'
      AND rp.permission_code = p_permission
  );
$$;

REVOKE ALL ON FUNCTION public.is_superadmin() FROM public;
REVOKE ALL ON FUNCTION public.is_active_org_member(text) FROM public;
REVOKE ALL ON FUNCTION public.has_org_role(text, text[]) FROM public;
REVOKE ALL ON FUNCTION public.has_org_permission(text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.is_superadmin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_active_org_member(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_org_role(text, text[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_org_permission(text, text) TO authenticated, service_role;

-- ============================================================================
-- 2. AUTH USER SYNC & ANTI-ESCALATION TRIGGERS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_display_name text;
BEGIN
  v_display_name := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'name'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'Profissional'
  );
  INSERT INTO public.user_profiles (id, display_name, email, is_superadmin, status)
  VALUES (NEW.id, left(v_display_name, 120), left(COALESCE(NEW.email, ''), 180), false, 'ativo')
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        display_name = CASE
          WHEN public.user_profiles.display_name = 'Profissional' THEN EXCLUDED.display_name
          ELSE public.user_profiles.display_name
        END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF current_setting('role', true) = 'service_role' OR current_user = 'postgres' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.is_superadmin = true THEN
      RAISE EXCEPTION 'Atribuição de superadmin bloqueada.' USING ERRCODE = '42501';
    END IF;
    NEW.status := 'ativo';
    RETURN NEW;
  END IF;

  IF NEW.is_superadmin IS DISTINCT FROM OLD.is_superadmin THEN
    RAISE EXCEPTION 'Alteração do status de superadmin bloqueada.' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Alteração de status da conta requer administrador da plataforma.' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_escalation ON public.user_profiles;
CREATE TRIGGER trg_prevent_profile_escalation
  BEFORE INSERT OR UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_privilege_escalation();

CREATE OR REPLACE FUNCTION public.prevent_member_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor_role text;
  v_active_owners integer;
  v_active_admins integer;
BEGIN
  IF current_setting('role', true) = 'service_role' OR current_user = 'postgres' OR public.is_superadmin() THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.role = 'owner' THEN
      RAISE EXCEPTION 'O proprietário não pode ser removido sem transferência prévia de propriedade.' USING ERRCODE = '42501';
    END IF;
    IF OLD.user_id = auth.uid() THEN
      RAISE EXCEPTION 'Não é permitido remover a própria conta da organização.' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  SELECT role INTO v_actor_role
  FROM public.organization_members
  WHERE organization_id = COALESCE(NEW.organization_id, OLD.organization_id)
    AND user_id = auth.uid()
    AND status = 'ativo';

  IF TG_OP = 'INSERT' THEN
    -- Allow atomic owner creation only via RPC inside the same transaction for the org owner
    IF NEW.role = 'owner' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.organizations o
        WHERE o.id = NEW.organization_id AND o.owner_uid = NEW.user_id
      ) THEN
        RAISE EXCEPTION 'Apenas o proprietário fundador pode receber o papel owner.' USING ERRCODE = '42501';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE rules
  IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.status IS DISTINCT FROM OLD.status) THEN
    IF OLD.user_id = auth.uid() THEN
      RAISE EXCEPTION 'Não é permitido alterar o próprio papel ou suspender a própria conta.' USING ERRCODE = '42501';
    END IF;

    IF OLD.role = 'owner' THEN
      RAISE EXCEPTION 'Alterações no proprietário exigem transferência formal de propriedade.' USING ERRCODE = '42501';
    END IF;

    IF NEW.role = 'owner' AND v_actor_role <> 'owner' THEN
      RAISE EXCEPTION 'Apenas o proprietário pode transferir ou atribuir o papel owner.' USING ERRCODE = '42501';
    END IF;

    IF OLD.role = 'owner' AND (NEW.role <> 'owner' OR NEW.status <> 'ativo') THEN
      SELECT count(*) INTO v_active_owners
      FROM public.organization_members
      WHERE organization_id = OLD.organization_id AND role = 'owner' AND status = 'ativo';
      IF v_active_owners <= 1 THEN
        RAISE EXCEPTION 'Não é possível remover ou suspender o último proprietário ativo.' USING ERRCODE = '42501';
      END IF;
    END IF;

    IF OLD.role IN ('owner', 'admin') AND OLD.status = 'ativo'
       AND NOT (NEW.role IN ('owner', 'admin') AND NEW.status = 'ativo') THEN
      SELECT count(*) INTO v_active_admins
      FROM public.organization_members
      WHERE organization_id = OLD.organization_id
        AND role IN ('owner', 'admin')
        AND status = 'ativo';
      IF v_active_admins <= 1 THEN
        RAISE EXCEPTION 'Não é possível rebaixar ou suspender o último administrador ativo.' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_member_escalation ON public.organization_members;
CREATE TRIGGER trg_prevent_member_escalation
  BEFORE INSERT OR UPDATE OR DELETE ON public.organization_members
  FOR EACH ROW EXECUTE FUNCTION public.prevent_member_privilege_escalation();

-- ============================================================================
-- 3. ATOMIC WORKFLOW RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.create_organization_atomic(
  p_id text,
  p_name text,
  p_cnpj text DEFAULT NULL,
  p_city text DEFAULT NULL,
  p_state text DEFAULT NULL,
  p_is_demo boolean DEFAULT false
)
RETURNS public.organizations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_name text;
  v_org public.organizations;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.' USING ERRCODE = '42501';
  END IF;

  SELECT email, display_name INTO v_email, v_name
  FROM public.user_profiles
  WHERE id = v_uid;

  IF v_email IS NULL THEN
    SELECT email, COALESCE(NULLIF(btrim(raw_user_meta_data ->> 'full_name'), ''), split_part(email, '@', 1), 'Administrador')
    INTO v_email, v_name
    FROM auth.users WHERE id = v_uid;

    INSERT INTO public.user_profiles (id, display_name, email, is_superadmin, status)
    VALUES (v_uid, left(COALESCE(v_name, 'Administrador'), 120), left(COALESCE(v_email, ''), 180), false, 'ativo')
    ON CONFLICT (id) DO NOTHING;
  END IF;

  INSERT INTO public.organizations (id, name, cnpj, city, state, owner_uid, is_demo)
  VALUES (
    p_id,
    left(btrim(p_name), 160),
    NULLIF(left(btrim(COALESCE(p_cnpj, '')), 32), ''),
    NULLIF(left(btrim(COALESCE(p_city, '')), 100), ''),
    NULLIF(upper(left(btrim(COALESCE(p_state, '')), 10)), ''),
    v_uid,
    COALESCE(p_is_demo, false)
  )
  RETURNING * INTO v_org;

  INSERT INTO public.organization_members (organization_id, user_id, display_name, email, role, status)
  VALUES (
    v_org.id,
    v_uid,
    left(COALESCE(v_name, 'Proprietário'), 120),
    left(COALESCE(v_email, ''), 180),
    'owner',
    'ativo'
  );

  UPDATE public.user_profiles
  SET default_org_id = v_org.id
  WHERE id = v_uid;

  INSERT INTO public.audit_logs (id, organization_id, actor_uid, actor_email, action, entity_type, entity_id, summary)
  VALUES (
    'log_' || replace(gen_random_uuid()::text, '-', ''),
    v_org.id,
    v_uid,
    left(COALESCE(v_email, ''), 180),
    'create',
    'organization',
    v_org.id,
    'Organização "' || v_org.name || '" criada.'
  );

  RETURN v_org;
END;
$$;

CREATE OR REPLACE FUNCTION public.transfer_organization_ownership(
  p_org_id text,
  p_new_owner_uid uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_current_owner uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.' USING ERRCODE = '42501';
  END IF;

  SELECT owner_uid INTO v_current_owner
  FROM public.organizations
  WHERE id = p_org_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_current_owner IS NULL THEN
    RAISE EXCEPTION 'Organização não encontrada.';
  END IF;

  IF v_current_owner <> v_uid AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Somente o proprietário atual ou Superadmin pode transferir a propriedade.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.organization_members
    WHERE organization_id = p_org_id AND user_id = p_new_owner_uid AND status = 'ativo'
  ) THEN
    RAISE EXCEPTION 'O novo proprietário deve ser um membro ativo da organização.';
  END IF;

  PERFORM set_config('role', 'service_role', true);
  UPDATE public.organizations SET owner_uid = p_new_owner_uid WHERE id = p_org_id;
  UPDATE public.organization_members SET role = 'admin' WHERE organization_id = p_org_id AND user_id = v_current_owner;
  UPDATE public.organization_members SET role = 'owner' WHERE organization_id = p_org_id AND user_id = p_new_owner_uid;
END;
$$;

CREATE OR REPLACE FUNCTION public.issue_report_version_atomic(
  p_org_id text,
  p_job_id text,
  p_report_id text,
  p_next_status text,
  p_reason text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_report public.reports;
  v_job public.jobs;
  v_next_version integer;
  v_ver_id text;
  v_actor_name text;
  v_actor_email text;
BEGIN
  IF NOT public.has_org_permission(p_org_id, 'reports.approve_issue') THEN
    RAISE EXCEPTION 'Sem permissão para emitir ou retificar laudos nesta organização.' USING ERRCODE = '42501';
  END IF;

  IF p_next_status NOT IN ('emitido', 'retificado') THEN
    RAISE EXCEPTION 'Status de versão inválido.';
  END IF;

  SELECT * INTO v_report
  FROM public.reports
  WHERE id = p_report_id AND organization_id = p_org_id AND job_id = p_job_id
  FOR UPDATE;

  IF v_report.id IS NULL THEN
    RAISE EXCEPTION 'Relatório não encontrado.';
  END IF;

  IF p_next_status = 'emitido' THEN
    IF v_report.locked THEN
      RAISE EXCEPTION 'Este laudo já foi emitido. Para corrigir, utilize a retificação.';
    END IF;
    v_next_version := 1;
  ELSE
    IF NOT v_report.locked THEN
      RAISE EXCEPTION 'Apenas laudos previamente emitidos podem ser retificados.';
    END IF;
    v_next_version := v_report.active_version + 1;
  END IF;

  v_ver_id := v_report.id || '_v' || v_next_version::text;

  SELECT display_name, email INTO v_actor_name, v_actor_email
  FROM public.user_profiles WHERE id = v_uid;

  INSERT INTO public.report_versions (
    id, organization_id, job_id, report_id, version_number, status,
    snapshot_reason, template_id, template_version, normative_edition,
    content_snapshot, issued_by
  )
  VALUES (
    v_ver_id, p_org_id, p_job_id, v_report.id, v_next_version, p_next_status,
    left(COALESCE(p_reason, ''), 400),
    v_report.template_id, v_report.template_version, v_report.normative_edition,
    jsonb_build_object(
      'title', v_report.title,
      'sections', v_report.sections,
      'conclusions', COALESCE(v_report.conclusions, ''),
      'responsibleName', COALESCE(v_report.responsible_name, ''),
      'artRrtNumber', COALESCE(v_report.art_rrt_number, '')
    ),
    v_uid
  );

  UPDATE public.reports
  SET status = p_next_status,
      locked = true,
      active_version = v_next_version,
      reviewer_name = COALESCE(NULLIF(v_actor_name, ''), v_actor_email, '')
  WHERE id = v_report.id;

  UPDATE public.jobs
  SET status = p_next_status
  WHERE id = p_job_id AND organization_id = p_org_id
  RETURNING * INTO v_job;

  INSERT INTO public.audit_logs (id, organization_id, actor_uid, actor_email, action, entity_type, entity_id, summary)
  VALUES (
    'log_' || replace(gen_random_uuid()::text, '-', ''),
    p_org_id, v_uid, v_actor_email, p_next_status, 'report', v_report.id,
    'Laudo ' || p_next_status || ' atomicamente na versão v' || v_next_version || ': ' || left(COALESCE(p_reason, ''), 250)
  );

  IF v_job.property_id IS NOT NULL THEN
    INSERT INTO public.documents (
      id, organization_id, property_id, job_id, report_id, name, category,
      issue_date, included_date, source_origin, notes, conference_status,
      storage_backend, version_number, statement_nature, created_by, created_by_name
    )
    VALUES (
      'pdoc_' || replace(gen_random_uuid()::text, '-', ''),
      p_org_id,
      v_job.property_id,
      p_job_id,
      v_report.id,
      left(v_report.title || ' (v' || v_next_version || ')', 200),
      CASE
        WHEN v_job.modality LIKE 'avaliacao%' THEN 'avaliacao'
        WHEN v_job.modality IN ('pericia', 'exame_tecnico') THEN 'pericia'
        ELSE 'vistoria'
      END,
      current_date,
      current_date,
      'Trabalho ' || COALESCE(v_job.code, v_job.id),
      left('Registrado automaticamente na ' || p_next_status || ': ' || COALESCE(p_reason, ''), 1500),
      p_next_status,
      'metadata_only',
      v_next_version,
      'conclusao_tecnica',
      v_uid,
      COALESCE(v_actor_name, v_actor_email, '')
    );

    INSERT INTO public.property_history_events (
      id, organization_id, property_id, job_id, event_type, title, summary, entity_type, entity_id, actor_uid, actor_name
    )
    VALUES (
      'his_' || replace(gen_random_uuid()::text, '-', ''),
      p_org_id,
      v_job.property_id,
      p_job_id,
      CASE WHEN p_next_status = 'emitido' THEN 'emissao_documento' ELSE 'retificacao' END,
      'Laudo ' || p_next_status || ' (v' || v_next_version || ')',
      left(v_report.title || ' — ' || COALESCE(p_reason, ''), 600),
      'report',
      v_report.id,
      v_uid,
      COALESCE(v_actor_name, v_actor_email, '')
    );
  END IF;

  RETURN v_next_version;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_dossier_snapshot_atomic(
  p_org_id text,
  p_property_id text,
  p_title text,
  p_reason text,
  p_export_type text,
  p_selected_document_ids text[],
  p_selected_evidence_ids text[],
  p_selected_job_ids text[],
  p_item_count integer
)
RETURNS TABLE(id text, version_number integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_next integer;
  v_snap_id text;
  v_actor_name text;
BEGIN
  IF NOT public.has_org_permission(p_org_id, 'exports.create') THEN
    RAISE EXCEPTION 'Sem permissão para criar snapshots de dossiê.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.properties
  SET dossier_last_version = dossier_last_version + 1
  WHERE public.properties.id = p_property_id AND organization_id = p_org_id
  RETURNING dossier_last_version INTO v_next;

  IF v_next IS NULL THEN
    RAISE EXCEPTION 'Imóvel não encontrado na organização.';
  END IF;

  v_snap_id := p_property_id || '_v' || v_next::text;
  SELECT COALESCE(NULLIF(display_name, ''), email, '') INTO v_actor_name
  FROM public.user_profiles WHERE public.user_profiles.id = v_uid;

  INSERT INTO public.dossier_snapshots (
    id, organization_id, property_id, version_number, title, reason, export_type,
    selected_document_ids, selected_evidence_ids, selected_job_ids, item_count,
    created_by, created_by_name
  )
  VALUES (
    v_snap_id, p_org_id, p_property_id, v_next, left(p_title, 200), left(COALESCE(p_reason, ''), 400),
    p_export_type,
    COALESCE(p_selected_document_ids, '{}'),
    COALESCE(p_selected_evidence_ids, '{}'),
    COALESCE(p_selected_job_ids, '{}'),
    GREATEST(0, COALESCE(p_item_count, 0)),
    v_uid,
    v_actor_name
  );

  INSERT INTO public.property_history_events (
    id, organization_id, property_id, event_type, title, summary, entity_type, entity_id, actor_uid, actor_name
  )
  VALUES (
    'his_' || replace(gen_random_uuid()::text, '-', ''),
    p_org_id, p_property_id, 'snapshot_dossie',
    'Snapshot v' || v_next || ': ' || left(p_title, 150),
    'Exportação (' || p_export_type || ') com ' || COALESCE(p_item_count, 0) || ' item(ns).',
    'dossier_snapshot', v_snap_id, v_uid, v_actor_name
  );

  RETURN QUERY SELECT v_snap_id, v_next;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_agent_task_lease(
  p_org_id text,
  p_task_id text,
  p_worker_id text,
  p_lease_ms integer DEFAULT 120000
)
RETURNS public.agent_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_task public.agent_tasks;
  v_claimable boolean;
BEGIN
  IF NOT public.has_org_permission(p_org_id, 'jobs.write') THEN
    RAISE EXCEPTION 'Sem permissão para executar tarefas multiagente.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_task
  FROM public.agent_tasks
  WHERE organization_id = p_org_id AND task_id = p_task_id
  FOR UPDATE;

  IF v_task.task_id IS NULL THEN
    RETURN NULL;
  END IF;

  v_claimable :=
    v_task.status IN ('queued', 'assigned', 'retrying')
    OR (v_task.status = 'running' AND v_task.lease_expires_at IS NOT NULL AND v_task.lease_expires_at < now());

  IF NOT v_claimable OR v_task.attempts >= v_task.max_attempts THEN
    RETURN NULL;
  END IF;

  UPDATE public.agent_tasks
  SET status = 'running',
      attempts = attempts + 1,
      lease_owner = p_worker_id,
      lease_expires_at = now() + (p_lease_ms || ' milliseconds')::interval,
      heartbeat_at = now(),
      started_at_iso = COALESCE(started_at_iso, now())
  WHERE organization_id = p_org_id AND task_id = p_task_id
  RETURNING * INTO v_task;

  RETURN v_task;
END;
$$;

REVOKE ALL ON FUNCTION public.create_organization_atomic(text, text, text, text, text, boolean) FROM public;
REVOKE ALL ON FUNCTION public.transfer_organization_ownership(text, uuid) FROM public;
REVOKE ALL ON FUNCTION public.issue_report_version_atomic(text, text, text, text, text) FROM public;
REVOKE ALL ON FUNCTION public.create_dossier_snapshot_atomic(text, text, text, text, text, text[], text[], text[], integer) FROM public;
REVOKE ALL ON FUNCTION public.claim_agent_task_lease(text, text, text, integer) FROM public;

GRANT EXECUTE ON FUNCTION public.create_organization_atomic(text, text, text, text, text, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.transfer_organization_ownership(text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.issue_report_version_atomic(text, text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_dossier_snapshot_atomic(text, text, text, text, text, text[], text[], text[], integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_agent_task_lease(text, text, text, integer) TO authenticated, service_role;

-- ============================================================================
-- 4. ENABLE RLS ON ALL TABLES
-- ============================================================================

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professionals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appraisals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_samples ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_searches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_research_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_research_candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calculations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspection_findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_history_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dossier_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_workspace_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_task_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reconciliation_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_execution_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.valuation_evidence_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutorial_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.image_catalog ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 5. RLS POLICIES
-- ============================================================================

-- permissions & role_permissions: read-only catalog for authenticated users
CREATE POLICY permissions_select ON public.permissions FOR SELECT TO authenticated USING (true);
CREATE POLICY role_permissions_select ON public.role_permissions FOR SELECT TO authenticated USING (true);

-- system_settings: superadmin only
CREATE POLICY system_settings_superadmin_all ON public.system_settings
  FOR ALL TO authenticated
  USING (public.is_superadmin())
  WITH CHECK (public.is_superadmin());

-- user_profiles: self read/update (no privilege escalation via trigger) + superadmin
CREATE POLICY user_profiles_select ON public.user_profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_superadmin());

CREATE POLICY user_profiles_insert ON public.user_profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid() AND is_superadmin = false);

CREATE POLICY user_profiles_update ON public.user_profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.is_superadmin())
  WITH CHECK (id = auth.uid() OR public.is_superadmin());

-- organizations
CREATE POLICY organizations_select ON public.organizations
  FOR SELECT TO authenticated
  USING (public.is_active_org_member(id));

CREATE POLICY organizations_insert ON public.organizations
  FOR INSERT TO authenticated
  WITH CHECK (owner_uid = auth.uid());

CREATE POLICY organizations_update ON public.organizations
  FOR UPDATE TO authenticated
  USING (public.has_org_permission(id, 'org.manage'))
  WITH CHECK (public.has_org_permission(id, 'org.manage'));

CREATE POLICY organizations_delete ON public.organizations
  FOR DELETE TO authenticated
  USING (public.is_superadmin() OR owner_uid = auth.uid());

-- organization_members
CREATE POLICY org_members_select ON public.organization_members
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_active_org_member(organization_id));

CREATE POLICY org_members_insert ON public.organization_members
  FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id, 'members.manage'));

CREATE POLICY org_members_update ON public.organization_members
  FOR UPDATE TO authenticated
  USING (public.has_org_permission(organization_id, 'members.manage'))
  WITH CHECK (public.has_org_permission(organization_id, 'members.manage'));

CREATE POLICY org_members_delete ON public.organization_members
  FOR DELETE TO authenticated
  USING (public.has_org_permission(organization_id, 'members.manage'));

-- organization_invitations
CREATE POLICY org_invitations_select ON public.organization_invitations
  FOR SELECT TO authenticated
  USING (public.has_org_permission(organization_id, 'members.manage'));

CREATE POLICY org_invitations_insert ON public.organization_invitations
  FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id, 'members.manage') AND invited_by = auth.uid());

CREATE POLICY org_invitations_update ON public.organization_invitations
  FOR UPDATE TO authenticated
  USING (public.has_org_permission(organization_id, 'members.manage'))
  WITH CHECK (public.has_org_permission(organization_id, 'members.manage'));

-- notifications: recipient only (or superadmin)
CREATE POLICY notifications_select ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_superadmin());

CREATE POLICY notifications_insert ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_superadmin()
    OR (organization_id IS NOT NULL AND public.has_org_permission(organization_id, 'members.manage'))
  );

CREATE POLICY notifications_update ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.is_superadmin())
  WITH CHECK (user_id = auth.uid() OR public.is_superadmin());

-- tutorial_progress: self + active org member
CREATE POLICY tutorial_progress_all ON public.tutorial_progress
  FOR ALL TO authenticated
  USING (user_id = auth.uid() AND public.is_active_org_member(organization_id))
  WITH CHECK (user_id = auth.uid() AND public.is_active_org_member(organization_id));

-- agent_departments & image_catalog: authenticated read, superadmin write
CREATE POLICY agent_departments_select ON public.agent_departments FOR SELECT TO authenticated USING (true);
CREATE POLICY agent_departments_admin ON public.agent_departments
  FOR ALL TO authenticated
  USING (public.is_superadmin()) WITH CHECK (public.is_superadmin());

CREATE POLICY image_catalog_select ON public.image_catalog FOR SELECT TO authenticated USING (true);
CREATE POLICY image_catalog_admin ON public.image_catalog
  FOR ALL TO authenticated
  USING (public.is_superadmin()) WITH CHECK (public.is_superadmin());

-- Standard org-scoped read/write tables (helper block avoids copy/paste drift)
DO $$
DECLARE
  spec RECORD;
BEGIN
  FOR spec IN
    SELECT * FROM (VALUES
      ('professionals', 'professionals.manage', 'professionals.manage'),
      ('clients', 'clients.write', 'clients.write'),
      ('properties', 'properties.write', 'properties.write'),
      ('report_templates', 'templates.manage', 'templates.manage'),
      ('jobs', 'jobs.write', 'jobs.delete'),
      ('job_assignments', 'jobs.assign', 'jobs.assign'),
      ('appraisals', 'valuation.execute', 'valuation.execute'),
      ('market_samples', 'valuation.execute', 'valuation.execute'),
      ('market_searches', 'valuation.execute', 'valuation.execute'),
      ('market_candidates', 'valuation.execute', 'valuation.execute'),
      ('property_research_runs', 'properties.write', 'properties.write'),
      ('property_research_candidates', 'properties.write', 'properties.write'),
      ('inspections', 'inspection.record', 'inspection.record'),
      ('inspection_findings', 'inspection.record', 'inspection.record'),
      ('job_photos', 'inspection.record', 'inspection.record'),
      ('documents', 'documents.write', 'documents.delete'),
      ('property_evidence', 'documents.write', 'documents.delete'),
      ('reports', 'reports.edit_draft', 'reports.approve_issue'),
      ('report_files', 'exports.create', 'reports.approve_issue'),
      ('agents', 'org.manage', 'org.manage'),
      ('agent_assignments', 'jobs.assign', 'jobs.assign'),
      ('agent_workspace_documents', 'org.manage', 'org.manage'),
      ('agent_projects', 'jobs.write', 'jobs.delete'),
      ('agent_tasks', 'jobs.write', 'jobs.delete'),
      ('agent_approvals', 'reports.approve_issue', 'reports.approve_issue'),
      ('conversations', 'jobs.write', 'jobs.write'),
      ('reconciliation_queue', 'documents.write', 'documents.delete')
    ) AS t(tbl, write_perm, delete_perm)
  LOOP
    EXECUTE format(
      'CREATE POLICY %I_select ON public.%I FOR SELECT TO authenticated USING (public.is_active_org_member(organization_id));',
      spec.tbl, spec.tbl
    );
    EXECUTE format(
      'CREATE POLICY %I_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (public.has_org_permission(organization_id, %L));',
      spec.tbl, spec.tbl, spec.write_perm
    );
    EXECUTE format(
      'CREATE POLICY %I_update ON public.%I FOR UPDATE TO authenticated USING (public.has_org_permission(organization_id, %L)) WITH CHECK (public.has_org_permission(organization_id, %L));',
      spec.tbl, spec.tbl, spec.write_perm, spec.write_perm
    );
    EXECUTE format(
      'CREATE POLICY %I_delete ON public.%I FOR DELETE TO authenticated USING (public.has_org_permission(organization_id, %L));',
      spec.tbl, spec.tbl, spec.delete_perm
    );
  END LOOP;
END;
$$;

-- Append-only / immutable tables (no UPDATE or DELETE from clients)
CREATE POLICY audit_logs_select ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.has_org_permission(organization_id, 'audit.view'));
CREATE POLICY audit_logs_insert ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_org_member(organization_id) AND actor_uid = auth.uid());

CREATE POLICY calculations_select ON public.calculations
  FOR SELECT TO authenticated
  USING (public.is_active_org_member(organization_id));
CREATE POLICY calculations_insert ON public.calculations
  FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id, 'valuation.execute') AND created_by = auth.uid());

CREATE POLICY report_versions_select ON public.report_versions
  FOR SELECT TO authenticated
  USING (public.is_active_org_member(organization_id));
CREATE POLICY report_versions_insert ON public.report_versions
  FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id, 'reports.approve_issue') AND issued_by = auth.uid());

CREATE POLICY property_history_select ON public.property_history_events
  FOR SELECT TO authenticated
  USING (public.is_active_org_member(organization_id));
CREATE POLICY property_history_insert ON public.property_history_events
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_org_member(organization_id) AND actor_uid = auth.uid());

CREATE POLICY dossier_snapshots_select ON public.dossier_snapshots
  FOR SELECT TO authenticated
  USING (public.is_active_org_member(organization_id));
CREATE POLICY dossier_snapshots_insert ON public.dossier_snapshots
  FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id, 'exports.create') AND created_by = auth.uid());

CREATE POLICY agent_document_versions_select ON public.agent_document_versions
  FOR SELECT TO authenticated
  USING (public.is_active_org_member(organization_id));
CREATE POLICY agent_document_versions_insert ON public.agent_document_versions
  FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id, 'org.manage'));

CREATE POLICY agent_task_events_select ON public.agent_task_events
  FOR SELECT TO authenticated
  USING (public.is_active_org_member(organization_id));
CREATE POLICY agent_task_events_insert ON public.agent_task_events
  FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id, 'jobs.write') AND actor_uid = auth.uid());

CREATE POLICY agent_memories_select ON public.agent_memories
  FOR SELECT TO authenticated
  USING (public.is_active_org_member(organization_id));
CREATE POLICY agent_memories_insert ON public.agent_memories
  FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id, 'jobs.write') AND created_by = auth.uid());

CREATE POLICY agent_messages_select ON public.agent_messages
  FOR SELECT TO authenticated
  USING (public.is_active_org_member(organization_id));
CREATE POLICY agent_messages_insert ON public.agent_messages
  FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id, 'jobs.write') AND created_by = auth.uid());

CREATE POLICY messages_select ON public.messages
  FOR SELECT TO authenticated
  USING (public.is_active_org_member(organization_id));
CREATE POLICY messages_insert ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id, 'jobs.write') AND created_by = auth.uid());

CREATE POLICY ai_execution_logs_select ON public.ai_execution_logs
  FOR SELECT TO authenticated
  USING (public.has_org_permission(organization_id, 'audit.view'));
CREATE POLICY ai_execution_logs_insert ON public.ai_execution_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_org_member(organization_id) AND actor_uid = auth.uid());

CREATE POLICY valuation_evidence_select ON public.valuation_evidence_links
  FOR SELECT TO authenticated
  USING (public.is_active_org_member(organization_id));
CREATE POLICY valuation_evidence_insert ON public.valuation_evidence_links
  FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id, 'valuation.execute') AND created_by = auth.uid());
