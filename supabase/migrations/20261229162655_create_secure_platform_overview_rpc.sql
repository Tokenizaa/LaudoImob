CREATE OR REPLACE FUNCTION public.get_platform_overview_secure()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO 'public', 'auth'
AS $function$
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
      'businessProjects', (SELECT count(*) FROM public.business_projects),
      'activeBusinessProjects', (SELECT count(*) FROM public.business_projects WHERE status = 'active'),
      'jobs', (SELECT count(*) FROM public.jobs WHERE deleted_at IS NULL),
      'properties', (SELECT count(*) FROM public.properties WHERE deleted_at IS NULL),
      'clients', (SELECT count(*) FROM public.clients WHERE deleted_at IS NULL),
      'reports', (SELECT count(*) FROM public.reports),
      'agents', (SELECT count(*) FROM public.agents),
      'documents', (SELECT count(*) FROM public.documents WHERE deleted_at IS NULL)
    ),
    'organizations', COALESCE((
      SELECT jsonb_agg(to_jsonb(o) ORDER BY o.created_at DESC)
      FROM (
        SELECT id,name,cnpj,city,state,email,phone,technical_responsible,onboarding_completed,onboarding_step,platform_status,suspended_at,suspension_reason,created_at
        FROM public.organizations WHERE deleted_at IS NULL ORDER BY created_at DESC
      ) o
    ), '[]'::jsonb),
    'businessProjectCounts', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('organization_id', grouped.organization_id, 'total', grouped.total, 'active', grouped.active)
        ORDER BY grouped.organization_id
      )
      FROM (
        SELECT organization_id, count(*)::integer AS total,
          count(*) FILTER (WHERE status = 'active')::integer AS active
        FROM public.business_projects
        GROUP BY organization_id
      ) grouped
    ), '[]'::jsonb),
    'users', COALESCE((
      SELECT jsonb_agg(to_jsonb(u) ORDER BY u.created_at DESC)
      FROM (
        SELECT id,display_name,email,status,is_superadmin,default_org_id,created_at
        FROM public.user_profiles ORDER BY created_at DESC
      ) u
    ), '[]'::jsonb),
    'memberships', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('user_id',m.user_id,'organization_id',m.organization_id,'organization_name',o.name,'role',m.role,'status',m.status,'created_at',m.created_at)
        ORDER BY m.created_at DESC
      )
      FROM public.organization_members m
      JOIN public.organizations o ON o.id=m.organization_id
    ), '[]'::jsonb),
    'agents', COALESCE((
      SELECT jsonb_agg(to_jsonb(a) ORDER BY a.created_at DESC)
      FROM (
        SELECT id,organization_id,name,role_title,short_bio,mission,avatar_url,department_id,status,is_core,tasks_completed,tasks_failed,last_active_at,created_at
        FROM public.agents ORDER BY created_at DESC
      ) a
    ), '[]'::jsonb),
    'recentActivity', COALESCE((
      SELECT jsonb_agg(to_jsonb(a) ORDER BY a.created_at DESC)
      FROM (
        SELECT id,organization_id,actor_uid,actor_email,action,entity_type,entity_id,summary,created_at
        FROM public.audit_logs ORDER BY created_at DESC LIMIT 50
      ) a
    ), '[]'::jsonb),
    'platformActivity', COALESCE((
      SELECT jsonb_agg(to_jsonb(a) ORDER BY a.created_at DESC)
      FROM (
        SELECT id,actor_uid,action,target_type,target_id,summary,metadata,created_at
        FROM public.platform_audit_logs ORDER BY created_at DESC LIMIT 50
      ) a
    ), '[]'::jsonb)
  ) INTO result;

  RETURN result;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_platform_overview_secure() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_platform_overview_secure() TO authenticated, service_role;
