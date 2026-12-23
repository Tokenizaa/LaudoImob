import {
  ArrowRight,
  BookOpen,
  Briefcase,
  Building2,
  Camera,
  FileText,
  FolderOpen,
  GraduationCap,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { getAgentIdentity } from '../agents/identities';
import { getAgentPortrait } from '../agents/portraits';
import { DEMO_IMAGE_CATALOG } from '../data/demoImageCatalog';
import { PUBLIC_GUIDES } from '../data/publicGuides';
import {
  FULL_COURSE_META,
  getTotalCourseMinutes,
  TUTORIAL_CATEGORIES,
  TUTORIALS_CATALOG,
} from '../data/tutorialsCatalog';
import { getGuidePublicPath, getTutorialPublicPath, navigateToPath, PUBLIC_STATIC_PATHS } from '../lib/publicRoutes';
import { PublicShell } from './public/PublicShell';

interface LandingPageViewProps {
  isAuthenticated: boolean;
  onNavigate?: (path: string) => void;
}

const FEATURED_AGENT_IDS = [
  'chief_of_staff',
  'technical_director',
  'valuation_engineering_lead',
  'inspection_lead',
] as const;

const FEATURED_AGENTS = FEATURED_AGENT_IDS.map((id) => {
  const identity = getAgentIdentity(id);
  return {
    id,
    name: identity.name,
    role: identity.roleTitle,
    image: getAgentPortrait(id) ?? '',
    focus: identity.shortBio,
  };
});

const WORKFLOW_STEPS = [
  {
    number: '01',
    title: 'Configuração da organização',
    description:
      'Entre com Google ou e-mail e senha verificados, conclua as 7 etapas do onboarding guiado e configure sua equipe com papéis de acesso.',
  },
  {
    number: '02',
    title: 'Clientes e dossiê do imóvel',
    description:
      'Cadastre contratantes (PF ou PJ) separados dos proprietários e centralize matrícula, localização, áreas e histórico no dossiê único do imóvel.',
  },
  {
    number: '03',
    title: 'Vistoria em campo (inclusive offline)',
    description:
      'Registre constatações, severidade e fotografias pelo modo Campo PWA. Sem sinal, os itens ficam na fila local e sincronizam ao reconectar.',
  },
  {
    number: '04',
    title: 'Pesquisa de mercado e cálculo',
    description:
      'Reúna elementos comparativos com fonte e data, faça o saneamento documentado e mantenha a memória de cálculo reproduzível.',
  },
  {
    number: '05',
    title: 'Minuta revisável e auditoria',
    description:
      'Monte o laudo a partir dos 6 modelos nativos, revise pendências com a equipe e preserve trilha imutável de alterações por versão.',
  },
  {
    number: '06',
    title: 'Exportação PDF e pacote ZIP',
    description:
      'Emita versões numeradas e exporte o laudo técnico ou o dossiê consolidado com anexos organizados em pastas prontas para entrega.',
  },
];

const PLATFORM_MODULES = [
  {
    icon: Building2,
    title: 'Imóveis e dossiê completo',
    description: 'Cadastro urbano e rural com abas de identificação, caracterização, documentação, evidências, pesquisas, vistorias, avaliações e histórico.',
  },
  {
    icon: Users,
    title: 'Clientes PF e PJ',
    description: 'Gestão de contratantes desvinculada da titularidade registral do bem, facilitando atendimentos a bancos, advogados e empresas.',
  },
  {
    icon: Briefcase,
    title: 'Trabalhos técnicos',
    description: 'Acompanhamento de avaliações, vistorias e perícias com status, prazos, filtros e responsável técnico designado.',
  },
  {
    icon: Camera,
    title: 'Modo Campo PWA offline',
    description: 'Interface adaptada para celular com fila local de sincronização e revisão de conflitos antes de sobrescrever registros.',
  },
  {
    icon: FolderOpen,
    title: 'Gestão documental e evidências',
    description: 'Armazenamento estruturado de matrículas, plantas, certidões e registros fotográficos com controle de origem e categoria.',
  },
  {
    icon: FileText,
    title: 'Laudos nativos versionados',
    description: '6 modelos nativos integrados ao dossiê, geração real de PDF, travamento de versão emitida e suporte a retificações sequenciais.',
  },
  {
    icon: ShieldCheck,
    title: 'Equipe, RBAC e auditoria',
    description: 'Nove papéis de acesso (owner, admin, gestor, profissional, avaliador, perito, revisor, colaborador e consulta) com isolamento multiempresa via PostgreSQL RLS.',
  },
  {
    icon: GraduationCap,
    title: 'Central pública de tutoriais',
    description: 'Curso completo com 16 aulas, guias ilustrados, roteiros de vídeo, PDFs para download e busca por assunto sem exigir login.',
  },
];

export function LandingPageView({
  isAuthenticated,
  onNavigate = navigateToPath,
}: LandingPageViewProps) {
  const totalMinutes = getTotalCourseMinutes();

  return (
    <PublicShell isAuthenticated={isAuthenticated} activeSection="home" onNavigate={onNavigate}>
      {/* 1. HERO — Single dominant focal split */}
      <section className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-[14px] font-medium text-[var(--accent-primary-fg)]">
                Avaliações, vistorias e perícias em um único ambiente técnico
              </p>
              <h1 className="font-display text-[clamp(2.1rem,3.8vw,3.35rem)] font-bold tracking-tight leading-[1.1] text-[var(--text-primary)]">
                Organize cada dossiê do primeiro cadastro até o laudo versionado.
              </h1>
              <p className="text-[16px] sm:text-[17px] text-[var(--text-secondary)] leading-relaxed max-w-xl">
                O Laudo Fácil reúne clientes, imóveis, vistorias em campo offline, pesquisa de mercado, documentação e agentes especializados para escritórios de engenharia e profissionais autônomos.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href={isAuthenticated ? PUBLIC_STATIC_PATHS.app : PUBLIC_STATIC_PATHS.register}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(isAuthenticated ? PUBLIC_STATIC_PATHS.app : PUBLIC_STATIC_PATHS.register);
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent-primary)] px-6 py-3 text-[15px] font-semibold text-white hover:bg-[var(--accent-primary-hover)] transition-colors whitespace-nowrap shrink-0 min-h-11"
                >
                  {isAuthenticated ? 'Ir para a área operacional' : 'Criar minha conta'}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
                <a
                  href={PUBLIC_STATIC_PATHS.login}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(PUBLIC_STATIC_PATHS.login);
                  }}
                  className="inline-flex items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-3 text-[15px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors whitespace-nowrap shrink-0 min-h-11"
                >
                  Entrar na plataforma
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-[14px] font-medium text-[var(--text-secondary)]">
                <a
                  href={PUBLIC_STATIC_PATHS.tutorials}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(PUBLIC_STATIC_PATHS.tutorials);
                  }}
                  className="inline-flex items-center gap-1.5 text-[var(--accent-primary-fg)] hover:underline underline-offset-4"
                >
                  <GraduationCap className="h-4 w-4" aria-hidden="true" />
                  Conhecer os tutoriais
                </a>
                <a
                  href={PUBLIC_STATIC_PATHS.docs}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(PUBLIC_STATIC_PATHS.docs);
                  }}
                  className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline underline-offset-4"
                >
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                  Consultar documentação
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[280px] sm:min-h-[360px] rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]">
                <img
                  src="/src/assets/images/hero_engineering_studio_1797737137403.jpg"
                  alt="Escritório técnico de engenharia de avaliações e perícias"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent p-5 sm:p-6">
                  <p className="text-[13px] text-slate-200">
                    Imagem ilustrativa · Ambiente de demonstração do Laudo Fácil
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Factual structural specifications strip (only real implemented counts) */}
          <div className="mt-12 pt-8 border-t border-[var(--border-subtle)] grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <p className="font-display text-[28px] font-bold text-[var(--text-primary)] tabular-nums leading-none">
                6
              </p>
              <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
                Modelos nativos de laudo
              </p>
            </div>
            <div>
              <p className="font-display text-[28px] font-bold text-[var(--text-primary)] tabular-nums leading-none">
                4
              </p>
              <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
                Métodos de referência NBR 14653
              </p>
            </div>
            <div>
              <p className="font-display text-[28px] font-bold text-[var(--text-primary)] tabular-nums leading-none">
                38
              </p>
              <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
                Agentes em 8 departamentos
              </p>
            </div>
            <div>
              <p className="font-display text-[28px] font-bold text-[var(--text-primary)] tabular-nums leading-none">
                16
              </p>
              <p className="mt-2 text-[14px] text-[var(--text-secondary)]">
                Tutoriais públicos com PDF
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. CONHEÇA A PLATAFORMA — Asymmetric editorial bento */}
      <section id="plataforma" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 space-y-10">
        <div className="max-w-2xl space-y-3">
          <p className="text-[14px] font-medium text-[var(--accent-primary-fg)]">Conheça a plataforma</p>
          <h2 className="font-display text-[clamp(1.65rem,2.6vw,2.25rem)] font-bold tracking-tight">
            Para quem trabalha com precisão técnica e documentação auditável
          </h2>
          <p className="text-[16px] text-[var(--text-secondary)] leading-relaxed">
            Desenvolvido para engenheiros avaliadores, arquitetos, peritos e escritórios técnicos que precisam substituir planilhas soltas, pastas duplicadas e minutas sem histórico de versão.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden flex flex-col">
            <div className="aspect-[16/9] bg-[var(--bg-surface-subtle)] overflow-hidden">
              <img
                src="/src/assets/images/property_urban_demo_1797737135782.jpg"
                alt="Fachada ilustrativa de edifício residencial para demonstração de dossiê imobiliário"
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 space-y-2.5 flex-1">
              <p className="text-[13px] text-[var(--text-muted)]">
                Dossiê centralizado · Urbano e rural
              </p>
              <h3 className="font-display text-[20px] font-semibold">
                Um único dossiê técnico para cada imóvel
              </h3>
              <p className="text-[15px] text-[var(--text-secondary)] leading-relaxed">
                Cada bem concentra matrícula, características construtivas, clientes vinculados, pesquisas comparativas, vistorias realizadas, documentos anexos e laudos emitidos ao longo do tempo — sem misturar registros entre imóveis ou organizações.
              </p>
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-1 gap-6">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden flex flex-col">
              <div className="aspect-[16/9] bg-[var(--bg-surface-subtle)] overflow-hidden">
                <img
                  src="/src/assets/images/demo_living_room_1797948430761.jpg"
                  alt="Sala residencial ilustrativa do acervo permanente de demonstração"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5 space-y-2">
                <p className="text-[13px] text-[var(--text-muted)]">
                  Acervo de demonstração · {DEMO_IMAGE_CATALOG.length} imagens técnicas
                </p>
                <h3 className="font-display text-[18px] font-semibold">
                  Testes guiados com dados e imagens ilustrativas
                </h3>
                <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed">
                  Experimente o onboarding completo sem risco de poluir dados reais: o cenário fictício usa tarja permanente de demonstração em todos os PDFs gerados.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-2.5">
              <p className="text-[13px] text-[var(--text-muted)]">
                Controle de acesso · Multiempresa
              </p>
              <h3 className="font-display text-[18px] font-semibold">
                Isolamento rigoroso por organização
              </h3>
              <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed">
                Cada escritório possui ambiente próprio protegido por Supabase Auth, verificação de e-mail, permissões por papel (RBAC), políticas PostgreSQL RLS e trilha de auditoria somente leitura.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. COMO FUNCIONA — 6-step numbered editorial journey */}
      <section
        id="como-funciona"
        className="border-y border-[var(--border-subtle)] bg-[var(--bg-surface)] py-16 sm:py-20"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-2xl space-y-3">
            <p className="text-[14px] font-medium text-[var(--accent-primary-fg)]">Como funciona</p>
            <h2 className="font-display text-[clamp(1.65rem,2.6vw,2.25rem)] font-bold tracking-tight">
              Do primeiro acesso à entrega do laudo
            </h2>
            <p className="text-[16px] text-[var(--text-secondary)] leading-relaxed">
              Um fluxo sequencial que reduz retrabalho e mantém a ligação entre dados coletados, evidências fotográficas e conclusões técnicas.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-10">
            {WORKFLOW_STEPS.map((item) => (
              <div
                key={item.number}
                className="pt-5 border-t border-[var(--border-subtle)] space-y-2.5"
              >
                <p className="font-mono text-[13px] font-semibold text-[var(--accent-primary-fg)] tabular-nums">
                  Etapa {item.number}
                </p>
                <h3 className="font-display text-[18px] font-semibold text-[var(--text-primary)]">
                  {item.title}
                </h3>
                <p className="text-[15px] text-[var(--text-secondary)] leading-relaxed">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. INTELIGÊNCIA ARTIFICIAL — Honest role of agents */}
      <section id="inteligencia" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 space-y-10">
        <div className="grid lg:grid-cols-12 gap-8 items-end">
          <div className="lg:col-span-7 space-y-3">
            <p className="text-[14px] font-medium text-[var(--accent-primary-fg)]">
              Inteligência artificial revisável
            </p>
            <h2 className="font-display text-[clamp(1.65rem,2.6vw,2.25rem)] font-bold tracking-tight">
              38 agentes especializados que apoiam o trabalho sem substituir o profissional
            </h2>
            <p className="text-[16px] text-[var(--text-secondary)] leading-relaxed">
              A Central de Inteligência opera em chat colaborativo contextualizado na sua organização, com aprovação humana em ações críticas e respeito ao seu papel RBAC. Nenhum agente inventa amostras de mercado, emite laudos sozinho ou assume responsabilidade técnica.
            </p>
          </div>
          <div className="lg:col-span-5 lg:text-right text-[14px] text-[var(--text-secondary)] space-y-1">
            <p className="font-semibold text-[var(--text-primary)]">
              Inclui a agente Clara Mendes (onboarding_guide)
            </p>
            <p>
              Acompanha as 7 etapas do primeiro acesso orientando campos obrigatórios, vínculos PF/PJ e organização documental.
            </p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {FEATURED_AGENTS.map((agent) => (
            <div
              key={agent.name}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden flex flex-col"
            >
              <div className="aspect-square bg-[var(--bg-surface-subtle)] overflow-hidden">
                <img
                  src={agent.image}
                  alt={`Retrato ilustrativo do agente ${agent.name} — ${agent.role}`}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top"
                />
              </div>
              <div className="p-4 space-y-1.5 flex-1">
                <p className="font-display text-[16px] font-semibold text-[var(--text-primary)]">
                  {agent.name}
                </p>
                <p className="text-[13px] font-medium text-[var(--accent-primary-fg)]">
                  {agent.role}
                </p>
                <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed pt-1">
                  {agent.focus}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 5. RECURSOS E FUNCIONALIDADES */}
      <section
        id="funcionalidades"
        className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-16 sm:py-20"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-2xl space-y-3">
            <p className="text-[14px] font-medium text-[var(--accent-primary-fg)]">
              Recursos e funcionalidades
            </p>
            <h2 className="font-display text-[clamp(1.65rem,2.6vw,2.25rem)] font-bold tracking-tight">
              Módulos integrados para a rotina de engenharia e avaliação
            </h2>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {PLATFORM_MODULES.map((mod) => {
              const Icon = mod.icon;
              return (
                <div
                  key={mod.title}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-5 space-y-3"
                >
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--accent-primary-soft)] text-[var(--accent-primary-fg)]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">
                    {mod.title}
                  </h3>
                  <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed">
                    {mod.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. DOCUMENTAÇÃO E APRENDIZADO */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 space-y-10">
        <div className="grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-4">
            <p className="text-[14px] font-medium text-[var(--accent-primary-fg)]">
              Documentação e aprendizado aberto
            </p>
            <h2 className="font-display text-[clamp(1.65rem,2.6vw,2.25rem)] font-bold tracking-tight">
              Aprenda a usar a plataforma antes mesmo de criar sua conta
            </h2>
            <p className="text-[15px] text-[var(--text-secondary)] leading-relaxed">
              {FULL_COURSE_META.description}
            </p>
            <p className="text-[14px] text-[var(--text-muted)]">
              {TUTORIALS_CATALOG.length} aulas · {TUTORIAL_CATEGORIES.length} categorias · {PUBLIC_GUIDES.length} guias técnicos · ~{totalMinutes} min de leitura · PDFs gratuitos para download
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <a
                href={PUBLIC_STATIC_PATHS.docs}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(PUBLIC_STATIC_PATHS.docs);
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-[var(--accent-primary-hover)] transition-colors whitespace-nowrap shrink-0"
              >
                Abrir central de documentação
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href={PUBLIC_STATIC_PATHS.tutorials}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(PUBLIC_STATIC_PATHS.tutorials);
                }}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-2.5 text-[14px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors whitespace-nowrap shrink-0"
              >
                Ver todos os tutoriais
              </a>
            </div>
          </div>

          <div className="lg:col-span-7 grid sm:grid-cols-2 gap-4">
            {PUBLIC_GUIDES.map((guide) => (
              <a
                key={guide.slug}
                href={getGuidePublicPath(guide.slug)}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(getGuidePublicPath(guide.slug));
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-2 hover:border-[var(--border-strong)] transition-colors flex flex-col justify-between"
              >
                <div className="space-y-1.5">
                  <p className="text-[13px] text-[var(--text-muted)]">
                    {guide.categoryLabel} · {guide.estimatedMinutes} min
                  </p>
                  <h3 className="font-display text-[17px] font-semibold text-[var(--text-primary)]">
                    {guide.title}
                  </h3>
                  <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed">
                    {guide.shortDescription}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 pt-2 text-[14px] font-medium text-[var(--accent-primary-fg)]">
                  Ler guia
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </a>
            ))}
          </div>
        </div>

        {/* Direct preview links to first lessons */}
        <div className="border-t border-[var(--border-subtle)] pt-8 grid sm:grid-cols-3 gap-4">
          {TUTORIALS_CATALOG.slice(0, 3).map((tut) => (
            <a
              key={tut.id}
              href={getTutorialPublicPath(tut.id)}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(getTutorialPublicPath(tut.id));
              }}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 hover:border-[var(--border-strong)] transition-colors space-y-1"
            >
              <p className="text-[13px] font-medium text-[var(--accent-primary-fg)] tabular-nums">
                Aula {String(tut.order).padStart(2, '0')} · {tut.estimatedMinutes} min
              </p>
              <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                {tut.title}
              </p>
            </a>
          ))}
        </div>
      </section>

      {/* 7. CHAMADA PARA AÇÃO FINAL */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-6">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <h2 className="font-display text-[clamp(1.5rem,2.4vw,2rem)] font-bold tracking-tight">
              Comece a organizar suas avaliações, vistorias e perícias hoje
            </h2>
            <p className="text-[15px] text-[var(--text-secondary)] leading-relaxed">
              Crie sua conta com Google ou e-mail e senha, configure sua organização em 7 etapas e teste o fluxo completo com dados e imagens de demonstração identificados.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <a
              href={isAuthenticated ? PUBLIC_STATIC_PATHS.app : PUBLIC_STATIC_PATHS.register}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(isAuthenticated ? PUBLIC_STATIC_PATHS.app : PUBLIC_STATIC_PATHS.register);
              }}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent-primary)] px-6 py-3 text-[15px] font-semibold text-white hover:bg-[var(--accent-primary-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              {isAuthenticated ? 'Acessar painel' : 'Criar minha conta'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <a
              href={PUBLIC_STATIC_PATHS.login}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(PUBLIC_STATIC_PATHS.login);
              }}
              className="inline-flex items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-3 text-[15px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              Entrar na plataforma
            </a>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
