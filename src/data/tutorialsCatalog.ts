export type TutorialCategoryId =
  | 'primeiros_passos'
  | 'empresa_usuarios'
  | 'clientes_imoveis'
  | 'avaliacoes'
  | 'vistorias'
  | 'documentos_evidencias'
  | 'inteligencia_artificial'
  | 'pesquisas_analises'
  | 'laudos_relatorios'
  | 'administracao';

export type TutorialStatus = 'publicado' | 'desatualizado';
export type TutorialVideoStatus = 'em_producao' | 'disponivel';
export type TutorialSchematicLayout =
  | 'auth'
  | 'sidebar'
  | 'onboarding'
  | 'list_form'
  | 'dossier'
  | 'wizard'
  | 'field_mobile'
  | 'documents'
  | 'chat_ai'
  | 'research'
  | 'editor_report'
  | 'settings';

export interface TutorialCategoryMeta {
  id: TutorialCategoryId;
  label: string;
  description: string;
}

export interface TutorialVideoScene {
  sceneNumber: number;
  timecode: string;
  visualCue: string;
  narration: string;
  subtitle: string;
  highlightElement: string;
}

export interface TutorialVisualStep {
  stepNumber: number;
  title: string;
  uiElements: string[];
  action: string;
  expectedResult: string;
  layout: TutorialSchematicLayout;
  callout?: string;
}

export interface TutorialTroubleshootingItem {
  problem: string;
  solution: string;
}

export interface TutorialItem {
  id: string;
  order: number;
  courseId: string;
  title: string;
  shortDescription: string;
  objective: string;
  category: TutorialCategoryId;
  targetNavKey?:
    | 'dashboard'
    | 'properties'
    | 'clients'
    | 'jobs'
    | 'field'
    | 'intelligence'
    | 'documents'
    | 'team'
    | 'settings';
  prerequisites: string[];
  estimatedMinutes: number;
  version: string;
  status: TutorialStatus;
  lastUpdatedIso: string;
  relatedIds: string[];
  videoStatus: TutorialVideoStatus;
  videoDurationEstimate: string;
  videoScript: {
    intro: string;
    scenes: TutorialVideoScene[];
    conclusion: string;
  };
  visualGuideSteps: TutorialVisualStep[];
  notes: string[];
  troubleshooting: TutorialTroubleshootingItem[];
}

export const FULL_COURSE_META = {
  id: 'curso_completo_laudo_facil',
  title: 'Conhecendo e utilizando o Laudo Fácil — Guia completo',
  description:
    'Trilha sequencial completa com 16 aulas práticas cobrindo desde o primeiro acesso até a emissão, revisão, auditoria e administração da organização.',
  version: '2.0.0',
  lastUpdatedIso: '2026-12-22',
};

export const TUTORIAL_CATEGORIES: TutorialCategoryMeta[] = [
  {
    id: 'primeiros_passos',
    label: 'Primeiros passos',
    description: 'Visão geral da plataforma, autenticação e navegação.',
  },
  {
    id: 'empresa_usuarios',
    label: 'Empresa e usuários',
    description: 'Configuração inicial da organização, equipe e perfis.',
  },
  {
    id: 'clientes_imoveis',
    label: 'Clientes e imóveis',
    description: 'Cadastro de contratantes, proprietários e dossiês de imóveis.',
  },
  {
    id: 'avaliacoes',
    label: 'Avaliações',
    description: 'Criação e condução de avaliações imobiliárias.',
  },
  {
    id: 'vistorias',
    label: 'Vistorias',
    description: 'Vistorias técnicas, modo campo mobile e offline.',
  },
  {
    id: 'documentos_evidencias',
    label: 'Documentos e evidências',
    description: 'Upload, classificação, vínculo e rastreabilidade.',
  },
  {
    id: 'inteligencia_artificial',
    label: 'Inteligência artificial',
    description: 'Central de Inteligência e agentes especializados.',
  },
  {
    id: 'pesquisas_analises',
    label: 'Pesquisas e análises',
    description: 'Pesquisa de mercado, amostras e comparação técnica.',
  },
  {
    id: 'laudos_relatorios',
    label: 'Laudos e relatórios',
    description: 'Modelos, geração, revisão, auditoria e exportação.',
  },
  {
    id: 'administracao',
    label: 'Administração',
    description: 'Configurações gerais, modelos, auditoria e governança.',
  },
];

