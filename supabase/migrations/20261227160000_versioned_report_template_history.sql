-- Immutable historical snapshots for editable report templates.
CREATE TABLE IF NOT EXISTS public.report_template_versions (
  id text PRIMARY KEY DEFAULT ('rtv_' || replace(gen_random_uuid()::text, '-', '')),
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  template_id text NOT NULL,
  template_version text NOT NULL,
  snapshot jsonb NOT NULL,
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_report_template_versions_history
  ON public.report_template_versions(organization_id, template_id, created_at DESC);

ALTER TABLE public.report_template_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY report_template_versions_select ON public.report_template_versions
  FOR SELECT TO authenticated
  USING (public.is_active_org_member(organization_id));

CREATE OR REPLACE FUNCTION public.capture_report_template_version()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF (to_jsonb(OLD) - 'updated_at') IS DISTINCT FROM (to_jsonb(NEW) - 'updated_at') THEN
    INSERT INTO public.report_template_versions (
      organization_id, template_id, template_version, snapshot, changed_by
    ) VALUES (
      OLD.organization_id, OLD.id, OLD.version, to_jsonb(OLD), auth.uid()
    );
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.capture_report_template_version() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS report_template_version_history ON public.report_templates;
CREATE TRIGGER report_template_version_history
  BEFORE UPDATE ON public.report_templates
  FOR EACH ROW EXECUTE FUNCTION public.capture_report_template_version();
