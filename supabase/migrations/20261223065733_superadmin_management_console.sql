-- Super Admin management console: company lifecycle, first-admin invitations and manual billing.
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS platform_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS suspended_at timestamptz,
  ADD COLUMN IF NOT EXISTS suspension_reason text;
ALTER TABLE public.organizations
  DROP CONSTRAINT IF EXISTS organizations_platform_status_check;
ALTER TABLE public.organizations
  ADD CONSTRAINT organizations_platform_status_check
  CHECK (platform_status IN ('active','suspended','pending'));

CREATE TABLE IF NOT EXISTS public.platform_global_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','accepted','revoked','expired')),
  invited_by uuid NOT NULL REFERENCES auth.users(id),
  accepted_by uuid REFERENCES auth.users(id),
  accepted_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS platform_global_invitations_status_created_idx
  ON public.platform_global_invitations(status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.platform_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
  plan_name text NOT NULL,
  amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  billing_cycle text NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly','quarterly','semiannual','annual','custom')),
  status text NOT NULL DEFAULT 'trial' CHECK (status IN ('trial','active','past_due','suspended','canceled')),
  started_at date NOT NULL DEFAULT current_date,
  next_due_at date,
  notes text,
  created_by uuid REFERENCES auth.users(id),
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.platform_payment_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES public.platform_subscriptions(id) ON DELETE SET NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  due_date date,
  paid_at timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','overdue','canceled')),
  payment_method text NOT NULL DEFAULT 'manual' CHECK (payment_method IN ('manual','pix','transfer','boleto','other')),
  reference text,
  notes text,
  recorded_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS platform_payment_records_org_created_idx
  ON public.platform_payment_records(organization_id, created_at DESC);

ALTER TABLE public.platform_global_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_payment_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS platform_global_invitations_select ON public.platform_global_invitations;
CREATE POLICY platform_global_invitations_select ON public.platform_global_invitations
  FOR SELECT TO authenticated USING (public.is_superadmin());
DROP POLICY IF EXISTS platform_global_invitations_insert ON public.platform_global_invitations;
CREATE POLICY platform_global_invitations_insert ON public.platform_global_invitations
  FOR INSERT TO authenticated WITH CHECK (public.is_superadmin() AND invited_by = (SELECT auth.uid()));
DROP POLICY IF EXISTS platform_global_invitations_update ON public.platform_global_invitations;
CREATE POLICY platform_global_invitations_update ON public.platform_global_invitations
  FOR UPDATE TO authenticated USING (public.is_superadmin()) WITH CHECK (public.is_superadmin());

DROP POLICY IF EXISTS platform_subscriptions_all ON public.platform_subscriptions;
CREATE POLICY platform_subscriptions_all ON public.platform_subscriptions
  FOR ALL TO authenticated USING (public.is_superadmin()) WITH CHECK (public.is_superadmin());
DROP POLICY IF EXISTS platform_payment_records_all ON public.platform_payment_records;
CREATE POLICY platform_payment_records_all ON public.platform_payment_records
  FOR ALL TO authenticated USING (public.is_superadmin()) WITH CHECK (public.is_superadmin());

GRANT SELECT, INSERT, UPDATE ON public.platform_global_invitations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.platform_subscriptions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.platform_payment_records TO authenticated;

DROP POLICY IF EXISTS organizations_update ON public.organizations;
CREATE POLICY organizations_update ON public.organizations
  FOR UPDATE TO authenticated
  USING (public.is_superadmin() OR public.has_org_permission(id, 'org.manage'))
  WITH CHECK (public.is_superadmin() OR public.has_org_permission(id, 'org.manage'));

CREATE OR REPLACE FUNCTION public.is_active_org_member(p_org_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public','auth'
AS $function$
  SELECT public.is_superadmin() OR EXISTS (
    SELECT 1
    FROM public.organization_members m
    JOIN public.user_profiles up ON up.id = m.user_id
    JOIN public.organizations o ON o.id = m.organization_id
    WHERE m.organization_id = p_org_id
      AND m.user_id = auth.uid()
      AND m.status = 'ativo'
      AND up.status = 'ativo'
      AND o.platform_status = 'active'
      AND o.deleted_at IS NULL
  );
$function$;
REVOKE ALL ON FUNCTION public.is_active_org_member(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_org_member(text) TO authenticated;

DROP POLICY IF EXISTS agent_projects_update ON public.agent_projects;
CREATE POLICY agent_projects_update ON public.agent_projects
  FOR UPDATE TO authenticated
  USING (public.is_superadmin() OR public.has_org_permission(organization_id, 'jobs.write'))
  WITH CHECK (public.is_superadmin() OR public.has_org_permission(organization_id, 'jobs.write'));
DROP POLICY IF EXISTS agent_projects_delete ON public.agent_projects;
CREATE POLICY agent_projects_delete ON public.agent_projects
  FOR DELETE TO authenticated
  USING (public.is_superadmin() OR public.has_org_permission(organization_id, 'jobs.delete'));

DROP POLICY IF EXISTS agents_update ON public.agents;
CREATE POLICY agents_update ON public.agents
  FOR UPDATE TO authenticated
  USING (public.is_superadmin() OR public.has_org_permission(organization_id, 'org.manage'))
  WITH CHECK (public.is_superadmin() OR public.has_org_permission(organization_id, 'org.manage'));

COMMENT ON TABLE public.platform_subscriptions IS 'Manual subscription administration by platform Super Admin; no payment gateway.';
COMMENT ON TABLE public.platform_payment_records IS 'Manually recorded payment history; no automatic charge processing.';
COMMENT ON TABLE public.platform_global_invitations IS 'Single-use invitations for the first administrator of a new organization.';