export const TUTORIALS_CATALOG: TutorialItem[] = [
  {
    id: '01-apresentacao-plataforma',
    order: 1,
    courseId: FULL_COURSE_META.id,
    title: 'Apresentação da plataforma',
    shortDescription: 'Conheça o propósito do Laudo Fácil (BaseTécnica), fluxos técnicos e arquitetura multiempresa.',
    objective: 'Compreender como clientes, imóveis, trabalhos técnicos, evidências, pesquisas, agentes e laudos se conectam em uma única plataforma.',
    category: 'primeiros_passos',
    targetNavKey: 'dashboard',
    prerequisites: ['Acesso à plataforma pelo navegador (desktop ou celular).'],
    estimatedMinutes: 4,
    version: '2.0.0',
    status: 'publicado',
    lastUpdatedIso: '2026-12-22',
    relatedIds: ['02-cadastro-autenticacao', '04-interface-sidebar'],
    videoStatus: 'em_producao',
    videoDurationEstimate: '3 min 40 s',
    videoScript: {
      intro: 'Bem-vindo ao Laudo Fácil, da plataforma BaseTécnica. Neste primeiro vídeo você verá como o sistema organiza avaliações, vistorias e perícias com isolamento por organização e apoio de agentes especializados.',
      scenes: [
        {
          sceneNumber: 1,
          timecode: '00:00 – 00:45',
          visualCue: 'Tela inicial do Dashboard com cartões de resumo e menu lateral.',
          narration: 'O Laudo Fácil foi projetado para escritórios de engenharia e profissionais autônomos que trabalham com as normas ABNT NBR 14653 e NBR 13752.',
          subtitle: 'Plataforma técnica para avaliações, vistorias e perícias (NBR 14653 / NBR 13752).',
          highlightElement: 'Cabeçalho do Dashboard',
        },
        {
          sceneNumber: 2,
          timecode: '00:45 – 02:10',
          visualCue: 'Fluxo visual conectando Cliente → Imóvel → Trabalho técnico → Evidências → Laudo versionado.',
          narration: 'Tudo parte do dossiê do imóvel. Ao vincular um cliente, registrar vistorias, anexar documentos e conduzir a pesquisa de mercado, o sistema mantém rastreabilidade completa até o laudo emitido.',
          subtitle: 'Cliente → Imóvel → Trabalho → Evidências → Laudo versionado.',
          highlightElement: 'Cartões de fluxo no painel',
        },
        {
          sceneNumber: 3,
          timecode: '02:10 – 03:20',
          visualCue: 'Destaque do ícone da Central de Inteligência e do modo Campo mobile.',
          narration: 'Você também conta com agentes especializados na Central de Inteligência e modo campo PWA com suporte offline para vistorias externas.',
          subtitle: 'Agentes especializados e modo campo offline.',
          highlightElement: 'Atalho da Central de Inteligência',
        },
      ],
      conclusion: 'Na próxima aula, vamos aprender como criar sua conta ou entrar com segurança usando Google ou E-mail e senha.',
    },
    visualGuideSteps: [
      {
        stepNumber: 1,
        title: 'Visão geral do Dashboard',
        uiElements: ['Menu lateral esquerdo', 'Indicadores principais', 'Acesso rápido a novo trabalho'],
        action: 'Após entrar na plataforma, observe o painel inicial com o resumo de clientes, imóveis, trabalhos técnicos e pendências.',
        expectedResult: 'Identificar rapidamente onde estão os registros ativos da sua organização.',
        layout: 'sidebar',
        callout: 'Cada organização possui dados totalmente isolados (multi-tenant).',
      },
      {
        stepNumber: 2,
        title: 'Fluxo integrado de trabalho',
        uiElements: ['Imóveis', 'Clientes', 'Trabalhos técnicos', 'Central de Inteligência'],
        action: 'Organize o trabalho seguindo a sequência: cadastrar cliente, cadastrar imóvel, abrir avaliação ou vistoria, anexar evidências e emitir o laudo.',
        expectedResult: 'Todas as informações ficam vinculadas ao dossiê do imóvel e auditáveis.',
        layout: 'dossier',
      },
    ],
    notes: [
      'O sistema funciona tanto em computadores quanto em celulares (PWA).',
      'As responsabilidades técnicas e a assinatura profissional permanecem com o profissional habilitado (CREA/CAU).',
    ],
    troubleshooting: [
      {
        problem: 'Não encontro registros de outro escritório.',
        solution: 'Cada organização é isolada. Confirme se você entrou com a conta vinculada à organização correta.',
      },
    ],
  },
  {
    id: '02-cadastro-autenticacao',
    order: 2,
    courseId: FULL_COURSE_META.id,
    title: 'Cadastro e autenticação (Google e E-mail/Senha)',
    shortDescription: 'Crie sua conta, confirme seu e-mail, faça login com Google ou e-mail/senha e recupere sua senha.',
    objective: 'Dominar todas as formas de acesso seguro à plataforma e a verificação de e-mail obrigatória.',
    category: 'primeiros_passos',
    prerequisites: ['Conta Google ativa ou endereço de e-mail válido.'],
    estimatedMinutes: 5,
    version: '2.0.0',
    status: 'publicado',
    lastUpdatedIso: '2026-12-22',
    relatedIds: ['01-apresentacao-plataforma', '03-configuracao-inicial'],
    videoStatus: 'em_producao',
    videoDurationEstimate: '4 min 15 s',
    videoScript: {
      intro: 'Neste tutorial você aprenderá a acessar o Laudo Fácil usando sua conta Google ou cadastrando um e-mail e senha com confirmação de identidade.',
      scenes: [
        {
          sceneNumber: 1,
          timecode: '00:00 – 01:10',
          visualCue: 'Tela de login com formulário de e-mail/senha e botão Continuar com Google.',
          narration: 'Na tela de entrada, informe seu e-mail e senha ou clique em Continuar com Google para acessar diretamente.',
          subtitle: 'Duas modalidades: E-mail/Senha ou Continuar com Google.',
          highlightElement: 'Formulário Entrar na plataforma',
        },
        {
          sceneNumber: 2,
          timecode: '01:10 – 02:45',
          visualCue: 'Tela Criar conta com indicador de força da senha e aceite de termos.',
          narration: 'Ao criar uma conta com e-mail e senha, preencha nome completo, e-mail e uma senha com pelo menos 8 caracteres, maiúscula, minúscula e número. Depois aceite os Termos de Uso.',
          subtitle: 'Requisitos: 8+ caracteres, maiúscula, minúscula e número.',
          highlightElement: 'Medidor de força da senha',
        },
        {
          sceneNumber: 3,
          timecode: '02:45 – 04:05',
          visualCue: 'Tela Confirme seu e-mail com botões Já confirmei e Reenviar e-mail.',
          narration: 'Abra sua caixa de entrada, clique no link de confirmação e retorne ao sistema para clicar em Já confirmei meu e-mail. Só então os dados da organização serão liberados.',
          subtitle: 'Confirme o link no e-mail e clique em Já confirmei meu e-mail.',
          highlightElement: 'Botão Já confirmei meu e-mail',
        },
      ],
      conclusion: 'Com o e-mail verificado, o sistema direciona automaticamente você para o onboarding de primeiro acesso ou para sua organização.',
    },
    visualGuideSteps: [
      {
        stepNumber: 1,
        title: 'Escolher o método de acesso',
        uiElements: ['Campo E-mail', 'Campo Senha com ícone de visualizar', 'Botão Entrar', 'Botão Continuar com Google'],
        action: 'Para entrar rapidamente, clique em Continuar com Google. Para usar e-mail corporativo, digite suas credenciais e clique em Entrar.',
        expectedResult: 'Sessão iniciada com segurança e redirecionamento automático.',
        layout: 'auth',
      },
      {
        stepNumber: 2,
        title: 'Criar nova conta e validar força da senha',
        uiElements: ['Link Criar conta', 'Nome completo', 'Indicador de força', 'Checkbox de Termos'],
        action: 'Clique em "Não tem uma conta? Criar conta", preencha todos os campos obrigatórios, confirme a senha e aceite os termos.',
        expectedResult: 'Conta criada e envio automático do link de verificação para o e-mail informado.',
        layout: 'auth',
        callout: 'Nenhuma senha é armazenada no banco de dados de aplicação.',
      },
      {
        stepNumber: 3,
        title: 'Confirmar o e-mail e recuperar senha',
        uiElements: ['Botão Já confirmei meu e-mail', 'Botão Reenviar e-mail', 'Link Esqueci minha senha'],
        action: 'Após clicar no link recebido por e-mail, volte à aba do sistema e clique em "Já confirmei meu e-mail". Se esquecer a senha, use "Esqueci minha senha".',
        expectedResult: 'Acesso liberado às regras seguras do banco de dados e início do onboarding.',
        layout: 'auth',
      },
    ],
    notes: [
      'A verificação de e-mail é obrigatória para contas criadas por e-mail e senha.',
      'A recuperação de senha exibe sempre uma mensagem genérica para proteger a privacidade das contas.',
    ],
    troubleshooting: [
      {
        problem: 'Não recebi o e-mail de confirmação.',
        solution: 'Verifique a pasta de spam ou lixo eletrônico e aguarde o contador para clicar em Reenviar e-mail de verificação.',
      },
      {
        problem: 'O navegador bloqueou a janela do Google.',
        solution: 'Permita janelas pop-up para o endereço do sistema ou utilize o acesso por e-mail e senha.',
      },
    ],
  },
  {
    id: '03-configuracao-inicial',
    order: 3,
    courseId: FULL_COURSE_META.id,
    title: 'Configuração inicial da empresa e do usuário',
    shortDescription: 'Conclua as 7 etapas do onboarding com apoio da agente Clara Mendes (onboarding_guide).',
    objective: 'Criar sua organização com vínculo administrativo correto e registrar os primeiros cadastros operacionais.',
    category: 'empresa_usuarios',
    prerequisites: ['Conta autenticada e e-mail verificado.'],
    estimatedMinutes: 6,
    version: '2.0.0',
    status: 'publicado',
    lastUpdatedIso: '2026-12-22',
    relatedIds: ['02-cadastro-autenticacao', '05-cadastro-clientes'],
    videoStatus: 'em_producao',
    videoDurationEstimate: '5 min 10 s',
    videoScript: {
      intro: 'No primeiro acesso, o Laudo Fácil guia você por sete etapas práticas acompanhadas pela agente Clara Mendes.',
      scenes: [
        {
          sceneNumber: 1,
          timecode: '00:00 – 01:40',
          visualCue: 'Etapa 1 do onboarding com razão social, CNPJ, cidade e UF.',
          narration: 'Na primeira etapa você informa os dados da sua empresa ou atuação autônoma. Ao confirmar, o sistema cria a organização e registra você como administrador ativo.',
          subtitle: 'Criação atômica da organização e vínculo administrativo.',
          highlightElement: 'Formulário da organização',
        },
        {
          sceneNumber: 2,
          timecode: '01:40 – 03:40',
          visualCue: 'Painel lateral da Clara Mendes (Assistente de Cadastro e Implantação).',
          narration: 'Durante todo o processo, você pode pedir ajuda à Clara Mendes para saber quais campos são obrigatórios, validar dados ou tirar dúvidas sobre PF, PJ e vínculo de imóveis.',
          subtitle: 'Apoio contextual da agente onboarding_guide em todas as etapas.',
          highlightElement: 'Painel Clara Mendes',
        },
      ],
      conclusion: 'Você pode pausar e continuar depois sempre que precisar, sem perder o progresso salvo.',
    },
    visualGuideSteps: [
      {
        stepNumber: 1,
        title: 'Cadastrar a organização ou atuação autônoma',
        uiElements: ['Nome/Razão social', 'CNPJ (opcional)', 'Município e UF', 'Responsável técnico'],
        action: 'Preencha ao menos o nome do escritório ou sua atuação profissional e avance para salvar a organização.',
        expectedResult: 'Organização criada no Supabase PostgreSQL com seu usuário vinculado como proprietário (owner) ativo.',
        layout: 'onboarding',
      },
      {
        stepNumber: 2,
        title: 'Usar a agente de implantação e avançar nas 7 etapas',
        uiElements: ['Barra de progresso (7 etapas)', 'Painel Clara Mendes', 'Botão Pausar para o Dashboard'],
        action: 'Percorra as etapas de profissional, cliente, imóvel, trabalho inicial e revisão. Clique na Clara Mendes para validar consistência dos dados.',
        expectedResult: 'Ambiente pronto para uso real com os primeiros registros operacionais.',
        layout: 'onboarding',
      },
    ],
    notes: [
      'A criação da conta de autenticação é separada da criação da organização.',
      'O sistema evita criação duplicada da mesma organização em cliques repetidos.',
    ],
    troubleshooting: [
      {
        problem: 'Fechei a página no meio do onboarding.',
        solution: 'Ao entrar novamente, o sistema retoma a etapa pendente automaticamente com base nos dados já salvos.',
      },
    ],
  },
  {
    id: '04-interface-sidebar',
    order: 4,
    courseId: FULL_COURSE_META.id,
    title: 'Conhecendo a interface e o sidebar',
    shortDescription: 'Navegue com rapidez pelos módulos no desktop, no menu inferior mobile e alterne temas claro/escuro.',
    objective: 'Localizar cada módulo principal, entender a navegação do dossiê de imóvel e personalizar a leitura visual.',
    category: 'primeiros_passos',
    targetNavKey: 'dashboard',
    prerequisites: ['Organização ativa configurada.'],
    estimatedMinutes: 3,
    version: '2.0.0',
    status: 'publicado',
    lastUpdatedIso: '2026-12-22',
    relatedIds: ['01-apresentacao-plataforma', '16-configuracoes-administracao'],
    videoStatus: 'em_producao',
    videoDurationEstimate: '3 min 00 s',
    videoScript: {
      intro: 'Veja como o menu lateral esquerdo e a barra superior tornam o trabalho técnico mais claro e rápido.',
      scenes: [
        {
          sceneNumber: 1,
          timecode: '00:00 – 01:30',
          visualCue: 'Destaque item a item no sidebar desktop.',
          narration: 'No menu lateral você encontra Dashboard, Imóveis, Clientes, Trabalhos técnicos, Central de Inteligência, Tutoriais, Equipe e auditoria e Configurações.',
          subtitle: 'Acesso direto a todos os módulos pelo menu lateral.',
          highlightElement: 'Sidebar principal',
        },
        {
          sceneNumber: 2,
          timecode: '01:30 – 02:50',
          visualCue: 'Alternância entre tema claro e escuro e visão mobile.',
          narration: 'Use o seletor de tema para conforto em longas jornadas de laudo. No celular, o menu inferior dá acesso rápido a Painel, Imóveis, Documentos, Campo e Trabalhos.',
          subtitle: 'Tema claro/escuro e barra inferior responsiva no mobile.',
          highlightElement: 'Seletor de tema e menu mobile',
        },
      ],
      conclusion: 'Agora que você conhece a navegação, vamos cadastrar seu primeiro cliente.',
    },
    visualGuideSteps: [
      {
        stepNumber: 1,
        title: 'Estrutura do menu lateral (desktop)',
        uiElements: ['Dashboard', 'Imóveis (expansível com Dossiê)', 'Clientes', 'Trabalhos técnicos', 'Central de Inteligência', 'Tutoriais'],
        action: 'Clique em qualquer item para trocar de módulo. Ao abrir um imóvel, o submenu Dossiê aparece automaticamente sob Imóveis.',
        expectedResult: 'Transição imediata mantendo o contexto do trabalho aberto.',
        layout: 'sidebar',
      },
      {
        stepNumber: 2,
        title: 'Atalho global de Inteligência e tema',
        uiElements: ['Botão flutuante da Central de Inteligência', 'Seletor Claro / Escuro'],
        action: 'Use o ícone flutuante no canto inferior direito para abrir o chat colaborativo sem sair da tela atual.',
        expectedResult: 'Acesso contínuo aos agentes enquanto consulta imóveis ou laudos.',
        layout: 'sidebar',
      },
    ],
    notes: [
      'O tema escolhido é lembrado automaticamente no navegador.',
    ],
    troubleshooting: [
      {
        problem: 'Não vejo o menu lateral no celular.',
        solution: 'Em telas menores, a navegação principal fica fixada na barra inferior do aplicativo.',
      },
    ],
  },
  {
    id: '05-cadastro-clientes',
    order: 5,
    courseId: FULL_COURSE_META.id,
    title: 'Cadastro e gerenciamento de clientes',
    shortDescription: 'Registre pessoas físicas (PF) e jurídicas (PJ), contatos e vincule contratantes aos trabalhos.',
    objective: 'Manter uma base organizada de contratantes e proprietários com busca e histórico de trabalhos.',
    category: 'clientes_imoveis',
    targetNavKey: 'clients',
    prerequisites: ['Organização ativa.'],
    estimatedMinutes: 4,
    version: '2.0.0',
    status: 'publicado',
    lastUpdatedIso: '2026-12-22',
    relatedIds: ['06-cadastro-imoveis', '03-configuracao-inicial'],
    videoStatus: 'em_producao',
    videoDurationEstimate: '3 min 30 s',
    videoScript: {
      intro: 'Veja como cadastrar clientes pessoa física ou jurídica e vinculá-los a imóveis e avaliações.',
      scenes: [
        {
          sceneNumber: 1,
          timecode: '00:00 – 01:50',
          visualCue: 'Tela Clientes com botão Novo cliente e alternância PF/PJ.',
          narration: 'No módulo Clientes, clique em Novo cliente, escolha PF ou PJ e informe nome ou razão social, documento, e-mail, telefone e cidade.',
          subtitle: 'Suporte a PF e PJ com validação de campos.',
          highlightElement: 'Botão Novo cliente',
        },
      ],
      conclusion: 'Com o cliente registrado, fica simples associá-lo ao dossiê do imóvel.',
    },
    visualGuideSteps: [
      {
        stepNumber: 1,
        title: 'Abrir o módulo Clientes e criar registro',
        uiElements: ['Item Clientes no sidebar', 'Botão Novo cliente', 'Seletor PF / PJ'],
        action: 'Clique em Clientes → Novo cliente. Informe os dados principais do contratante e salve.',
        expectedResult: 'Cliente disponível para seleção em imóveis e trabalhos técnicos.',
        layout: 'list_form',
      },
      {
        stepNumber: 2,
        title: 'Diferenciar contratante e proprietário',
        uiElements: ['Lista de clientes', 'Campo Proprietário no cadastro do imóvel'],
        action: 'Se o banco ou advogado contrata o laudo de um imóvel de terceiro, cadastre o contratante em Clientes e informe o proprietário no imóvel.',
        expectedResult: 'Separação técnica fiel às exigências de laudos e perícias.',
        layout: 'list_form',
      },
    ],
    notes: [
      'Apenas o nome/razão social é obrigatório para iniciar o cadastro; demais campos podem ser completados depois.',
    ],
    troubleshooting: [
      {
        problem: 'Salvei um cliente pela Central de Inteligência e não apareceu na lista.',
        solution: 'O sistema sincroniza automaticamente pelo evento interno de dados; se estiver offline, aguarde a reconexão.',
      },
    ],
  },
  {
    id: '06-cadastro-imoveis',
    order: 6,
    courseId: FULL_COURSE_META.id,
    title: 'Cadastro e gerenciamento de imóveis',
    shortDescription: 'Crie imóveis urbanos e rurais e explore o dossiê completo com abas técnicas.',
    objective: 'Estruturar o cadastro do imóvel com localização, matrícula, características construtivas e vínculo documental.',
    category: 'clientes_imoveis',
    targetNavKey: 'properties',
    prerequisites: ['Organização ativa.'],
    estimatedMinutes: 5,
    version: '2.0.0',
    status: 'publicado',
    lastUpdatedIso: '2026-12-22',
    relatedIds: ['05-cadastro-clientes', '07-criacao-avaliacoes', '09-documentos-evidencias'],
    videoStatus: 'em_producao',
    videoDurationEstimate: '4 min 30 s',
    videoScript: {
      intro: 'O imóvel é o eixo central do Laudo Fácil. Veja como preencher seu dossiê completo.',
      scenes: [
        {
          sceneNumber: 1,
          timecode: '00:00 – 02:10',
          visualCue: 'Formulário de imóvel com categoria urbano/rural, endereço, matrícula e áreas.',
          narration: 'Em Imóveis, clique em Novo imóvel, defina se é urbano ou rural e preencha endereço, bairro, município, matrícula e dados construtivos conhecidos.',
          subtitle: 'Cadastro urbano e rural com matrícula e características físicas.',
          highlightElement: 'Formulário Novo imóvel',
        },
        {
          sceneNumber: 2,
          timecode: '02:10 – 04:15',
          visualCue: 'Dossiê aberto com abas Visão geral, Documentos, Evidências, Pesquisas e Histórico.',
          narration: 'Ao clicar no imóvel, o dossiê abre todas as informações relacionadas: trabalhos, documentos, fotos, pesquisas de mercado e linha do tempo.',
          subtitle: 'Dossiê centralizado com histórico e anexos.',
          highlightElement: 'Abas do Dossiê',
        },
      ],
      conclusion: 'Com o dossiê criado, você está pronto para iniciar avaliações e vistorias.',
    },
    visualGuideSteps: [
      {
        stepNumber: 1,
        title: 'Cadastrar imóvel urbano ou rural',
        uiElements: ['Botão Novo imóvel', 'Categoria Urbano/Rural', 'Endereço e Matrícula', 'Vínculo com Cliente'],
        action: 'Abra Imóveis → Novo imóvel, informe título identificador, localização, tipo de imóvel e vincule o cliente contratante se aplicável.',
        expectedResult: 'Imóvel gravado no banco com código único e pronto para receber dossiê.',
        layout: 'list_form',
      },
      {
        stepNumber: 2,
        title: 'Navegar pelo Dossiê do imóvel',
        uiElements: ['Submenu no sidebar', 'Visão geral', 'Documentos', 'Evidências', 'Histórico'],
        action: 'Clique sobre o imóvel na lista para expandir seu dossiê técnico completo.',
        expectedResult: 'Todos os arquivos, vistorias e avaliações do bem aparecem em um só lugar.',
        layout: 'dossier',
      },
    ],
    notes: [
      'Quanto mais completos o bairro, município e área privativa, melhores serão os insumos para a pesquisa de mercado.',
    ],
    troubleshooting: [
      {
        problem: 'Não consigo excluir um imóvel que já possui laudos.',
        solution: 'Para preservar a integridade histórica e auditoria, registros com histórico técnico são mantidos protegidos.',
      },
    ],
  },
  {
    id: '07-criacao-avaliacoes',
    order: 7,
    courseId: FULL_COURSE_META.id,
    title: 'Criação de avaliações',
    shortDescription: 'Abra um trabalho de avaliação imobiliária, defina finalidade, método NBR 14653 e responsável.',
    objective: 'Configurar corretamente uma avaliação vinculada ao cliente, imóvel e profissional habilitado.',
    category: 'avaliacoes',
    targetNavKey: 'jobs',
    prerequisites: ['Cliente e imóvel cadastrados.'],
    estimatedMinutes: 5,
    version: '2.0.0',
    status: 'publicado',
    lastUpdatedIso: '2026-12-22',
    relatedIds: ['06-cadastro-imoveis', '11-pesquisa-mercado', '13-geracao-laudos'],
    videoStatus: 'em_producao',
    videoDurationEstimate: '4 min 50 s',
    videoScript: {
      intro: 'Aprenda a criar uma avaliação imobiliária completa seguindo as etapas guiadas do sistema.',
      scenes: [
        {
          sceneNumber: 1,
          timecode: '00:00 – 02:20',
          visualCue: 'Assistente de criação de trabalho com seleção de modalidade Avaliação.',
          narration: 'Em Trabalhos técnicos, clique em Novo trabalho e selecione a modalidade Avaliação. Em seguida escolha o cliente, o imóvel e a finalidade da avaliação.',
          subtitle: 'Seleção de modalidade, cliente, imóvel e finalidade.',
          highlightElement: 'Wizard de criação de trabalho',
        },
        {
          sceneNumber: 2,
          timecode: '02:20 – 04:30',
          visualCue: 'Painel interno da avaliação com método, status e cálculo.',
          narration: 'Dentro do trabalho você define o método da NBR 14653, acompanha o andamento e acessa as abas de pesquisa, cálculo, evidências e laudo.',
          subtitle: 'Métodos NBR 14653 e acompanhamento integrado.',
          highlightElement: 'Detalhe do trabalho técnico',
        },
      ],
      conclusion: 'Na sequência veremos como registrar vistorias técnicas e usar o modo campo offline.',
    },
    visualGuideSteps: [
      {
        stepNumber: 1,
        title: 'Iniciar nova avaliação',
        uiElements: ['Trabalhos técnicos', 'Botão Novo trabalho', 'Modalidade: Avaliação'],
        action: 'Abra Trabalhos técnicos, acione o assistente de criação e escolha Avaliação.',
        expectedResult: 'Assistente abre com etapas guiadas para preenchimento.',
        layout: 'wizard',
      },
      {
        stepNumber: 2,
        title: 'Vincular imóvel, cliente e método',
        uiElements: ['Seleção de Imóvel', 'Seleção de Cliente', 'Profissional responsável', 'Finalidade'],
        action: 'Preencha os vínculos obrigatórios, defina a finalidade (compra e venda, garantia, judicial etc.) e confirme.',
        expectedResult: 'Trabalho criado com acesso às abas de cálculo, pesquisa, vistoria e laudo.',
        layout: 'wizard',
      },
    ],
    notes: [
      'A plataforma suporta 4 métodos previstos na NBR 14653.',
    ],
    troubleshooting: [
      {
        problem: 'O imóvel não aparece na lista ao criar a avaliação.',
        solution: 'Verifique se o imóvel foi salvo na organização ativa ou crie-o diretamente antes de abrir o trabalho.',
      },
    ],
  },
  {
    id: '08-criacao-vistorias',
    order: 8,
    courseId: FULL_COURSE_META.id,
    title: 'Criação de vistorias',
    shortDescription: 'Execute vistorias técnicas, registre constatações e utilize o modo Campo mobile offline.',
    objective: 'Registrar vistorias em campo mesmo sem internet e sincronizar automaticamente ao reconectar.',
    category: 'vistorias',
    targetNavKey: 'field',
    prerequisites: ['Imóvel cadastrado.'],
    estimatedMinutes: 5,
    version: '2.0.0',
    status: 'publicado',
    lastUpdatedIso: '2026-12-22',
    relatedIds: ['07-criacao-avaliacoes', '09-documentos-evidencias'],
    videoStatus: 'em_producao',
    videoDurationEstimate: '4 min 20 s',
    videoScript: {
      intro: 'Saiba como registrar vistorias no escritório ou direto do celular no modo Campo offline.',
      scenes: [
        {
          sceneNumber: 1,
          timecode: '00:00 – 02:00',
          visualCue: 'Criação de trabalho com modalidade Vistoria.',
          narration: 'Crie um trabalho técnico na modalidade Vistoria ou abra a aba de vistoria dentro de uma avaliação existente.',
          subtitle: 'Vistorias independentes ou vinculadas a uma avaliação.',
          highlightElement: 'Aba Vistoria',
        },
        {
          sceneNumber: 2,
          timecode: '02:00 – 04:05',
          visualCue: 'Modo Campo mobile com captura de foto e fila de sincronização offline.',
          narration: 'No celular, use o modo Campo para registrar fotos e constatações sem sinal de internet. Os itens ficam na fila local e sincronizam quando a rede voltar.',
          subtitle: 'Fila offline local com sincronização automática.',
          highlightElement: 'Modo Campo mobile',
        },
      ],
      conclusion: 'Registros de campo consistentes fortalecem o diagnóstico e evitam retrabalho no escritório.',
    },
    visualGuideSteps: [
      {
        stepNumber: 1,
        title: 'Abrir o modo Campo ou aba de vistoria',
        uiElements: ['Menu mobile Campo', 'Trabalhos → Vistoria'],
        action: 'Selecione o trabalho ou imóvel em campo e registre o estado de conservação, patologias e observações.',
        expectedResult: 'Constatações estruturadas vinculadas diretamente ao trabalho.',
        layout: 'field_mobile',
      },
      {
        stepNumber: 2,
        title: 'Sincronizar registros feitos offline',
        uiElements: ['Banner offline', 'Revisão de conflitos'],
        action: 'Ao retornar à conexão, aguarde o envio automático da fila local. Em caso de conflito, use a tela de revisão de conflitos.',
        expectedResult: 'Fotos e constatações gravadas de forma segura no servidor.',
        layout: 'field_mobile',
        callout: 'Os registros offline são preservados no dispositivo até a confirmação do envio.',
      },
    ],
    notes: [
      'Instale o aplicativo como PWA para facilitar o acesso durante vistorias externas.',
    ],
    troubleshooting: [
      {
        problem: 'Fiz registros sem internet e voltei para o Wi-Fi.',
        solution: 'Mantenha o aplicativo aberto por alguns instantes; o sincronizador processa a fila automaticamente ao detectar conexão.',
      },
    ],
  },
  {
    id: '09-documentos-evidencias',
    order: 9,
    courseId: FULL_COURSE_META.id,
    title: 'Documentos e evidências',
    shortDescription: 'Envie matrículas, plantas, fotos e certidões e vincule evidências usadas no laudo.',
    objective: 'Manter documentação técnica classificada, versionada e rastreável por imóvel.',
    category: 'documentos_evidencias',
    targetNavKey: 'documents',
    prerequisites: ['Imóvel cadastrado no sistema.'],
    estimatedMinutes: 4,
    version: '2.0.0',
    status: 'publicado',
    lastUpdatedIso: '2026-12-22',
    relatedIds: ['06-cadastro-imoveis', '13-geracao-laudos'],
    videoStatus: 'em_producao',
    videoDurationEstimate: '3 min 50 s',
    videoScript: {
      intro: 'Veja como organizar documentos e vincular evidências técnicas dentro do dossiê de cada imóvel.',
      scenes: [
        {
          sceneNumber: 1,
          timecode: '00:00 – 02:10',
          visualCue: 'Central de Documentos dentro do dossiê do imóvel.',
          narration: 'Na seção Documentos você pode anexar matrícula, IPTU, plantas e laudos anteriores. Cada arquivo fica associado ao imóvel e registrado com data e autor.',
          subtitle: 'Upload organizado com autoria e data.',
          highlightElement: 'Central de Documentos',
        },
      ],
      conclusion: 'Documentos bem classificados aceleram a emissão e a auditoria técnica.',
    },
    visualGuideSteps: [
      {
        stepNumber: 1,
        title: 'Enviar documento para o dossiê',
        uiElements: ['Aba Documentos do imóvel', 'Botão Adicionar documento', 'Categoria documental'],
        action: 'Abra o dossiê do imóvel → Documentos, selecione o arquivo e defina a categoria correta (ex.: matrícula, planta, certidão).',
        expectedResult: 'Documento indexado e visível para a equipe autorizada da organização.',
        layout: 'documents',
      },
      {
        stepNumber: 2,
        title: 'Vincular evidências ao trabalho',
        uiElements: ['Aba Evidências', 'Vínculo com avaliação/laudo'],
        action: 'Marque quais documentos e fotos efetivamente embasam a conclusão técnica do trabalho.',
        expectedResult: 'Rastreabilidade completa das fontes utilizadas no laudo emitido.',
        layout: 'documents',
      },
    ],
    notes: [
      'Evite enviar arquivos duplicados; utilize nomes objetivos para facilitar a busca.',
    ],
    troubleshooting: [
      {
        problem: 'O documento não aparece após o envio.',
        solution: 'Atualize a visualização da aba Documentos e confirme se você está dentro do imóvel correto.',
      },
    ],
  },
  {
    id: '10-inteligencia-artificial-agentes',
    order: 10,
    courseId: FULL_COURSE_META.id,
    title: 'Inteligência artificial e agentes especializados',
    shortDescription: 'Converse com os 38 agentes da Central de Inteligência para apoiar cadastros, análises e revisões.',
    objective: 'Aproveitar o chat colaborativo da Central de Inteligência para consultar dados, orientar cadastros e orquestrar tarefas.',
    category: 'inteligencia_artificial',
    targetNavKey: 'intelligence',
    prerequisites: ['Organização ativa e sessão autenticada.'],
    estimatedMinutes: 6,
    version: '2.0.0',
    status: 'publicado',
    lastUpdatedIso: '2026-12-22',
    relatedIds: ['03-configuracao-inicial', '11-pesquisa-mercado', '14-revisao-auditoria'],
    videoStatus: 'em_producao',
    videoDurationEstimate: '5 min 25 s',
    videoScript: {
      intro: 'Conheça a Central de Inteligência do Laudo Fácil, onde 38 agentes especializados em 8 departamentos trabalham junto com você.',
      scenes: [
        {
          sceneNumber: 1,
          timecode: '00:00 – 02:30',
          visualCue: 'Central de Inteligência aberta em tela cheia com lista de conversas e catálogo de agentes.',
          narration: 'Você pode abrir a Central pelo menu lateral ou pelo ícone flutuante em qualquer tela. Inicie uma conversa e acione o departamento desejado.',
          subtitle: '38 agentes especializados distribuídos em 8 departamentos.',
          highlightElement: 'Chat colaborativo',
        },
        {
          sceneNumber: 2,
          timecode: '02:30 – 05:00',
          visualCue: 'Exemplo de comando operacional pedindo cadastro ou consulta com confirmação humana.',
          narration: 'Os agentes respeitam seu nível de permissão (RBAC), registram auditoria e pedem confirmação humana em ações críticas antes de alterar dados da organização.',
          subtitle: 'Aprovação humana em ações críticas e respeito ao RBAC.',
          highlightElement: 'Cartão de confirmação de ação',
        },
      ],
      conclusion: 'Use a IA como copiloto técnico: a decisão e a responsabilidade profissional são sempre suas.',
    },
    visualGuideSteps: [
      {
        stepNumber: 1,
        title: 'Abrir conversa na Central de Inteligência',
        uiElements: ['Menu Central de Inteligência', 'Ícone flutuante', 'Campo de mensagem'],
        action: 'Clique em Central de Inteligência no menu lateral, escolha o contexto (organização, imóvel ou trabalho) e envie sua solicitação.',
        expectedResult: 'Resposta contextualizada com histórico salvo na organização.',
        layout: 'chat_ai',
      },
      {
        stepNumber: 2,
        title: 'Usar a Clara Mendes e aprovar ações',
        uiElements: ['Agente onboarding_guide', 'Confirmação de operação'],
        action: 'Para dúvidas de cadastro e implantação, acione a Clara Mendes. Antes de efetivar alterações sensíveis, revise o resumo exibido e confirme.',
        expectedResult: 'Operação executada com registro de auditoria e sincronização da interface.',
        layout: 'chat_ai',
      },
    ],
    notes: [
      'A Central de Inteligência nunca inventa valores de mercado ou aprova laudos sozinha.',
    ],
    troubleshooting: [
      {
        problem: 'A resposta indicou falta de permissão.',
        solution: 'Certifique-se de que seu papel na organização permite a operação solicitada.',
      },
    ],
  },
  {
    id: '11-pesquisa-mercado',
    order: 11,
    courseId: FULL_COURSE_META.id,
    title: 'Pesquisa de mercado e informações técnicas',
    shortDescription: 'Gerencie amostras comparativas, candidatos de mercado e fontes técnicas no dossiê.',
    objective: 'Reunir, filtrar e documentar dados comparativos para fundamentar avaliações imobiliárias.',
    category: 'pesquisas_analises',
    targetNavKey: 'jobs',
    prerequisites: ['Imóvel cadastrado com localização e avaliação aberta.'],
    estimatedMinutes: 5,
    version: '2.0.0',
    status: 'publicado',
    lastUpdatedIso: '2026-12-22',
    relatedIds: ['07-criacao-avaliacoes', '10-inteligencia-artificial-agentes'],
    videoStatus: 'em_producao',
    videoDurationEstimate: '4 min 40 s',
    videoScript: {
      intro: 'Aprenda a conduzir pesquisas de mercado organizadas e registrar a origem de cada amostra.',
      scenes: [
        {
          sceneNumber: 1,
          timecode: '00:00 – 02:20',
          visualCue: 'Painel de pesquisa de mercado com candidatos, filtros e status de validação.',
          narration: 'Na aba de pesquisa do trabalho ou do imóvel, você consulta os candidatos coletados, valida coerência de área e preço e decide quais amostras compõem o modelo.',
          subtitle: 'Triagem e validação técnica de amostras de mercado.',
          highlightElement: 'Tabela de amostras comparativas',
        },
      ],
      conclusion: 'Mantenha sempre links, datas de consulta e justificativas de saneamento das amostras.',
    },
    visualGuideSteps: [
      {
        stepNumber: 1,
        title: 'Revisar candidatos de mercado',
        uiElements: ['Aba Pesquisa de mercado', 'Critérios de localização', 'Status do candidato'],
        action: 'Abra o trabalho de avaliação → Pesquisa de mercado. Revise preço, área, padrão e endereço de cada item.',
        expectedResult: 'Apenas elementos comparáveis e verificados seguem para o cálculo.',
        layout: 'research',
      },
      {
        stepNumber: 2,
        title: 'Consolidar amostras no cálculo',
        uiElements: ['Seleção de amostras válidas', 'Aba Cálculo'],
        action: 'Aprove as amostras pertinentes e execute a conferência estatística na etapa de cálculo.',
        expectedResult: 'Rastreabilidade completa entre oferta pesquisada e valor final estimado.',
        layout: 'research',
      },
    ],
    notes: [
      'Amostras descartadas permanecem no histórico para eventual justificativa técnica.',
    ],
    troubleshooting: [
      {
        problem: 'Poucas amostras retornadas para o bairro.',
        solution: 'Amplie o raio de busca ou adicione manualmente elementos coletados diretamente em campo ou portais.',
      },
    ],
  },
  {
    id: '12-acompanhamento-trabalhos',
    order: 12,
    courseId: FULL_COURSE_META.id,
    title: 'Acompanhamento dos trabalhos',
    shortDescription: 'Gerencie prazos, status, responsáveis e filtros na lista de Trabalhos técnicos.',
    objective: 'Controlar o andamento operacional de avaliações, vistorias e perícias em paralelo.',
    category: 'avaliacoes',
    targetNavKey: 'jobs',
    prerequisites: ['Pelo menos um trabalho técnico cadastrado.'],
    estimatedMinutes: 3,
    version: '2.0.0',
    status: 'publicado',
    lastUpdatedIso: '2026-12-22',
    relatedIds: ['07-criacao-avaliacoes', '14-revisao-auditoria'],
    videoStatus: 'em_producao',
    videoDurationEstimate: '3 min 15 s',
    videoScript: {
      intro: 'Veja como acompanhar todos os trabalhos ativos da sua equipe sem perder prazos.',
      scenes: [
        {
          sceneNumber: 1,
          timecode: '00:00 – 01:45',
          visualCue: 'Lista de Trabalhos técnicos com filtros por status e modalidade.',
          narration: 'Use a tela Trabalhos técnicos para filtrar por modalidade, status ou cliente e abrir rapidamente o detalhe de cada demanda.',
          subtitle: 'Filtros por modalidade, status e responsável.',
          highlightElement: 'Barra de filtros de trabalhos',
        },
      ],
      conclusion: 'Atualize os status conforme cada etapa avança para manter o Dashboard confiável.',
    },
    visualGuideSteps: [
      {
        stepNumber: 1,
        title: 'Filtrar e localizar trabalhos',
        uiElements: ['Lista de trabalhos', 'Filtro por status', 'Busca por título/cliente'],
        action: 'Na tela Trabalhos técnicos, filtre para visualizar itens em elaboração, em revisão ou concluídos.',
        expectedResult: 'Visão clara de prioridades e gargalos do escritório.',
        layout: 'list_form',
      },
    ],
    notes: [
      'O Dashboard resume automaticamente as contagens atualizadas da lista de trabalhos.',
    ],
    troubleshooting: [
      {
        problem: 'Um trabalho antigo não aparece na lista inicial.',
        solution: 'Limpe os filtros ativos e verifique a busca por status concluído/arquivado.',
      },
    ],
  },
  {
    id: '13-geracao-laudos',
    order: 13,
    courseId: FULL_COURSE_META.id,
    title: 'Geração e organização de laudos',
    shortDescription: 'Selecione modelos nativos, monte a minuta do laudo e controle versões numeradas.',
    objective: 'Gerar rascunhos estruturados de laudos técnicos reaproveitando dados do dossiê.',
    category: 'laudos_relatorios',
    targetNavKey: 'jobs',
    prerequisites: ['Trabalho técnico criado com imóvel e evidências mínimas.'],
    estimatedMinutes: 5,
    version: '2.0.0',
    status: 'publicado',
    lastUpdatedIso: '2026-12-22',
    relatedIds: ['14-revisao-auditoria', '15-exportacao-entrega'],
    videoStatus: 'em_producao',
    videoDurationEstimate: '4 min 45 s',
    videoScript: {
      intro: 'Veja como transformar os dados cadastrados no dossiê em um laudo técnico estruturado e versionado.',
      scenes: [
        {
          sceneNumber: 1,
          timecode: '00:00 – 02:30',
          visualCue: 'Editor de laudo com seleção entre os 6 modelos nativos.',
          narration: 'Na aba Laudo do trabalho, escolha um dos modelos nativos e gere a minuta preenchida com dados do imóvel, cliente, responsável e metodologia.',
          subtitle: 'Modelos nativos conectados ao dossiê técnico.',
          highlightElement: 'Seletor de modelo de laudo',
        },
      ],
      conclusion: 'Antes de emitir, siga sempre para a etapa de revisão e auditoria de qualidade.',
    },
    visualGuideSteps: [
      {
        stepNumber: 1,
        title: 'Selecionar modelo e estruturar seções',
        uiElements: ['Aba Laudo', 'Modelos nativos (6 disponíveis)', 'Editor de seções'],
        action: 'Escolha o modelo adequado à finalidade do trabalho, revise cada seção gerada e complemente a fundamentação técnica.',
        expectedResult: 'Minuta pronta para revisão interna antes do travamento da versão.',
        layout: 'editor_report',
      },
      {
        stepNumber: 2,
        title: 'Emitir versão imutável ou retificar',
        uiElements: ['Status Rascunho / Emitido / Retificado', 'Histórico de versões'],
        action: 'Ao emitir, o sistema trava a versão v1 para garantir integridade. Correções posteriores geram versões retificadas sequenciais (v2, v3...).',
        expectedResult: 'Rastreabilidade total exigida em processos técnicos e judiciais.',
        layout: 'editor_report',
        callout: 'Versões emitidas nunca são sobrescritas.',
      },
    ],
    notes: [
      'Apenas perfis com permissão de revisor ou administrador podem emitir versões definitivas.',
    ],
    troubleshooting: [
      {
        problem: 'Botão de emissão está desabilitado.',
        solution: 'Verifique se os itens obrigatórios de prontidão do dossiê estão preenchidos e se seu papel permite emissão.',
      },
    ],
  },
  {
    id: '14-revisao-auditoria',
    order: 14,
    courseId: FULL_COURSE_META.id,
    title: 'Revisão, auditoria e qualidade',
    shortDescription: 'Confira checklist de prontidão, histórico imutável de ações e papéis da equipe.',
    objective: 'Garantir conformidade técnica, consistência de evidências e rastreabilidade antes da entrega.',
    category: 'laudos_relatorios',
    targetNavKey: 'team',
    prerequisites: ['Laudo em revisão ou equipe configurada.'],
    estimatedMinutes: 4,
    version: '2.0.0',
    status: 'publicado',
    lastUpdatedIso: '2026-12-22',
    relatedIds: ['13-geracao-laudos', '16-configuracoes-administracao'],
    videoStatus: 'em_producao',
    videoDurationEstimate: '3 min 45 s',
    videoScript: {
      intro: 'Veja como o Laudo Fácil mantém trilhas de auditoria imutáveis e suporta revisão por pares.',
      scenes: [
        {
          sceneNumber: 1,
          timecode: '00:00 – 02:15',
          visualCue: 'Tela Equipe e auditoria com lista de logs imutáveis.',
          narration: 'Cada criação, atualização, emissão de versão e alteração de membro gera um registro de auditoria imutável visível em Equipe e auditoria.',
          subtitle: 'Logs de auditoria não podem ser alterados ou apagados.',
          highlightElement: 'Tabela de auditoria',
        },
      ],
      conclusion: 'Use a auditoria para manter governança técnica consistente em todo o escritório.',
    },
    visualGuideSteps: [
      {
        stepNumber: 1,
        title: 'Conferir checklist de revisão do laudo',
        uiElements: ['Prontidão para emissão', 'Seções obrigatórias', 'Evidências vinculadas'],
        action: 'Verifique se dados do imóvel, método, cálculo, ART/RRT e anexos estão coerentes antes de aprovar a emissão.',
        expectedResult: 'Redução de erros formais e maior segurança técnica.',
        layout: 'editor_report',
      },
      {
        stepNumber: 2,
        title: 'Consultar trilha em Equipe e auditoria',
        uiElements: ['Menu Equipe e auditoria', 'Registros de eventos'],
        action: 'Abra Equipe e auditoria para acompanhar quem executou cada operação e em qual data/horário.',
        expectedResult: 'Histórico íntegro para conferência interna e compliance.',
        layout: 'settings',
      },
    ],
    notes: [
      'A trilha de auditoria é somente leitura por política de segurança.',
    ],
    troubleshooting: [
      {
        problem: 'Não consigo alterar o registro de auditoria.',
        solution: 'Esse comportamento é intencional: logs de auditoria são imutáveis para preservar a confiabilidade do sistema.',
      },
    ],
  },
  {
    id: '15-exportacao-entrega',
    order: 15,
    courseId: FULL_COURSE_META.id,
    title: 'Exportação e entrega dos documentos',
    shortDescription: 'Exporte laudos e dossiês em formato final pronto para protocolo, impressão ou envio ao cliente.',
    objective: 'Conferir o arquivo final exportado antes de enviar ao contratante ou órgão solicitante.',
    category: 'laudos_relatorios',
    targetNavKey: 'jobs',
    prerequisites: ['Laudo revisado ou emitido.'],
    estimatedMinutes: 3,
    version: '2.0.0',
    status: 'publicado',
    lastUpdatedIso: '2026-12-22',
    relatedIds: ['13-geracao-laudos', '14-revisao-auditoria'],
    videoStatus: 'em_producao',
    videoDurationEstimate: '3 min 10 s',
    videoScript: {
      intro: 'Aprenda a conferir e exportar o documento final com boa apresentação visual.',
      scenes: [
        {
          sceneNumber: 1,
          timecode: '00:00 – 01:50',
          visualCue: 'Ação de exportação/impressão na tela do laudo.',
          narration: 'Na tela do laudo, revise o cabeçalho, os números, a identificação da versão e utilize o botão de exportação para gerar o PDF pronto para entrega.',
          subtitle: 'Verifique versão, anexos e dados do responsável antes do envio.',
          highlightElement: 'Botão Exportar PDF',
        },
      ],
      conclusion: 'Guarde sempre a versão correspondente no dossiê do imóvel para futuras consultas.',
    },
    visualGuideSteps: [
      {
        stepNumber: 1,
        title: 'Conferir dados finais e exportar',
        uiElements: ['Número da versão', 'Responsável técnico e registro', 'Ação Exportar / Imprimir'],
        action: 'Confirme título, endereço, data-base, valor concluído e anexos; em seguida acione a exportação em PDF.',
        expectedResult: 'Arquivo final pronto para assinatura digital externa e envio ao cliente.',
        layout: 'editor_report',
      },
    ],
    notes: [
      'A assinatura qualificada (ex.: ICP-Brasil) deve ser aplicada sobre o PDF final emitido quando exigida pelo contratante.',
    ],
    troubleshooting: [
      {
        problem: 'O navegador abriu a impressão sem margens.',
        solution: 'Ajuste o destino para Salvar como PDF com margens padrão e escala 100%.',
      },
    ],
  },
  {
    id: '16-configuracoes-administracao',
    order: 16,
    courseId: FULL_COURSE_META.id,
    title: 'Configurações e administração',
    shortDescription: 'Gerencie dados da organização, modelos de laudo, profissionais, papéis RBAC e dados de demonstração.',
    objective: 'Administrar o escritório com segurança, definindo permissões corretas e padrões operacionais.',
    category: 'administracao',
    targetNavKey: 'settings',
    prerequisites: ['Papel de administrador na organização.'],
    estimatedMinutes: 5,
    version: '2.0.0',
    status: 'publicado',
    lastUpdatedIso: '2026-12-22',
    relatedIds: ['03-configuracao-inicial', '14-revisao-auditoria'],
    videoStatus: 'em_producao',
    videoDurationEstimate: '4 min 30 s',
    videoScript: {
      intro: 'Para encerrar o curso completo, veja como administrar sua organização com segurança e governança.',
      scenes: [
        {
          sceneNumber: 1,
          timecode: '00:00 – 02:30',
          visualCue: 'Tela Configurações com dados da empresa, modelos e controles administrativos.',
          narration: 'Em Configurações você atualiza razão social, CNPJ, endereço e responsável técnico padrão, além de consultar os modelos disponíveis.',
          subtitle: 'Dados cadastrais da organização e padrões de laudo.',
          highlightElement: 'Formulário de Configurações',
        },
        {
          sceneNumber: 2,
          timecode: '02:30 – 04:15',
          visualCue: 'Gestão de membros em Equipe e auditoria com papéis RBAC.',
          narration: 'Use Equipe e auditoria para gerenciar papéis: admin, profissional, avaliador, perito, revisor e colaborador. O sistema impede remover o último administrador ativo.',
          subtitle: 'Governança RBAC com proteção contra bloqueio administrativo.',
          highlightElement: 'Controle de papéis',
        },
      ],
      conclusion: 'Parabéns por concluir o guia completo do Laudo Fácil! Você pode retornar a qualquer aula sempre que precisar.',
    },
    visualGuideSteps: [
      {
        stepNumber: 1,
        title: 'Atualizar dados da organização',
        uiElements: ['Menu Configurações', 'Dados da empresa', 'Responsável técnico padrão'],
        action: 'Edite os campos necessários e salve. As alterações ficam registradas na trilha de auditoria.',
        expectedResult: 'Novos laudos e documentos já refletem os dados atualizados.',
        layout: 'settings',
      },
      {
        stepNumber: 2,
        title: 'Gerenciar papéis e equipe',
        uiElements: ['Menu Equipe e auditoria', 'Papel do membro', 'Status ativo/suspenso'],
        action: 'Defina o papel mínimo necessário para cada integrante da equipe conforme sua função.',
        expectedResult: 'Acesso seguro e aderente às responsabilidades de cada profissional.',
        layout: 'settings',
      },
    ],
    notes: [
      'Dados de demonstração podem ser carregados ou removidos somente quando explicitamente acionados pelo administrador.',
    ],
    troubleshooting: [
      {
        problem: 'O sistema impediu alterar meu próprio papel de admin.',
        solution: 'Para evitar perda de acesso administrativo, pelo menos um administrador ativo deve permanecer na organização.',
      },
    ],
  },
];

