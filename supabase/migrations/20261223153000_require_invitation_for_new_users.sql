CREATE OR REPLACE FUNCTION public.require_invitation_for_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text := lower(btrim(COALESCE(NEW.email, '')));
  v_is_first_superadmin boolean;
  v_admin_provisioned boolean := COALESCE(NEW.raw_app_meta_data ->> 'platform_provisioned', 'false') = 'true';
  v_has_platform_invite boolean;
  v_has_org_invite boolean;
BEGIN
  IF v_email = '' THEN
    RAISE EXCEPTION 'Informe um e-mail válido para criar a conta.' USING ERRCODE = '22023';
  END IF;

  SELECT NOT EXISTS (
    SELECT 1 FROM public.user_profiles WHERE is_superadmin = true
  ) INTO v_is_first_superadmin;

  SELECT EXISTS (
    SELECT 1
    FROM public.platform_global_invitations i
    WHERE lower(i.email) = v_email
      AND i.status = 'pending'
      AND (i.expires_at IS NULL OR i.expires_at > now())
  ) INTO v_has_platform_invite;

  SELECT EXISTS (
    SELECT 1
    FROM public.organization_invitations i
    WHERE lower(i.email) = v_email
      AND i.status = 'pendente'
      AND (i.expires_at IS NULL OR i.expires_at > now())
  ) INTO v_has_org_invite;

  -- Preserve the first-superadmin bootstrap and trusted server-side provisioning.
  -- Ordinary browser signups must be backed by a platform or organization invitation.
  IF v_is_first_superadmin OR v_admin_provisioned OR v_has_platform_invite OR v_has_org_invite THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Cadastro disponível somente por convite empresarial. Solicite ao administrador da plataforma um link válido para este e-mail.'
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.require_invitation_for_new_auth_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS require_invitation_before_auth_user_insert ON auth.users;
CREATE TRIGGER require_invitation_before_auth_user_insert
  BEFORE INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.require_invitation_for_new_auth_user();
