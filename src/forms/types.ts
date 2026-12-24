export type FormId =
  | 'company'
  | 'professional'
  | 'client'
  | 'project'
  | 'property'
  | 'technical_job'
  | 'document'
  | 'evidence'
  | 'inspection'
  | 'finding'
  | 'inspection_photo'
  | 'market_comparable'
  | 'valuation_parameters'
  | 'report'
  | 'team_member'
  | 'invitation'
  | 'dossier';

export type FormSurface = 'page' | 'modal' | 'drawer' | 'onboarding' | 'assistant';
export type FormMode = 'create' | 'edit' | 'prefill' | 'readonly';

export interface FormContext {
  organizationId: string;
  surface: FormSurface;
  mode: FormMode;
  clientId?: string;
  projectId?: string;
  propertyId?: string;
  technicalJobId?: string;
  recordId?: string;
}

export type FormFieldKind =
  | 'text'
  | 'textarea'
  | 'email'
  | 'phone'
  | 'document'
  | 'number'
  | 'date'
  | 'select'
  | 'checkbox'
  | 'relationship'
  | 'file';

export interface FormFieldDefinition {
  name: string;
  label: string;
  kind: FormFieldKind;
  required?: boolean;
  section: string;
  description?: string;
  autocomplete?: string;
  options?: ReadonlyArray<{ value: string; label: string }>;
  dependsOn?: string;
  prefillFrom?: string;
  readonlyWhenPrefilled?: boolean;
}

export interface FormDefinition {
  id: FormId;
  label: string;
  description: string;
  fields: readonly FormFieldDefinition[];
  allowedSurfaces: readonly FormSurface[];
  entity: string;
}
