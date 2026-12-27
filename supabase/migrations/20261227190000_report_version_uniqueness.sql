-- Prevent duplicate immutable version and PDF catalog rows during retries.
CREATE UNIQUE INDEX IF NOT EXISTS uq_report_versions_org_report_version
  ON public.report_versions(organization_id, report_id, version_number);

CREATE UNIQUE INDEX IF NOT EXISTS uq_report_files_org_report_version_format
  ON public.report_files(organization_id, report_id, report_version, format);

CREATE UNIQUE INDEX IF NOT EXISTS uq_report_templates_org_code
  ON public.report_templates(organization_id, code);
