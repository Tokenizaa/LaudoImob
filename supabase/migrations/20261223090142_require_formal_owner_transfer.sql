CREATE OR REPLACE FUNCTION public.prevent_member_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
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
    IF NEW.role = 'owner' AND OLD.role IS DISTINCT FROM 'owner' THEN
      RAISE EXCEPTION 'A atribuição do papel owner exige a transferência formal de propriedade.' USING ERRCODE = '42501';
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
