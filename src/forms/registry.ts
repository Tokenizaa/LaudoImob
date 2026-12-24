import type { FormDefinition, FormId, FormSurface } from './types';

const definitions: Record<FormId, FormDefinition> = {
  company: { id: 'company', label: 'Empresa', description: 'Dados cadastrais da organização.', entity: 'organizations', allowedSurfaces: ['page', 'modal', 'onboarding', 'assistant'], fields: [] },
  professional: { id: 'professional', label: 'Responsável técnico', description: 'Cadastro profissional e registros de conselho.', entity: 'professionals', allowedSurfaces: ['page', 'modal', 'onboarding', 'assistant'], fields: [] },
  client: { id: 'client', label: 'Cliente', description: 'Cadastro único de contratantes pessoa física ou jurídica.', entity: 'clients', allowedSurfaces: ['page', 'modal', 'drawer', 'onboarding', 'assistant'], fields: [] },
  project: { id: 'project', label: 'Projeto', description: 'Projeto contratado, vinculado à empresa e a um ou mais clientes.', entity: 'business_projects', allowedSurfaces: ['page', 'modal', 'drawer', 'onboarding', 'assistant'], fields: [] },
  property: { id: 'property', label: 'Imóvel', description: 'Cadastro técnico do imóvel e seus dados físicos, registrais e de localização.', entity: 'properties', allowedSurfaces: ['page', 'modal', 'drawer', 'onboarding', 'assistant'], fields: [] },
  technical_job: { id: 'technical_job', label: 'Trabalho técnico', description: 'Atividade técnica realizada dentro de um projeto.', entity: 'jobs', allowedSurfaces: ['page', 'modal', 'drawer', 'onboarding', 'assistant'], fields: [] },
  document: { id: 'document', label: 'Documento', description: 'Documento associado ao imóvel e ao contexto técnico correspondente.', entity: 'property_documents', allowedSurfaces: ['page', 'modal', 'drawer', 'onboarding', 'assistant'], fields: [] },
  evidence: { id: 'evidence', label: 'Evidência', description: 'Evidência técnica e sua origem, classificação e arquivo.', entity: 'property_evidence', allowedSurfaces: ['page', 'modal', 'drawer', 'onboarding', 'assistant'], fields: [] },
  inspection: { id: 'inspection', label: 'Vistoria', description: 'Registro de vistoria vinculado ao trabalho técnico.', entity: 'inspections', allowedSurfaces: ['page', 'modal', 'drawer', 'assistant'], fields: [] },
  finding: { id: 'finding', label: 'Constatação', description: 'Constatação técnica registrada durante uma vistoria.', entity: 'inspection_findings', allowedSurfaces: ['page', 'modal', 'drawer', 'assistant'], fields: [] },
  inspection_photo: { id: 'inspection_photo', label: 'Fotografia de vistoria', description: 'Registro fotográfico associado à vistoria e, quando aplicável, a uma constatação.', entity: 'job_photos', allowedSurfaces: ['page', 'modal', 'drawer', 'assistant'], fields: [] },
  market_comparable: { id: 'market_comparable', label: 'Comparável de mercado', description: 'Referência de mercado usada na análise técnica.', entity: 'market_samples', allowedSurfaces: ['page', 'modal', 'drawer', 'assistant'], fields: [] },
  valuation_parameters: { id: 'valuation_parameters', label: 'Parâmetros de avaliação', description: 'Entradas e premissas da memória de cálculo.', entity: 'calculations', allowedSurfaces: ['page', 'modal', 'drawer', 'assistant'], fields: [] },
  report: { id: 'report', label: 'Laudo ou relatório', description: 'Documento técnico, emissão e versões.', entity: 'reports', allowedSurfaces: ['page', 'modal', 'drawer', 'assistant'], fields: [] },
  team_member: { id: 'team_member', label: 'Membro da equipe', description: 'Vínculo de usuário e nível de acesso na organização.', entity: 'organization_members', allowedSurfaces: ['page', 'modal', 'drawer', 'assistant'], fields: [] },
  invitation: { id: 'invitation', label: 'Convite', description: 'Convite de acesso e atribuição de função.', entity: 'organization_invitations', allowedSurfaces: ['page', 'modal', 'drawer', 'assistant'], fields: [] },
  dossier: { id: 'dossier', label: 'Dossiê', description: 'Composição e geração de uma versão do dossiê técnico.', entity: 'dossier_snapshots', allowedSurfaces: ['page', 'modal', 'drawer', 'assistant'], fields: [] },
};

export function getFormDefinition(id: FormId): FormDefinition {
  return definitions[id];
}

export function listFormDefinitions(): readonly FormDefinition[] {
  return Object.values(definitions);
}

export function canRenderFormOnSurface(id: FormId, surface: FormSurface): boolean {
  return definitions[id].allowedSurfaces.includes(surface);
}
