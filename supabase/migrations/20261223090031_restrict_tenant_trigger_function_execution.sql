REVOKE ALL ON FUNCTION public.prevent_organization_owner_uid_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_organization_invitation_mutation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_member_privilege_escalation() FROM PUBLIC, anon, authenticated;
