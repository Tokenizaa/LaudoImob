-- First-access demo organizations remain invitation-gated and are explicitly marked.
DROP FUNCTION IF EXISTS public.accept_platform_invitation(text,text,text,text,text);

CREATE FUNCTION public.accept_platform_invitation(
  p_token text,
  p_org_name text,
  p_cnpj text DEFAULT NULL,
  p_city text DEFAULT NULL,
  p_state text DEFAULT NULL,
  p_is_demo boolean DEFAULT false
)
RETURNS public.organizations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public','auth'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_display_name text;
  v_invitation public.platform_global_invitations;
  v_org public.organizations;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'É necessário entrar na conta indicada no convite.' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(COALESCE(p_org_name,''))) < 2 THEN
    RAISE EXCEPTION 'Informe o nome da empresa.' USING ERRCODE = '22023';
  END IF;

  SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_uid;
  SELECT * INTO v_invitation
  FROM public.platform_global_invitations
  WHERE token_hash = encode(sha256(convert_to(p_token,'UTF8')),'hex')
    AND status = 'pending'
    AND (expires_at IS NULL OR expires_at > now())
    AND lower(email) = v_email
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Convite inválido, expirado, revogado ou vinculado a outro e-mail.' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.organization_members WHERE user_id = v_uid AND status = 'ativo') THEN
    RAISE EXCEPTION 'Esta conta já possui vínculo empresarial ativo.' USING ERRCODE = '23505';
  END IF;

  SELECT display_name INTO v_display_name FROM public.user_profiles WHERE id = v_uid;
  IF v_display_name IS NULL THEN
    RAISE EXCEPTION 'Perfil do usuário não encontrado. Entre novamente e tente outra vez.' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.organizations (id,name,cnpj,city,state,owner_uid,is_demo,platform_status)
  VALUES (
    'org_' || replace(gen_random_uuid()::text,'-',''),
    left(btrim(p_org_name),160),
    NULLIF(left(btrim(COALESCE(p_cnpj,'')),32),''),
    NULLIF(left(btrim(COALESCE(p_city,'')),100),''),
    NULLIF(upper(left(btrim(COALESCE(p_state,'')),10)),''),
    v_uid,COALESCE(p_is_demo,false),'active'
  ) RETURNING * INTO v_org;

  INSERT INTO public.organization_members (organization_id,user_id,display_name,email,role,status)
  VALUES (v_org.id,v_uid,left(v_display_name,120),left(COALESCE(v_email,''),180),'admin','ativo');

  UPDATE public.user_profiles SET default_org_id = v_org.id WHERE id = v_uid;
  UPDATE public.platform_global_invitations
  SET status = 'accepted', accepted_by = v_uid, accepted_at = now()
  WHERE id = v_invitation.id;

  INSERT INTO public.platform_audit_logs (actor_uid,action,target_type,target_id,summary,metadata)
  VALUES (v_uid,'first_admin_invitation_accepted','organization',v_org.id,
    CASE WHEN COALESCE(p_is_demo,false)
      THEN 'Empresa de demonstração criada no primeiro acesso.'
      ELSE 'Convite de primeiro administrador aceito e empresa criada.'
    END,
    jsonb_build_object('invitation_id',v_invitation.id,'organization_name',v_org.name,'is_demo',COALESCE(p_is_demo,false)));

  RETURN v_org;
END;
$function$;

REVOKE ALL ON FUNCTION public.accept_platform_invitation(text,text,text,text,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_platform_invitation(text,text,text,text,text,boolean) TO authenticated;
