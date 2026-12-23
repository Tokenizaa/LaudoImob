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
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_name text;
  v_org public.organizations;
BEGIN
  IF v_uid IS NULL OR NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'A criação de empresas é restrita ao Super Admin e ao fluxo de convite.' USING ERRCODE = '42501';
  END IF;

  SELECT email, display_name INTO v_email, v_name
  FROM public.user_profiles WHERE id = v_uid;

  IF v_email IS NULL THEN
    SELECT email, COALESCE(NULLIF(btrim(raw_user_meta_data ->> 'full_name'), ''), split_part(email, '@', 1), 'Administrador')
    INTO v_email, v_name FROM auth.users WHERE id = v_uid;
    INSERT INTO public.user_profiles (id, display_name, email, is_superadmin, status)
    VALUES (v_uid, left(COALESCE(v_name, 'Administrador'), 120), left(COALESCE(v_email, ''), 180), false, 'ativo')
    ON CONFLICT (id) DO NOTHING;
  END IF;

  INSERT INTO public.organizations (id, name, cnpj, city, state, owner_uid, is_demo)
  VALUES (
    p_id, left(btrim(p_name), 160),
    NULLIF(left(btrim(COALESCE(p_cnpj, '')), 32), ''),
    NULLIF(left(btrim(COALESCE(p_city, '')), 100), ''),
    NULLIF(upper(left(btrim(COALESCE(p_state, '')), 10)), ''),
    v_uid, COALESCE(p_is_demo, false)
  ) RETURNING * INTO v_org;

  INSERT INTO public.organization_members (organization_id, user_id, display_name, email, role, status)
  VALUES (v_org.id, v_uid, left(COALESCE(v_name, 'Proprietário'), 120), left(COALESCE(v_email, ''), 180), 'owner', 'ativo');

  UPDATE public.user_profiles SET default_org_id = v_org.id WHERE id = v_uid;

  INSERT INTO public.audit_logs (id, organization_id, actor_uid, actor_email, action, entity_type, entity_id, summary)
  VALUES ('log_' || replace(gen_random_uuid()::text, '-', ''), v_org.id, v_uid,
    left(COALESCE(v_email, ''), 180), 'create', 'organization', v_org.id,
    'Organização "' || v_org.name || '" criada pelo Super Admin.');

  RETURN v_org;
END;
$function$;

DROP POLICY IF EXISTS organizations_insert ON public.organizations;
CREATE POLICY organizations_insert
  ON public.organizations FOR INSERT TO authenticated
  WITH CHECK (public.is_superadmin() AND owner_uid = (select auth.uid()));

REVOKE ALL ON FUNCTION public.create_organization_atomic(text,text,text,text,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_organization_atomic(text,text,text,text,text,boolean) TO authenticated;
