/**
 * Guias técnicos públicos independentes para `/documentacao/guias/:slug`.
 * Reaproveita apenas fluxos efetivamente implementados no Laudo Fácil (BaseTécnica).
 */

export interface PublicGuideSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface PublicGuideItem {
  slug: string;
  title: string;
  shortDescription: string;
  categoryLabel: string;
  estimatedMinutes: number;
  version: string;
  status: 'atualizado' | 'desatualizado';
  lastUpdatedIso: string;
  relatedTutorialIds: string[];
  heroImagePath?: string;
  sections: PublicGuideSection[];
}

export const PUBLIC_GUIDES: ReadonlyArray<PublicGuideItem> = [
  {
    slug: 'implantacao-e-primeiro-acesso',
    title: 'Guia de implantação e primeiro acesso',
    shortDescription:
      'Checklist prático para configurar sua organização, verificar o e-mail, cadastrar os primeiros registros e testar o fluxo com dados fictícios.',
    categoryLabel: 'Primeiros passos',
    estimatedMinutes: 6,
    version: '2.0.0',
    status: 'atualizado',
    lastUpdatedIso: '2026-12-22',
    relatedTutorialIds: ['02-cadastro-autenticacao', '03-configuracao-inicial', '05-cadastro-clientes'],
    heroImagePath: '/src/assets/images/hero_engineering_studio_1797737137403.jpg',
    sections: [
      {
        heading: '1. Autenticação segura',
        paragraphs: [
          'Você pode entrar no Laudo Fácil utilizando sua conta Google ou cadastrando e-mail e senha corporativos. Para contas por e-mail e senha, a confirmação do endereço é obrigatória antes de liberar o acesso aos dados da organização.',
        ],
        bullets: [
          'Senhas exigem ao menos 8 caracteres, maiúscula, minúscula e número.',
          'A recuperação de senha exibe mensagem neutra para proteger a privacidade das contas.',
          'Nenhuma senha é armazenada no banco de dados da aplicação.',
        ],
      },
      {
        heading: '2. As 7 etapas do onboarding guiado',
        paragraphs: [
          'No primeiro acesso, o sistema conduz a configuração da empresa, revisão do responsável técnico, primeiro cliente, primeiro imóvel, primeira operação (avaliação ou vistoria), documentos e revisão final.',
          'A agente especializada Clara Mendes (onboarding_guide) acompanha cada etapa para esclarecer campos obrigatórios, opcionais e vínculos entre contratante, proprietário e imóvel.',
        ],
      },
      {
        heading: '3. Testando com dados fictícios',
        paragraphs: [
          'Todas as 7 etapas contam com o botão discreto "Preencher com dados de teste", que carrega um cenário fictício coerente com domínios reservados (@example.invalid), telefones zerados e imagens ilustrativas do catálogo permanente.',
          'Todo PDF gerado a partir desse cenário recebe a tarja permanente: DOCUMENTO DE DEMONSTRAÇÃO — DADOS FICTÍCIOS — SEM VALIDADE OFICIAL.',
        ],
      },
    ],
  },
  {
    slug: 'fluxo-avaliacao-imobiliaria-nbr-14653',
    title: 'Fluxo de avaliação imobiliária na plataforma',
    shortDescription:
      'Como estruturar dossiê, pesquisa de mercado, seleção de amostras, cálculo e minuta de laudo versionado para imóveis urbanos e rurais.',
    categoryLabel: 'Avaliações',
    estimatedMinutes: 8,
    version: '2.0.0',
    status: 'atualizado',
    lastUpdatedIso: '2026-12-22',
    relatedTutorialIds: ['06-cadastro-imoveis', '07-criacao-avaliacoes', '11-pesquisa-mercado', '13-geracao-laudos'],
    heroImagePath: '/src/assets/images/property_urban_demo_1797737135782.jpg',
    sections: [
      {
        heading: '1. Separação entre contratante, proprietário e imóvel',
        paragraphs: [
          'O imóvel é o eixo central do histórico técnico. Clientes (PF ou PJ) ficam registrados separadamente, permitindo que bancos, escritórios jurídicos ou empresas solicitem avaliações de bens pertencentes a terceiros.',
        ],
      },
      {
        heading: '2. Pesquisa de mercado e saneamento',
        paragraphs: [
          'As amostras comparativas ficam vinculadas ao trabalho e preservam origem, data de coleta, tipologia, área, valor total, valor unitário e observações. Amostras excluídas permanecem registradas para rastreabilidade.',
        ],
      },
      {
        heading: '3. Laudo nativo versionado',
        paragraphs: [
          'A plataforma disponibiliza 6 modelos nativos e 4 métodos de referência da ABNT NBR 14653. Ao emitir uma versão, o conteúdo é travado para auditoria; eventuais retificações criam versões sequenciais (v2, v3...) sem sobrescrever o histórico.',
          'Os textos integrais das normas ABNT não são reproduzidos; o profissional habilitado (CREA/CAU) deve sempre conferir a edição vigente e assinar a responsabilidade técnica.',
        ],
      },
    ],
  },
  {
    slug: 'vistoria-em-campo-e-modo-offline',
    title: 'Vistoria técnica em campo e uso offline (PWA)',
    shortDescription:
      'Como preparar o aplicativo no celular, registrar constatações e fotografias sem sinal de internet e revisar conflitos na sincronização.',
    categoryLabel: 'Vistorias',
    estimatedMinutes: 5,
    version: '2.0.0',
    status: 'atualizado',
    lastUpdatedIso: '2026-12-22',
    relatedTutorialIds: ['08-criacao-vistorias', '09-documentos-evidencias'],
    heroImagePath: '/src/assets/images/inspection_facade_demo_1797737137078.jpg',
    sections: [
      {
        heading: '1. Instalação como aplicativo (PWA)',
        paragraphs: [
          'No navegador do celular ou desktop, clique no botão de instalação do PWA para adicionar o Laudo Fácil à tela inicial e facilitar o acesso rápido ao módulo Campo.',
        ],
      },
      {
        heading: '2. Distinção entre constatação e hipótese técnica',
        paragraphs: [
          'Durante a vistoria, cada ocorrência pode ser classificada como constatação (fato observado diretamente) ou hipótese técnica (causa provável a verificar), com severidade, ambiente e elemento construtivo.',
        ],
      },
      {
        heading: '3. Fila local e sincronização automática',
        paragraphs: [
          'Sem conexão, os registros ficam salvos localmente no dispositivo. Assim que a rede retorna, o sincronizador envia os itens pendentes. Caso exista divergência de edição, a tela de revisão de conflitos permite decidir qual versão manter.',
        ],
      },
    ],
  },
  {
    slug: 'inteligencia-artificial-e-governanca',
    title: 'Central de Inteligência, papéis RBAC e auditoria',
    shortDescription:
      'Como funcionam os 38 agentes especializados distribuídos em 8 departamentos, com aprovação humana obrigatória e isolamento por organização.',
    categoryLabel: 'Governança e IA',
    estimatedMinutes: 6,
    version: '2.0.0',
    status: 'atualizado',
    lastUpdatedIso: '2026-12-22',
    relatedTutorialIds: ['10-inteligencia-artificial-agentes', '14-revisao-auditoria', '16-configuracoes-administracao'],
    heroImagePath: '/src/assets/images/demo_commercial_office_1797948432074.jpg',
    sections: [
      {
        heading: '1. Atuação revisável e sem decisões autônomas',
        paragraphs: [
          'A Central de Inteligência organiza 38 agentes em 8 departamentos para apoiar organização documental, redação técnica, triagem de informações e implantação. Nenhum agente inventa preços de mercado, aprova laudos ou substitui a assinatura profissional.',
        ],
      },
      {
        heading: '2. Controle de acesso por papel (RBAC)',
        paragraphs: [
          'Cada membro pertence a uma organização com vínculo explícito e papel definido: admin, revisor, profissional, avaliador, perito ou colaborador. O sistema impede que o último administrador ativo perca acesso administrativo.',
        ],
      },
      {
        heading: '3. Trilha de auditoria e isolamento multiempresa',
        paragraphs: [
          'As políticas PostgreSQL RLS no Supabase garantem que cada organização enxergue somente seus próprios clientes, imóveis, trabalhos, documentos e logs. A trilha de auditoria é somente leitura para preservar integridade histórica.',
        ],
      },
    ],
  },
];

export function getPublicGuideBySlug(slug: string): PublicGuideItem | undefined {
  return PUBLIC_GUIDES.find((g) => g.slug === slug);
}

export function filterPublicGuides(query: string): PublicGuideItem[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...PUBLIC_GUIDES];
  return PUBLIC_GUIDES.filter((g) => {
    const hay = [
      g.title,
      g.shortDescription,
      g.categoryLabel,
      g.sections.map((s) => `${s.heading} ${s.paragraphs.join(' ')} ${(s.bullets ?? []).join(' ')}`).join(' '),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(normalized);
  });
}