export function getTutorialById(id: string): TutorialItem | undefined {
  return TUTORIALS_CATALOG.find((item) => item.id === id);
}

export function getCategoryMeta(categoryId: TutorialCategoryId): TutorialCategoryMeta | undefined {
  return TUTORIAL_CATEGORIES.find((c) => c.id === categoryId);
}

export function getTotalCourseMinutes(): number {
  return TUTORIALS_CATALOG.reduce((sum, item) => sum + item.estimatedMinutes, 0);
}

export function filterTutorials(
  query: string,
  category: TutorialCategoryId | 'todos',
): TutorialItem[] {
  const normalized = query.trim().toLowerCase();
  return TUTORIALS_CATALOG.filter((item) => {
    if (category !== 'todos' && item.category !== category) return false;
    if (!normalized) return true;
    const haystack = [
      item.title,
      item.shortDescription,
      item.objective,
      item.notes.join(' '),
      item.visualGuideSteps.map((s) => `${s.title} ${s.action}`).join(' '),
      item.videoScript.intro,
      item.videoScript.scenes.map((s) => s.narration).join(' '),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalized);
  });
}

export function computeCourseProgress(completedIds: string[]): {
  completedCount: number;
  totalCount: number;
  percent: number;
  nextTutorialId: string | null;
} {
  const validSet = new Set(completedIds);
  const completedCount = TUTORIALS_CATALOG.filter((t) => validSet.has(t.id)).length;
  const totalCount = TUTORIALS_CATALOG.length;
  const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const next = TUTORIALS_CATALOG.find((t) => !validSet.has(t.id));
  return {
    completedCount,
    totalCount,
    percent,
    nextTutorialId: next ? next.id : TUTORIALS_CATALOG[0]?.id ?? null,
  };
}
