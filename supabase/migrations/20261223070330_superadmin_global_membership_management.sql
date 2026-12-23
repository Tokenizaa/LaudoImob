DROP POLICY IF EXISTS org_members_update ON public.organization_members;
CREATE POLICY org_members_update ON public.organization_members
  FOR UPDATE TO authenticated
  USING (public.is_superadmin() OR public.has_org_permission(organization_id,'members.manage'))
  WITH CHECK (public.is_superadmin() OR public.has_org_permission(organization_id,'members.manage'));
DROP POLICY IF EXISTS org_members_delete ON public.organization_members;
CREATE POLICY org_members_delete ON public.organization_members
  FOR DELETE TO authenticated
  USING (public.is_superadmin() OR public.has_org_permission(organization_id,'members.manage'));