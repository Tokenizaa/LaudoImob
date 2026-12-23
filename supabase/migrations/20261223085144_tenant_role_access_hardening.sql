CREATE OR REPLACE FUNCTION public.prevent_organization_owner_uid_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NEW.owner_uid IS DISTINCT FROM OLD.owner_uid
     AND current_setting('role', true) IS DISTINCT FROM 'service_role'
     AND current_user <> 'postgres'
     AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'A propriedade da empresa só pode ser alterada pelo fluxo formal de transferência.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_organization_owner_uid_change ON public.organizations;
CREATE TRIGGER trg_prevent_organization_owner_uid_change
  BEFORE UPDATE OF owner_uid ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.prevent_organization_owner_uid_change();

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
  IF current_setting('role', true) = 'service_role'
     OR current_user = 'postgres'
     OR public.is_superadmin() THEN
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

  IF TG_OP = 'UPDATE' AND (
    NEW.organization_id IS DISTINCT FROM OLD.organization_id
    OR NEW.user_id IS DISTINCT FROM OLD.user_id
  ) THEN
    RAISE EXCEPTION 'O vínculo de um membro não pode ser transferido ou reatribuído diretamente.' USING ERRCODE = '42501';
  END IF;

  SELECT role INTO v_actor_role
  FROM public.organization_members
  WHERE organization_id = COALESCE(NEW.organization_id, OLD.organization_id)
    AND user_id = auth.uid()
    AND status = 'ativo';

  IF TG_OP = 'INSERT' THEN
    IF NEW.role = 'owner' AND NOT EXISTS (
      SELECT 1 FROM public.organizations o
      WHERE o.id = NEW.organization_id AND o.owner_uid = NEW.user_id
    ) THEN
      RAISE EXCEPTION 'Apenas o proprietário fundador pode receber o papel owner.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role OR NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.user_id = auth.uid() THEN
      RAISE EXCEPTION 'Não é permitido alterar o próprio papel ou suspender a própria conta.' USING ERRCODE = '42501';
    END IF;
    IF OLD.role = 'owner' THEN
      RAISE EXCEPTION 'Alterações no proprietário exigem transferência formal de propriedade.' USING ERRCODE = '42501';
    END IF;
    IF NEW.role = 'owner' AND COALESCE(v_actor_role, '') <> 'owner' THEN
      RAISE EXCEPTION 'Apenas o proprietário pode atribuir o papel owner.' USING ERRCODE = '42501';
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

DROP POLICY IF EXISTS org_members_insert ON public.organization_members;
CREATE POLICY org_members_insert ON public.organization_members
  FOR INSERT TO authenticated
  WITH CHECK (public.is_superadmin());

DROP POLICY IF EXISTS org_members_select ON public.organization_members;
CREATE POLICY org_members_select ON public.organization_members
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR public.has_org_permission(organization_id, 'members.manage')
  );

DROP POLICY IF EXISTS organizations_delete ON public.organizations;
CREATE POLICY organizations_delete ON public.organizations
  FOR DELETE TO authenticated
  USING (public.is_superadmin());

CREATE OR REPLACE FUNCTION public.prevent_organization_invitation_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF current_setting('role', true) = 'service_role'
     OR current_user = 'postgres'
     OR public.is_superadmin() THEN
    RETURN NEW;
  END IF;

  IF NEW.organization_id IS DISTINCT FROM OLD.organization_id
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.role IS DISTINCT FROM OLD.role
     OR NEW.token_hash IS DISTINCT FROM OLD.token_hash
     OR NEW.invited_by IS DISTINCT FROM OLD.invited_by
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
    RAISE EXCEPTION 'Os dados do convite são imutáveis após a criação.' USING ERRCODE = '42501';
  END IF;

  IF OLD.status <> 'pendente' OR NEW.status <> 'revogado' THEN
    RAISE EXCEPTION 'Só é permitido revogar um convite ainda pendente.' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_organization_invitation_mutation ON public.organization_invitations;
CREATE TRIGGER trg_prevent_organization_invitation_mutation
  BEFORE UPDATE ON public.organization_invitations
  FOR EACH ROW EXECUTE FUNCTION public.prevent_organization_invitation_mutation();

CREATE OR REPLACE FUNCTION public.accept_organization_invitation(p_token text)
RETURNS public.organizations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_invitation public.organization_invitations;
  v_org public.organizations;
  v_display_name text;
  v_profile_status text;
  v_email_confirmed_at timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para aceitar o convite.' USING ERRCODE = '42501';
  END IF;

  SELECT lower(email), email_confirmed_at
  INTO v_email, v_email_confirmed_at
  FROM auth.users
  WHERE id = v_uid;

  IF v_email IS NULL OR v_email_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Confirme seu e-mail antes de aceitar o convite.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_invitation
  FROM public.organization_invitations
  WHERE token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
    AND lower(email) = v_email
    AND status = 'pendente'
    AND expires_at > now()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Convite inválido, expirado, revogado ou vinculado a outro e-mail.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_org
  FROM public.organizations
  WHERE id = v_invitation.organization_id
    AND platform_status = 'active'
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A empresa deste convite não está disponível.' USING ERRCODE = '42501';
  END IF;

  SELECT display_name, status
  INTO v_display_name, v_profile_status
  FROM public.user_profiles
  WHERE id = v_uid;

  IF v_profile_status IS DISTINCT FROM 'ativo' THEN
    RAISE EXCEPTION 'Sua conta está suspensa e não pode ingressar nesta empresa.' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.organization_members
    WHERE organization_id = v_org.id AND user_id = v_uid AND status = 'ativo'
  ) THEN
    RAISE EXCEPTION 'Você já é membro ativo desta empresa.' USING ERRCODE = '23505';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.organization_members
    WHERE organization_id = v_org.id AND user_id = v_uid
  ) THEN
    UPDATE public.organization_members
    SET role = v_invitation.role, status = 'ativo',
        display_name = left(COALESCE(v_display_name, v_email), 120),
        email = left(v_email, 180)
    WHERE organization_id = v_org.id AND user_id = v_uid;
  ELSE
    INSERT INTO public.organization_members (
      organization_id, user_id, display_name, email, role, status
    ) VALUES (
      v_org.id, v_uid, left(COALESCE(v_display_name, v_email), 120),
      left(v_email, 180), v_invitation.role, 'ativo'
    );
  END IF;

  UPDATE public.user_profiles
  SET default_org_id = v_org.id
  WHERE id = v_uid;

  UPDATE public.organization_invitations
  SET status = 'aceito', accepted_by = v_uid, accepted_at = now()
  WHERE id = v_invitation.id;

  INSERT INTO public.audit_logs (
    id, organization_id, actor_uid, actor_email, action, entity_type, entity_id, summary
  ) VALUES (
    'log_' || replace(gen_random_uuid()::text, '-', ''),
    v_org.id, v_uid, left(v_email, 180), 'accept_invitation',
    'member', v_uid, 'Convite empresarial aceito com sucesso.'
  );

  RETURN v_org;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_organization_invitation(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_organization_invitation(text) TO authenticated;
