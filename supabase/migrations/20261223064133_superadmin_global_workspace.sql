-- Super Admin global workspace foundation.
-- Existing tenant RLS helpers already grant global scope to active Super Admins.
CREATE TABLE IF NOT EXISTS public.platform_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_uid uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 100),
  target_type text NOT NULL CHECK (char_length(target_type) BETWEEN 1 AND 80),
  target_id text,
  summary text NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 1000),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_platform_audit_logs_created_at ON public.platform_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_audit_logs_actor_uid ON public.platform_audit_logs (actor_uid, created_at DESC);
ALTER TABLE public.platform_audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_audit_logs_superadmin_select ON public.platform_audit_logs;
CREATE POLICY platform_audit_logs_superadmin_select ON public.platform_audit_logs FOR SELECT TO authenticated USING (public.is_superadmin());
DROP POLICY IF EXISTS platform_audit_logs_superadmin_insert ON public.platform_audit_logs;
CREATE POLICY platform_audit_logs_superadmin_insert ON public.platform_audit_logs FOR INSERT TO authenticated WITH CHECK (public.is_superadmin() AND actor_uid = (select auth.uid()));
REVOKE ALL ON public.platform_audit_logs FROM anon, authenticated;
GRANT SELECT, INSERT ON public.platform_audit_logs TO authenticated;

CREATE OR REPLACE FUNCTION public.get_platform_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Acesso restrito ao Super Admin.' USING ERRCODE = '42501';
  END IF;
  SELECT jsonb_build_object(
    'counts', jsonb_build_object(
      'organizations', (SELECT count(*) FROM public.organizations WHERE deleted_at IS NULL),
      'users', (SELECT count(*) FROM public.user_profiles),
      'memberships', (SELECT count(*) FROM public.organization_members WHERE status = 'ativo'),
      'projects', (SELECT count(*) FROM public.agent_projects),
      'jobs', (SELECT count(*) FROM public.jobs WHERE deleted_at IS NULL),
      'properties', (SELECT count(*) FROM public.properties WHERE deleted_at IS NULL),
      'clients', (SELECT count(*) FROM public.clients WHERE deleted_at IS NULL),
      'reports', (SELECT count(*) FROM public.reports),
      'agents', (SELECT count(*) FROM public.agents),
      'documents', (SELECT count(*) FROM public.documents WHERE deleted_at IS NULL)
    ),
    'organizations', COALESCE((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.created_at DESC) FROM (SELECT id,name,city,state,onboarding_completed,created_at FROM public.organizations WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 100) o), '[]'::jsonb),
    'projects', COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.created_at DESC) FROM (SELECT project_id,organization_id,title,status,workflow_type,created_at FROM public.agent_projects ORDER BY created_at DESC LIMIT 100) p), '[]'::jsonb),
    'jobs', COALESCE((SELECT jsonb_agg(to_jsonb(j) ORDER BY j.created_at DESC) FROM (SELECT id,organization_id,code,title,status,modality,created_at FROM public.jobs WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 100) j), '[]'::jsonb),
    'recentActivity', COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.created_at DESC) FROM (SELECT id,organization_id,actor_uid,actor_email,action,entity_type,entity_id,summary,created_at FROM public.audit_logs ORDER BY created_at DESC LIMIT 30) a), '[]'::jsonb),
    'platformActivity', COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.created_at DESC) FROM (SELECT id,actor_uid,action,target_type,target_id,summary,created_at FROM public.platform_audit_logs ORDER BY created_at DESC LIMIT 30) a), '[]'::jsonb)
  ) INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.get_platform_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_platform_overview() TO authenticated;

DO $$
DECLARE first_user uuid := 'b738599b-3d5a-4be9-a070-b5172060b518'::uuid; auth_count integer; profile_count integer;
BEGIN
  SELECT count(*) INTO auth_count FROM auth.users;
  SELECT count(*) INTO profile_count FROM public.user_profiles;
  IF auth_count <> 1 OR profile_count <> 1
     OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = first_user)
     OR NOT EXISTS (SELECT 1 FROM public.user_profiles WHERE id = first_user) THEN
    RAISE EXCEPTION 'Bootstrap do Super Admin abortado: a primeira conta não corresponde ao estado auditado.';
  END IF;
  UPDATE public.user_profiles SET is_superadmin = true, updated_at = now()
  WHERE id = first_user AND is_superadmin = false;
  IF NOT EXISTS (SELECT 1 FROM public.user_profiles WHERE id = first_user AND is_superadmin = true AND status = 'ativo') THEN
    RAISE EXCEPTION 'Não foi possível ativar o primeiro Super Admin.';
  END IF;
  INSERT INTO public.platform_audit_logs (actor_uid,action,target_type,target_id,summary,metadata)
  VALUES (first_user,'superadmin.bootstrap','user_profile',first_user::text,
    'Primeiro usuário promovido a Super Admin durante a implantação da área administrativa.',
    jsonb_build_object('source','migration','bootstrap',true));
END;
$$;
