import type { FormDefinition, FormFieldDefinition, FormId, FormSurface } from './types';

const sharedSurfaces = ['page', 'modal', 'drawer', 'onboarding', 'assistant'] as const;
const technicalSurfaces = ['page', 'modal', 'drawer', 'assistant'] as const;

const field = (
  name: string,
  label: string,
  kind: FormFieldDefinition['kind'],
  section: string,
  options: Partial<FormFieldDefinition> = {},
): FormFieldDefinition => ({ name, label, kind, section, ...options });

const definitions: Record<FormId, FormDefinition> = {
  company: {
    id: 'company', label: 'Empresa', description: 'Dados cadastrais da organização.', entity: 'organizations',
    allowedSurfaces: sharedSurfaces,
    fields: [
      field('name','Nome empresarial','text','identification',{required:true}),
      field('cnpj','CNPJ','document','identification'),
      field('email','E-mail','email','contact',{autocomplete:'email'}),
      field('phone','Telefone','phone','contact',{autocomplete:'tel'}),
      field('address','Endereço','text','location',{autocomplete:'street-address'}),
      field('city','Município','text','location',{required:true,autocomplete:'address-level2'}),
      field('state','UF','text','location',{required:true,autocomplete:'address-level1'}),
      field('technicalResponsible','Responsável técnico','text','professional'),
      field('professionalRegistration','Registro profissional','text','professional'),
    ],
  },
  professional: {
    id: 'professional', label: 'Responsável técnico', description: 'Cadastro profissional e registros de conselho.', entity: 'professionals',
    allowedSurfaces: sharedSurfaces,
    fields: [
      field('name','Nome completo','text','identification',{required:true}),
      field('formation','Formação','text','professional',{required:true}),
      field('councilType','Conselho','select','professional',{required:true,options:[{value:'CREA',label:'CREA'},{value:'CAU',label:'CAU'},{value:'OUTRO',label:'Outro'}]}),
      field('registrationNumber','Número de registro','text','professional',{required:true}),
      field('email','E-mail','email','contact'), field('phone','Telefone','phone','contact'),
      field('defaultArtRrt','ART/RRT padrão','text','professional'),
    ],
  },
  client: {
    id: 'client', label: 'Cliente', description: 'Cadastro único de contratantes pessoa física ou jurídica.', entity: 'clients',
    allowedSurfaces: sharedSurfaces,
    fields: [
      field('type','Tipo de pessoa','select','identification',{required:true,options:[{value:'PF',label:'Pessoa física'},{value:'PJ',label:'Pessoa jurídica'}]}),
      field('name','Nome ou razão social','text','identification',{required:true,autocomplete:'name'}),
      field('document','CPF/CNPJ','document','identification',{dependsOn:'type'}),
      field('email','E-mail','email','contact',{autocomplete:'email'}),
      field('phone','Telefone','phone','contact',{autocomplete:'tel'}),
      field('address','Endereço','text','address',{autocomplete:'street-address'}),
      field('city','Cidade','text','address',{autocomplete:'address-level2'}),
      field('state','UF','text','address',{autocomplete:'address-level1'}),
      field('notes','Observações','textarea','additional'),
    ],
  },
  project: {
    id: 'project', label: 'Projeto', description: 'Projeto contratado, vinculado à empresa e a um ou mais clientes.', entity: 'business_projects',
    allowedSurfaces: sharedSurfaces,
    fields: [
      field('name','Nome do projeto','text','identification',{required:true}),
      field('code','Código','text','identification'),
      field('clientIds','Clientes vinculados','relationship','relationships',{required:true,prefillFrom:'client'}),
      field('description','Descrição','textarea','details'),
      field('status','Situação','select','details',{required:true}),
      field('startDate','Data de início','date','schedule'),
      field('targetDate','Previsão de conclusão','date','schedule'),
    ],
  },
  property: {
    id: 'property', label: 'Imóvel', description: 'Cadastro técnico do imóvel e seus dados físicos, registrais e de localização.', entity: 'properties',
    allowedSurfaces: sharedSurfaces,
    fields: [
      field('title','Identificação do imóvel','text','identification',{required:true}),
      field('category','Categoria','select','identification',{required:true,options:[{value:'urbano',label:'Urbano'},{value:'rural',label:'Rural'}]}),
      field('propertyType','Tipo de imóvel','text','identification',{required:true}),
      field('clientId','Cliente','relationship','relationships',{prefillFrom:'client'}),
      field('projectId','Projeto','relationship','relationships',{prefillFrom:'project'}),
      field('zipCode','CEP','text','location',{autocomplete:'postal-code'}),
      field('address','Logradouro e número','text','location',{autocomplete:'street-address'}),
      field('neighborhood','Bairro','text','location'),
      field('city','Município','text','location',{required:true,autocomplete:'address-level2'}),
      field('state','UF','text','location',{required:true,autocomplete:'address-level1'}),
      field('matricula','Matrícula','text','registry'),
      field('cartorio','Cartório','text','registry'),
      field('inscricaoImobiliaria','Inscrição imobiliária','text','registry'),
      field('landArea','Área do terreno (m²)','number','physical'),
      field('builtArea','Área construída (m²)','number','physical'),
      field('privateArea','Área privativa (m²)','number','physical'),
      field('bedrooms','Dormitórios','number','physical'),
      field('bathrooms','Banheiros','number','physical'),
      field('parkingSpaces','Vagas','number','physical'),
      field('notes','Observações','textarea','additional'),
    ],
  },
  technical_job: {
    id: 'technical_job', label: 'Trabalho técnico', description: 'Atividade técnica realizada dentro de um projeto.', entity: 'jobs',
    allowedSurfaces: sharedSurfaces,
    fields: [
      field('title','Título do trabalho','text','identification',{required:true}),
      field('projectId','Projeto','relationship','relationships',{required:true,prefillFrom:'project'}),
      field('clientId','Cliente','relationship','relationships',{required:true,prefillFrom:'client'}),
      field('propertyId','Imóvel','relationship','relationships',{required:true,prefillFrom:'property'}),
      field('modality','Modalidade','select','technical',{required:true}),
      field('purpose','Finalidade','text','technical'),
      field('objective','Objetivo','textarea','technical'),
      field('referenceDate','Data de referência','date','schedule',{required:true}),
      field('dueDate','Prazo','date','schedule'),
      field('artRrtNumber','ART/RRT','text','professional'),
      field('valuationMethod','Método de avaliação','select','valuation'),
      field('marketInfo','Pesquisa de mercado','textarea','research'),
      field('restrictions','Pressupostos e limitações','textarea','technical'),
      field('notes','Observações','textarea','additional'),
    ],
  },
  document: {
    id: 'document', label: 'Documento', description: 'Documento associado ao imóvel e ao contexto técnico correspondente.', entity: 'property_documents',
    allowedSurfaces: sharedSurfaces,
    fields: [
      field('name','Nome do documento','text','identification',{required:true}),
      field('category','Categoria','select','classification',{required:true}),
      field('issueDate','Data de emissão','date','origin'),
      field('origin','Origem','text','origin'),
      field('responsible','Responsável','text','origin'),
      field('reviewStatus','Situação da análise','select','review'),
      field('jobId','Trabalho técnico','relationship','relationships',{prefillFrom:'technical_job'}),
      field('file','Arquivo original','file','attachment',{required:true}),
      field('notes','Observações','textarea','additional'),
    ],
  },
  evidence: {
    id: 'evidence', label: 'Evidência', description: 'Evidência técnica e sua origem, classificação e arquivo.', entity: 'property_evidence',
    allowedSurfaces: sharedSurfaces,
    fields: [
      field('title','Título','text','identification',{required:true}),
      field('kind','Tipo de evidência','select','classification',{required:true}),
      field('technicalNature','Natureza técnica','select','classification'),
      field('date','Data','date','origin'),
      field('origin','Origem ou localização','text','origin'),
      field('jobId','Trabalho técnico','relationship','relationships',{prefillFrom:'technical_job'}),
      field('file','Arquivo','file','attachment',{required:true}),
      field('description','Descrição','textarea','additional'),
    ],
  },
  inspection: {
    id: 'inspection', label: 'Vistoria', description: 'Registro de vistoria vinculado ao trabalho técnico.', entity: 'inspections',
    allowedSurfaces: technicalSurfaces,
    fields: [
      field('title','Título da vistoria','text','identification',{required:true}),
      field('inspectionDate','Data da vistoria','date','schedule',{required:true}),
      field('weather','Condições climáticas','text','conditions'),
      field('participants','Participantes','textarea','participants'),
      field('rooms','Ambientes vistoriados','relationship','inspection'),
      field('measurements','Medições','textarea','inspection'),
      field('observations','Observações','textarea','additional'),
    ],
  },
  finding: {
    id: 'finding', label: 'Constatação', description: 'Constatação técnica registrada durante uma vistoria.', entity: 'inspection_findings',
    allowedSurfaces: technicalSurfaces,
    fields: [
      field('room','Ambiente','text','location',{required:true}),
      field('element','Elemento','text','classification',{required:true}),
      field('category','Categoria','select','classification',{required:true}),
      field('severity','Gravidade','select','classification',{required:true}),
      field('nature','Natureza','select','classification',{required:true}),
      field('description','Descrição','textarea','technical',{required:true}),
      field('measurement','Medição','text','technical'),
      field('technicalNote','Nota técnica','textarea','technical'),
    ],
  },
  inspection_photo: {
    id: 'inspection_photo', label: 'Fotografia de vistoria', description: 'Registro fotográfico associado à vistoria e, quando aplicável, a uma constatação.', entity: 'job_photos',
    allowedSurfaces: technicalSurfaces,
    fields: [
      field('room','Ambiente','text','classification',{required:true}),
      field('caption','Legenda','text','identification'),
      field('findingId','Constatação','relationship','relationships'),
      field('file','Fotografia','file','attachment',{required:true}),
    ],
  },
  market_comparable: {
    id: 'market_comparable', label: 'Comparável de mercado', description: 'Referência de mercado usada na análise técnica.', entity: 'market_samples',
    allowedSurfaces: technicalSurfaces,
    fields: [
      field('code','Código da referência','text','identification'),
      field('source','Fonte','text','source',{required:true}),
      field('propertyType','Tipo de imóvel','text','classification',{required:true}),
      field('price','Preço anunciado','number','values',{required:true}),
      field('area','Área (m²)','number','values',{required:true}),
      field('location','Localização','text','location',{required:true}),
      field('factors','Fatores de homogeneização','textarea','analysis'),
    ],
  },
  valuation_parameters: {
    id: 'valuation_parameters', label: 'Parâmetros de avaliação', description: 'Entradas e premissas da memória de cálculo.', entity: 'calculations',
    allowedSurfaces: technicalSurfaces,
    fields: [
      field('method','Método','select','method',{required:true}),
      field('landArea','Área do terreno','number','inputs'),
      field('builtArea','Área construída','number','inputs'),
      field('unitCost','Custo unitário','number','inputs'),
      field('age','Idade aparente','number','inputs'),
      field('conservation','Estado de conservação','select','inputs'),
      field('rent','Receita locativa','number','income'),
      field('vacancy','Vacância','number','income'),
      field('discountRate','Taxa de desconto','number','income'),
      field('assumptions','Premissas','textarea','assumptions'),
    ],
  },
  report: {
    id: 'report', label: 'Laudo ou relatório', description: 'Documento técnico, emissão e versões.', entity: 'reports',
    allowedSurfaces: technicalSurfaces,
    fields: [
      field('templateId','Modelo','relationship','identification',{required:true}),
      field('title','Título','text','identification',{required:true}),
      field('artRrtNumber','ART/RRT','text','professional'),
      field('responsibleId','Responsável técnico','relationship','professional',{required:true}),
      field('sections','Seções do laudo','relationship','content'),
      field('conclusion','Conclusão','textarea','content',{required:true}),
      field('version','Versão','text','version'),
    ],
  },
  team_member: {
    id: 'team_member', label: 'Membro da equipe', description: 'Vínculo de usuário e nível de acesso na organização.', entity: 'organization_members',
    allowedSurfaces: technicalSurfaces,
    fields: [
      field('email','E-mail','email','identity',{required:true}),
      field('role','Nível de acesso','select','permissions',{required:true}),
      field('status','Situação','select','permissions',{required:true}),
    ],
  },
  invitation: {
    id: 'invitation', label: 'Convite', description: 'Convite de acesso e atribuição de função.', entity: 'organization_invitations',
    allowedSurfaces: technicalSurfaces,
    fields: [
      field('email','E-mail do convidado','email','identity',{required:true}),
      field('role','Nível de acesso','select','permissions',{required:true}),
      field('expiresAt','Validade','date','validity'),
      field('maxUses','Limite de utilizações','number','validity'),
    ],
  },
  dossier: {
    id: 'dossier', label: 'Dossiê', description: 'Composição e geração de uma versão do dossiê técnico.', entity: 'dossier_snapshots',
    allowedSurfaces: technicalSurfaces,
    fields: [
      field('title','Título do dossiê','text','identification',{required:true}),
      field('reason','Motivo da geração','text','identification'),
      field('exportType','Formato de exportação','select','export',{required:true}),
      field('documentIds','Documentos incluídos','relationship','contents'),
      field('evidenceIds','Evidências incluídas','relationship','contents'),
      field('jobIds','Trabalhos incluídos','relationship','contents'),
    ],
  },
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
