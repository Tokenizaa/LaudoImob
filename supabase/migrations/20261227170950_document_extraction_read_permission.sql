DROP POLICY IF EXISTS property_document_extractions_select ON public.property_document_extractions;
CREATE POLICY property_document_extractions_select
  ON public.property_document_extractions
  FOR SELECT TO authenticated
  USING (public.has_org_permission(organization_id, 'documents.read'));
