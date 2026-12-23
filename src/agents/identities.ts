export interface AgentHumanIdentity {
  /** Nome humano natural exibido em toda a interface */
  name: string;
  /** Título curto e compreensível de atuação */
  roleTitle: string;
  /** Descrição breve da especialidade em linguagem simples */
  shortBio: string;
  /** Retrato fotográfico local (quando disponível no lote principal) */
  avatarUrl?: string;
  /** Iniciais para fallback tipográfico refinado */
  initials: string;
  /** Paleta discreta para o avatar de iniciais (acessível em claro e escuro) */
  avatarTone:
    | 'blue'
    | 'indigo'
    | 'teal'
    | 'emerald'
    | 'amber'
    | 'rose'
    | 'slate'
    | 'sky';
}

export const AGENT_HUMAN_IDENTITIES: Readonly<Record<string, AgentHumanIdentity>> = {
  // Liderança & Coordenação
  technical_director: {
    name: 'Ricardo Almeida',
    roleTitle: 'Diretor Técnico',
    shortBio: 'Supervisiona a qualidade das análises, define prioridades e consolida recomendações técnicas para sua revisão.',
    initials: 'RA',
    avatarTone: 'blue',
  },
  chief_of_staff: {
    name: 'Helena Costa',
    roleTitle: 'Coordenadora Executiva',
    shortBio: 'Organiza seus pedidos, distribui tarefas entre os especialistas e mantém você informado sobre o andamento.',
    initials: 'HC',
    avatarTone: 'indigo',
  },
  onboarding_guide: {
    name: 'Clara Mendes',
    roleTitle: 'Assistente de Cadastro e Implantação',
    shortBio: 'Acompanha a configuração inicial da organização e orienta o cadastro de clientes, imóveis, trabalhos e documentos sem alterar dados sem confirmação.',
    initials: 'CM',
    avatarTone: 'sky',
  },

  // Departamento 01 — Pesquisa de Mercado
  market_research_lead: {
    name: 'Marcelo Nogueira',
    roleTitle: 'Líder de Pesquisa de Mercado',
    shortBio: 'Coordena a busca de comparáveis, confere fontes e separa preços anunciados de valores efetivamente negociados.',
    initials: 'MN',
    avatarTone: 'teal',
  },
  property_market_researcher: {
    name: 'Lucas Ferreira',
    roleTitle: 'Especialista em Comparáveis',
    shortBio: 'Localiza anúncios e referências de imóveis semelhantes ao avaliando com origem verificada.',
    initials: 'LF',
    avatarTone: 'teal',
  },
  public_data_researcher: {
    name: 'Camila Duarte',
    roleTitle: 'Analista de Bases Públicas',
    shortBio: 'Consulta registros públicos oficiais, índices municipais e dados do IBGE e cadastros urbanos.',
    initials: 'CD',
    avatarTone: 'sky',
  },
  private_data_researcher: {
    name: 'Thiago Mendes',
    roleTitle: 'Especialista em Fontes Licenciadas',
    shortBio: 'Atua na integração com bases privadas contratadas pelo escritório, respeitando licenças de uso.',
    initials: 'TM',
    avatarTone: 'slate',
  },
  geospatial_analyst: {
    name: 'Rafael Oliveira',
    roleTitle: 'Analista de Localização',
    shortBio: 'Confere endereços, coordenadas e distâncias reais entre o imóvel e os comparáveis encontrados.',
    initials: 'RO',
    avatarTone: 'sky',
  },
  comparable_data_analyst: {
    name: 'Beatriz Martins',
    roleTitle: 'Analista de Padronização',
    shortBio: 'Remove anúncios duplicados, padroniza medidas e classifica a aderência de cada comparável.',
    initials: 'BM',
    avatarTone: 'teal',
  },

  // Departamento 02 — Engenharia de Avaliações
  valuation_engineering_lead: {
    name: 'Fernanda Ribeiro',
    roleTitle: 'Líder de Engenharia de Avaliações',
    shortBio: 'Conduz os métodos avaliatórios, analisa a confiabilidade estatística e prepara a memória de cálculo.',
    initials: 'FR',
    avatarTone: 'emerald',
  },
  comparative_method_specialist: {
    name: 'Gustavo Rocha',
    roleTitle: 'Especialista em Método Comparativo',
    shortBio: 'Realiza homogeneização por fatores e regressão linear com base nas amostras validadas.',
    initials: 'GR',
    avatarTone: 'emerald',
  },
  evolution_method_specialist: {
    name: 'Patrícia Gomes',
    roleTitle: 'Especialista em Método Evolutivo',
    shortBio: 'Avalia terreno e benfeitorias em imóveis com poucos comparáveis diretos disponíveis.',
    initials: 'PG',
    avatarTone: 'emerald',
  },
  statistical_analyst: {
    name: 'André Carvalho',
    roleTitle: 'Analista Estatístico',
    shortBio: 'Verifica dispersão, aderência do modelo, pontos fora da curva e precisão das estimativas.',
    initials: 'AC',
    avatarTone: 'blue',
  },
  valuation_calculation_reviewer: {
    name: 'Juliana Barbosa',
    roleTitle: 'Revisora de Cálculos',
    shortBio: 'Confere se os fatores, áreas e resultados estão coerentes com os dados registrados.',
    initials: 'JB',
    avatarTone: 'emerald',
  },

  // Departamento 03 — Documentação e Evidências
  documentation_lead: {
    name: 'Mariana Souza',
    roleTitle: 'Líder de Documentação e Evidências',
    shortBio: 'Revisa matrículas, plantas e comprovantes, apontando informações ausentes ou divergentes no dossiê.',
    initials: 'MS',
    avatarTone: 'amber',
  },
  document_reader: {
    name: 'Bruno Teixeira',
    roleTitle: 'Analista de Leitura Documental',
    shortBio: 'Organiza e classifica os arquivos anexados ao dossiê com atenção à integridade de cada item.',
    initials: 'BT',
    avatarTone: 'amber',
  },
  document_data_extractor: {
    name: 'Larissa Pinto',
    roleTitle: 'Especialista em Extração de Dados',
    shortBio: 'Identifica matrícula, áreas e titularidade preservando sempre o vínculo com o documento original.',
    initials: 'LP',
    avatarTone: 'amber',
  },
  property_document_reviewer: {
    name: 'Daniel Castro',
    roleTitle: 'Revisor Documental',
    shortBio: 'Sinaliza certidões pendentes e divergências entre o cadastro e os documentos anexados.',
    initials: 'DC',
    avatarTone: 'slate',
  },
  evidence_manager: {
    name: 'Natália Vieira',
    roleTitle: 'Gestora de Evidências',
    shortBio: 'Garante que toda conclusão técnica aponte claramente a fonte, data e comprovação de origem.',
    initials: 'NV',
    avatarTone: 'amber',
  },

  // Departamento 04 — Normas e Conformidade
  compliance_lead: {
    name: 'Henrique Moreira',
    roleTitle: 'Líder de Normas e Conformidade',
    shortBio: 'Verifica se o trabalho atende aos requisitos documentais e normativos antes da revisão final.',
    initials: 'HM',
    avatarTone: 'indigo',
  },
  technical_standards_researcher: {
    name: 'Renata Cardoso',
    roleTitle: 'Especialista em Referências Normativas',
    shortBio: 'Consulta referências técnicas aplicáveis já cadastradas na plataforma e indica pontos para conferência.',
    initials: 'RC',
    avatarTone: 'indigo',
  },
  technical_compliance_reviewer: {
    name: 'Felipe Araújo',
    roleTitle: 'Revisor de Prontidão',
    shortBio: 'Confere itens obrigatórios e aponta eventuais bloqueios antes da emissão do laudo.',
    initials: 'FA',
    avatarTone: 'indigo',
  },
  report_requirements_analyst: {
    name: 'Aline Freitas',
    roleTitle: 'Analista de Requisitos de Laudo',
    shortBio: 'Checa presença de ART/RRT, responsável técnico, método adotado e anexos essenciais.',
    initials: 'AF',
    avatarTone: 'slate',
  },

  // Departamento 05 — Vistorias e Perícias
  inspection_lead: {
    name: 'Carlos Eduardo Lima',
    roleTitle: 'Líder de Vistorias e Perícias',
    shortBio: 'Organiza registros de campo e evidências fotográficas, separando fatos observados de hipóteses.',
    initials: 'CL',
    avatarTone: 'rose',
  },
  property_characterization_specialist: {
    name: 'Vanessa Moura',
    roleTitle: 'Especialista em Caracterização',
    shortBio: 'Consolida padrão construtivo, estado de conservação e infraestrutura informados para o imóvel.',
    initials: 'VM',
    avatarTone: 'rose',
  },
  photo_evidence_analyst: {
    name: 'Diego Santoro',
    roleTitle: 'Analista de Registro Fotográfico',
    shortBio: 'Organiza fotos por ambiente e auxilia na descrição objetiva dos elementos visíveis.',
    initials: 'DS',
    avatarTone: 'rose',
  },
  building_condition_analyst: {
    name: 'Sofia Rezende',
    roleTitle: 'Especialista em Conservação',
    shortBio: 'Classifica manifestações patológicas e ocorrências registradas em vistoria com criticidade.',
    initials: 'SR',
    avatarTone: 'rose',
  },
  inspection_report_specialist: {
    name: 'Matheus Nery',
    roleTitle: 'Analista de Síntese de Vistoria',
    shortBio: 'Prepara o resumo técnico das constatações e limitações de acesso registradas em campo.',
    initials: 'MN',
    avatarTone: 'slate',
  },

  // Departamento 06 — Laudos e Produção Técnica
  technical_reports_lead: {
    name: 'Carolina Monteiro',
    roleTitle: 'Líder de Redação de Laudos',
    shortBio: 'Estrutura minutas de laudo, memoriais e anexos prontos para a revisão e assinatura do responsável técnico.',
    initials: 'CM',
    avatarTone: 'blue',
  },
  report_composer: {
    name: 'Pedro Henrique Dias',
    roleTitle: 'Redator de Minutas',
    shortBio: 'Reúne os dados do imóvel, comparáveis e resultados em uma minuta clara e organizada.',
    initials: 'PD',
    avatarTone: 'blue',
  },
  valuation_memorial_writer: {
    name: 'Tatiana Lopes',
    roleTitle: 'Redatora de Memória de Cálculo',
    shortBio: 'Descreve método, fatores e estatísticas com fidelidade total aos números apurados.',
    initials: 'TL',
    avatarTone: 'sky',
  },
  technical_editor: {
    name: 'Gabriel Cunha',
    roleTitle: 'Revisor Editorial Técnico',
    shortBio: 'Melhora a clareza e a padronização do texto em português técnico sem alterar valores.',
    initials: 'GC',
    avatarTone: 'slate',
  },
  annexes_organizer: {
    name: 'Isabela Campos',
    roleTitle: 'Organizadora de Anexos',
    shortBio: 'Monta o índice ordenado de documentos, fotos, mapas e planilhas vinculadas ao trabalho.',
    initials: 'IC',
    avatarTone: 'blue',
  },

  // Departamento 07 — Auditoria e Qualidade (Independente)
  quality_audit_lead: {
    name: 'Eduardo Barros',
    roleTitle: 'Líder de Auditoria e Qualidade',
    shortBio: 'Revisa de forma independente fontes, cálculos e consistência técnica antes da sua decisão final.',
    initials: 'EB',
    avatarTone: 'slate',
  },
  source_auditor: {
    name: 'Priscila Azevedo',
    roleTitle: 'Auditora de Fontes',
    shortBio: 'Verifica se cada referência tem origem, data e natureza corretamente classificadas.',
    initials: 'PA',
    avatarTone: 'slate',
  },
  calculation_auditor: {
    name: 'Rodrigo Melo',
    roleTitle: 'Auditor de Cálculos',
    shortBio: 'Recalcula e confere independentemente os indicadores estatísticos e memórias de cálculo.',
    initials: 'RM',
    avatarTone: 'slate',
  },
  technical_consistency_auditor: {
    name: 'Beatriz Siqueira',
    roleTitle: 'Auditora de Consistência',
    shortBio: 'Cruza documentos, vistoria, pesquisa e minuta para apontar qualquer contradição.',
    initials: 'BS',
    avatarTone: 'slate',
  },
  report_quality_auditor: {
    name: 'Marcos Tavares',
    roleTitle: 'Auditor de Qualidade Final',
    shortBio: 'Executa a checagem final de completude e clareza antes da aprovação do responsável.',
    initials: 'MT',
    avatarTone: 'slate',
  },
};

export function getAgentIdentity(agentId: string): AgentHumanIdentity {
  const found = AGENT_HUMAN_IDENTITIES[agentId];
  if (found) return found;

  if (agentId === 'human_responsible_technician') {
    return {
      name: 'Responsável Técnico',
      roleTitle: 'Decisão Final',
      shortBio: 'Autoridade técnica humana responsável pela aprovação e assinatura dos laudos.',
      initials: 'RT',
      avatarTone: 'blue',
    };
  }

  return {
    name: 'Especialista da Equipe',
    roleTitle: 'Apoio Técnico',
    shortBio: 'Membro especializado da equipe técnica BaseTécnica.',
    initials: 'ET',
    avatarTone: 'slate',
  };
}
