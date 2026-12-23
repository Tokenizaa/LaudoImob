CREATE OR REPLACE FUNCTION public.accept_organization_invitation(p_token text)
RETURNS public.organizations LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid(); v_email text; v_invitation public.organization_invitations;
  v_org public.organizations; v_display_name text; v_profile_status text; v_email_confirmed_at timestamptz;
  v_previous_bypass text := COALESCE(current_setting('app.tenant_privilege_bypass', true), 'off');
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Entre na sua conta para aceitar o convite.' USING ERRCODE = '42501'; END IF;
  SELECT lower(email), email_confirmed_at INTO v_email, v_email_confirmed_at FROM auth.users WHERE id = v_uid;
  IF v_email IS NULL OR v_email_confirmed_at IS NULL THEN RAISE EXCEPTION 'Confirme seu e-mail antes de aceitar o convite.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_invitation FROM public.organization_invitations
  WHERE token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
    AND lower(email) = v_email AND status = 'pendente' AND expires_at > now() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Convite inválido, expirado, revogado ou vinculado a outro e-mail.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_org FROM public.organizations WHERE id = v_invitation.organization_id AND platform_status = 'active' AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'A empresa deste convite não está disponível.' USING ERRCODE = '42501'; END IF;
  SELECT display_name, status INTO v_display_name, v_profile_status FROM public.user_profiles WHERE id = v_uid;
  IF v_profile_status IS DISTINCT FROM 'ativo' THEN RAISE EXCEPTION 'Sua conta está suspensa e não pode ingressar nesta empresa.' USING ERRCODE = '42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.organization_members WHERE organization_id = v_org.id AND user_id = v_uid AND status = 'ativo') THEN
    RAISE EXCEPTION 'Você já é membro ativo desta empresa.' USING ERRCODE = '23505';
  END IF;
  PERFORM set_config('app.tenant_privilege_bypass', 'on', true);
  IF EXISTS (SELECT 1 FROM public.organization_members WHERE organization_id = v_org.id AND user_id = v_uid) THEN
    UPDATE public.organization_members SET role = v_invitation.role, status = 'ativo',
      display_name = left(COALESCE(v_display_name, v_email), 120), email = left(v_email, 180)
    WHERE organization_id = v_org.id AND user_id = v_uid;
  ELSE
    INSERT INTO public.organization_members (organization_id,user_id,display_name,email,role,status,invited_by)
    VALUES (v_org.id,v_uid,left(COALESCE(v_display_name,v_email),120),left(v_email,180),v_invitation.role,'ativo',v_invitation.invited_by);
  END IF;
  UPDATE public.user_profiles SET default_org_id = v_org.id WHERE id = v_uid;
  UPDATE public.organization_invitations SET status = 'aceito', accepted_by = v_uid, accepted_at = now() WHERE id = v_invitation.id;
  INSERT INTO public.audit_logs (id,organization_id,actor_uid,actor_email,action,entity_type,entity_id,summary)
  VALUES ('log_' || replace(gen_random_uuid()::text,'-',''),v_org.id,v_uid,left(v_email,180),'accept_invitation','member',v_uid,'Convite empresarial aceito com sucesso.');
  PERFORM set_config('app.tenant_privilege_bypass', v_previous_bypass, true);
  RETURN v_org;
END;
$$;

CREATE OR REPLACE FUNCTION public.transfer_organization_ownership(p_org_id text, p_new_owner_uid uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid(); v_current_owner uuid;
  v_previous_bypass text := COALESCE(current_setting('app.tenant_privilege_bypass', true), 'off');
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.' USING ERRCODE = '42501'; END IF;
  SELECT owner_uid INTO v_current_owner FROM public.organizations WHERE id = p_org_id AND deleted_at IS NULL FOR UPDATE;
  IF v_current_owner IS NULL THEN RAISE EXCEPTION 'Organização não encontrada.'; END IF;
  IF v_current_owner <> v_uid AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Somente o proprietário atual ou Superadmin pode transferir a propriedade.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organization_members WHERE organization_id = p_org_id AND user_id = p_new_owner_uid AND status = 'ativo') THEN
    RAISE EXCEPTION 'O novo proprietário deve ser um membro ativo da organização.';
  END IF;
  PERFORM set_config('app.tenant_privilege_bypass', 'on', true);
  UPDATE public.organizations SET owner_uid = p_new_owner_uid WHERE id = p_org_id;
  UPDATE public.organization_members SET role = 'admin' WHERE organization_id = p_org_id AND user_id = v_current_owner;
  UPDATE public.organization_members SET role = 'owner' WHERE organization_id = p_org_id AND user_id = p_new_owner_uid;
  PERFORM set_config('app.tenant_privilege_bypass', v_previous_bypass, true);
END;
$$;
REVOKE ALL ON FUNCTION public.accept_organization_invitation(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_organization_invitation(text) TO authenticated;
REVOKE ALL ON FUNCTION public.transfer_organization_ownership(text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_organization_ownership(text,uuid) TO authenticated;
