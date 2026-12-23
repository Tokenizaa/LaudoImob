CREATE OR REPLACE FUNCTION public.get_platform_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public, auth AS $$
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
    'users', COALESCE((SELECT jsonb_agg(to_jsonb(u) ORDER BY u.created_at DESC) FROM (SELECT id,display_name,email,status,is_superadmin,default_org_id,created_at FROM public.user_profiles ORDER BY created_at DESC LIMIT 200) u), '[]'::jsonb),
    'agents', COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.created_at DESC) FROM (SELECT id,organization_id,name,role_title,department_id,status,is_core,tasks_completed,tasks_failed,last_active_at,created_at FROM public.agents ORDER BY created_at DESC LIMIT 200) a), '[]'::jsonb),
    'properties', COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.created_at DESC) FROM (SELECT id,organization_id,title,address,city,state,category,created_at FROM public.properties WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 200) p), '[]'::jsonb),
    'clients', COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.created_at DESC) FROM (SELECT id,organization_id,name,email,phone,city,state,created_at FROM public.clients WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 200) c), '[]'::jsonb),
    'reports', COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC) FROM (SELECT id,organization_id,job_id,title,status,created_at FROM public.reports ORDER BY created_at DESC LIMIT 200) r), '[]'::jsonb),
    'documents', COALESCE((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.created_at DESC) FROM (SELECT id,organization_id,property_id,job_id,name,category,conference_status,created_at FROM public.documents WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 200) d), '[]'::jsonb),
    'recentActivity', COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.created_at DESC) FROM (SELECT id,organization_id,actor_uid,actor_email,action,entity_type,entity_id,summary,created_at FROM public.audit_logs ORDER BY created_at DESC LIMIT 50) a), '[]'::jsonb),
    'platformActivity', COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.created_at DESC) FROM (SELECT id,actor_uid,action,target_type,target_id,summary,created_at FROM public.platform_audit_logs ORDER BY created_at DESC LIMIT 50) a), '[]'::jsonb)
  ) INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.get_platform_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_platform_overview() TO authenticated;
