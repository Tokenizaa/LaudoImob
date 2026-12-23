import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Clock,
  Download,
  FileText,
  GraduationCap,
  Search,
  Share2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  filterPublicGuides,
  getPublicGuideBySlug,
  PUBLIC_GUIDES,
} from '../data/publicGuides';
import {
  filterTutorials,
  FULL_COURSE_META,
  getCategoryMeta,
  getTotalCourseMinutes,
  getTutorialById,
  TUTORIAL_CATEGORIES,
  TUTORIALS_CATALOG,
} from '../data/tutorialsCatalog';
import {
  getGuidePublicPath,
  getTutorialPublicPath,
  navigateToPath,
  PUBLIC_STATIC_PATHS,
} from '../lib/publicRoutes';
import { downloadTutorialPdf } from '../lib/tutorialPdfGenerator';
import { PublicShell } from './public/PublicShell';
import { Card, Input } from './ui/DesignSystem';

interface PublicDocsCenterViewProps {
  isAuthenticated: boolean;
  onNavigate?: (path: string) => void;
}

export function PublicDocsCenterView({
  isAuthenticated,
  onNavigate = navigateToPath,
}: PublicDocsCenterViewProps) {
  const [query, setQuery] = useState('');
  const totalMinutes = useMemo(() => getTotalCourseMinutes(), []);

  const matchedGuides = useMemo(() => filterPublicGuides(query), [query]);
  const matchedTutorials = useMemo(() => filterTutorials(query, 'todos'), [query]);

  return (
    <PublicShell isAuthenticated={isAuthenticated} activeSection="docs" onNavigate={onNavigate}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-12">
        {/* Header + Global Docs Search */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[var(--border-subtle)] pb-8">
          <div className="space-y-3 max-w-2xl">
            <p className="text-[14px] font-medium text-[var(--accent-primary-fg)]">
              Acesso público · Sem necessidade de login
            </p>
            <h1 className="font-display text-[clamp(1.85rem,3vw,2.65rem)] font-bold tracking-tight">
              Central de Documentação do Laudo Fácil
            </h1>
            <p className="text-[16px] text-[var(--text-secondary)] leading-relaxed">
              Consulte o curso completo sequencial, guias práticos por módulo, PDFs para download e roteiros organizados. Todos os materiais compartilham a mesma base oficial da plataforma.
            </p>
          </div>

          <div className="relative w-full lg:w-96 shrink-0">
            <Search
              className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar guia, tutorial ou funcionalidade..."
              aria-label="Buscar na documentação"
              className="pl-9"
            />
          </div>
        </div>

        {/* Highlight Course Card */}
        {!query && (
          <Card className="p-6 sm:p-8">
            <div className="grid lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-8 space-y-3">
                <p className="text-[13px] font-medium text-[var(--accent-primary-fg)]">
                  Curso completo · {TUTORIALS_CATALOG.length} aulas · ~{totalMinutes} min · Versão {FULL_COURSE_META.version}
                </p>
                <h2 className="font-display text-[22px] sm:text-[26px] font-bold tracking-tight">
                  {FULL_COURSE_META.title}
                </h2>
                <p className="text-[15px] text-[var(--text-secondary)] leading-relaxed max-w-2xl">
                  {FULL_COURSE_META.description}
                </p>
              </div>
              <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-2.5 lg:items-end">
                <a
                  href={getTutorialPublicPath(TUTORIALS_CATALOG[0].id)}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(getTutorialPublicPath(TUTORIALS_CATALOG[0].id));
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent-primary)] px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-[var(--accent-primary-hover)] transition-colors w-full sm:w-auto lg:w-full"
                >
                  <GraduationCap className="h-4 w-4" aria-hidden="true" />
                  Começar pela Aula 01
                </a>
                <a
                  href={PUBLIC_STATIC_PATHS.tutorials}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(PUBLIC_STATIC_PATHS.tutorials);
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-2.5 text-[14px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors w-full sm:w-auto lg:w-full"
                >
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                  Abrir biblioteca completa
                </a>
              </div>
            </div>
          </Card>
        )}

        {/* Technical Guides Section */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-[22px] font-bold tracking-tight">
              Guias práticos e arquiteturais ({matchedGuides.length})
            </h2>
            <p className="text-[14px] text-[var(--text-muted)]">
              Links diretos e compartilháveis
            </p>
          </div>

          {matchedGuides.length === 0 ? (
            <p className="text-[15px] text-[var(--text-secondary)]">
              Nenhum guia encontrado para “{query}”.
            </p>
          ) : (
            <div className="grid md:grid-cols-2 gap-5">
              {matchedGuides.map((guide) => (
                <a
                  key={guide.slug}
                  href={getGuidePublicPath(guide.slug)}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(getGuidePublicPath(guide.slug));
                  }}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden hover:border-[var(--border-strong)] transition-colors flex flex-col"
                >
                  {guide.heroImagePath && (
                    <div className="aspect-[16/7] bg-[var(--bg-surface-subtle)] overflow-hidden">
                      <img
                        src={guide.heroImagePath}
                        alt={`Imagem ilustrativa do guia ${guide.title}`}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="p-5 space-y-2 flex-1 flex flex-col justify-between">
                    <div className="space-y-1.5">
                      <p className="text-[13px] text-[var(--text-muted)]">
                        {guide.categoryLabel} · {guide.estimatedMinutes} min ·{' '}
                        {guide.status === 'atualizado' ? 'Atualizado' : 'Desatualizado'}
                      </p>
                      <h3 className="font-display text-[18px] font-semibold text-[var(--text-primary)]">
                        {guide.title}
                      </h3>
                      <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed">
                        {guide.shortDescription}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 pt-3 text-[14px] font-medium text-[var(--accent-primary-fg)]">
                      Ler guia completo
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </a>
              ))}
            </div>
          )}
        </section>

        {/* Categories overview */}
        {!query && (
          <section className="space-y-5">
            <h2 className="font-display text-[22px] font-bold tracking-tight">
              Categorias da biblioteca ({TUTORIAL_CATEGORIES.length})
            </h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {TUTORIAL_CATEGORIES.map((cat) => {
                const count = TUTORIALS_CATALOG.filter((t) => t.category === cat.id).length;
                return (
                  <a
                    key={cat.id}
                    href={PUBLIC_STATIC_PATHS.tutorials}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(PUBLIC_STATIC_PATHS.tutorials);
                    }}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 hover:border-[var(--border-strong)] transition-colors space-y-1"
                  >
                    <p className="font-semibold text-[15px] text-[var(--text-primary)]">
                      {cat.label}
                    </p>
                    <p className="text-[13px] text-[var(--text-muted)] tabular-nums">
                      {count} {count === 1 ? 'aula' : 'aulas'}
                    </p>
                    <p className="text-[13px] text-[var(--text-secondary)] leading-snug">
                      {cat.description}
                    </p>
                  </a>
                );
              })}
            </div>
          </section>
        )}

        {/* Tutorials list (direct links + PDF download) */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-[22px] font-bold tracking-tight">
              Tutoriais e PDFs gratuitos ({matchedTutorials.length})
            </h2>
            <a
              href={PUBLIC_STATIC_PATHS.tutorials}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(PUBLIC_STATIC_PATHS.tutorials);
              }}
              className="text-[14px] font-medium text-[var(--accent-primary-fg)] hover:underline"
            >
              Ver com filtros por categoria
            </a>
          </div>

          {matchedTutorials.length === 0 ? (
            <p className="text-[15px] text-[var(--text-secondary)]">
              Nenhum tutorial encontrado para “{query}”.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
              {matchedTutorials.map((tut) => {
                const cat = getCategoryMeta(tut.category);
                return (
                  <div
                    key={tut.id}
                    className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[var(--bg-surface-hover)] transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <p className="text-[13px] text-[var(--text-muted)] tabular-nums">
                        Aula {String(tut.order).padStart(2, '0')} · {cat?.label} · {tut.estimatedMinutes} min ·{' '}
                        {tut.status === 'publicado' ? 'Atualizado' : 'Desatualizado'}
                      </p>
                      <a
                        href={getTutorialPublicPath(tut.id)}
                        onClick={(e) => {
                          e.preventDefault();
                          onNavigate(getTutorialPublicPath(tut.id));
                        }}
                        className="font-display text-[16px] font-semibold text-[var(--text-primary)] hover:text-[var(--accent-primary-fg)]"
                      >
                        {tut.title}
                      </a>
                      <p className="text-[14px] text-[var(--text-secondary)]">
                        {tut.shortDescription}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={getTutorialPublicPath(tut.id)}
                        onClick={(e) => {
                          e.preventDefault();
                          onNavigate(getTutorialPublicPath(tut.id));
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] whitespace-nowrap"
                      >
                        <FileText className="h-4 w-4" aria-hidden="true" />
                        Abrir aula
                      </a>
                      <button
                        type="button"
                        onClick={() => downloadTutorialPdf(tut)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-[13px] font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer whitespace-nowrap"
                        aria-label={`Baixar PDF de ${tut.title}`}
                      >
                        <Download className="h-4 w-4" aria-hidden="true" />
                        PDF
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </PublicShell>
  );
}

interface PublicGuideDetailViewProps {
  slug: string;
  isAuthenticated: boolean;
  onNavigate?: (path: string) => void;
}

export function PublicGuideDetailView({
  slug,
  isAuthenticated,
  onNavigate = navigateToPath,
}: PublicGuideDetailViewProps) {
  const guide = getPublicGuideBySlug(slug);
  const [copied, setCopied] = useState(false);

  const handleCopyShareLink = async () => {
    if (typeof window === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  if (!guide) {
    return (
      <PublicShell isAuthenticated={isAuthenticated} activeSection="docs" onNavigate={onNavigate}>
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center space-y-5">
          <h1 className="font-display text-[28px] font-bold">Guia não encontrado</h1>
          <p className="text-[15px] text-[var(--text-secondary)]">
            Não localizamos o guia solicitado. Consulte os materiais disponíveis na central de documentação.
          </p>
          <a
            href={PUBLIC_STATIC_PATHS.docs}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(PUBLIC_STATIC_PATHS.docs);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-5 py-2.5 text-[14px] font-semibold text-white"
          >
            Voltar à documentação
          </a>
        </div>
      </PublicShell>
    );
  }

  const relatedTutorials = guide.relatedTutorialIds
    .map((id) => getTutorialById(id))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return (
    <PublicShell isAuthenticated={isAuthenticated} activeSection="docs" onNavigate={onNavigate}>
      <article className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <a
            href={PUBLIC_STATIC_PATHS.docs}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(PUBLIC_STATIC_PATHS.docs);
            }}
            className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Central de Documentação
          </a>
          <button
            type="button"
            onClick={() => void handleCopyShareLink()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
          >
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            {copied ? 'Link copiado' : 'Copiar link'}
          </button>
        </div>

        <header className="space-y-4">
          <p className="text-[14px] text-[var(--text-muted)]">
            {guide.categoryLabel} · <Clock className="inline h-3.5 w-3.5 -mt-0.5 mr-1" aria-hidden="true" />
            {guide.estimatedMinutes} min · Versão {guide.version} ·{' '}
            {guide.status === 'atualizado' ? 'Atualizado' : 'Desatualizado'} em {guide.lastUpdatedIso}
          </p>
          <h1 className="font-display text-[clamp(1.85rem,3vw,2.5rem)] font-bold tracking-tight">
            {guide.title}
          </h1>
          <p className="text-[17px] text-[var(--text-secondary)] leading-relaxed">
            {guide.shortDescription}
          </p>
        </header>

        {guide.heroImagePath && (
          <figure className="rounded-xl border border-[var(--border-subtle)] overflow-hidden bg-[var(--bg-surface-subtle)]">
            <img
              src={guide.heroImagePath}
              alt={`Ilustração técnica para ${guide.title}`}
              referrerPolicy="no-referrer"
              className="w-full aspect-[16/9] object-cover"
            />
            <figcaption className="px-4 py-2 text-[13px] text-[var(--text-muted)] bg-[var(--bg-surface)] border-t border-[var(--border-subtle)]">
              Imagem ilustrativa — material de demonstração do Laudo Fácil
            </figcaption>
          </figure>
        )}

        <div className="space-y-8 pt-2">
          {guide.sections.map((section) => (
            <section key={section.heading} className="space-y-3">
              <h2 className="font-display text-[22px] font-bold tracking-tight">
                {section.heading}
              </h2>
              {section.paragraphs.map((p) => (
                <p key={p} className="text-[16px] text-[var(--text-secondary)] leading-relaxed">
                  {p}
                </p>
              ))}
              {section.bullets && (
                <ul className="list-disc pl-6 space-y-2 text-[15px] text-[var(--text-secondary)] leading-relaxed">
                  {section.bullets.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>

        {relatedTutorials.length > 0 && (
          <section className="pt-8 border-t border-[var(--border-subtle)] space-y-4">
            <h2 className="font-display text-[19px] font-semibold">
              Tutoriais relacionados
            </h2>
            <div className="grid sm:grid-cols-2 gap-3">
              {relatedTutorials.map((tut) => (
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
        )}

        <div className="pt-6 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <a
            href={PUBLIC_STATIC_PATHS.tutorials}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(PUBLIC_STATIC_PATHS.tutorials);
            }}
            className="text-[14px] font-medium text-[var(--accent-primary-fg)] hover:underline"
          >
            Ver todos os {TUTORIALS_CATALOG.length} tutoriais
          </a>
          <a
            href={isAuthenticated ? PUBLIC_STATIC_PATHS.app : PUBLIC_STATIC_PATHS.register}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(isAuthenticated ? PUBLIC_STATIC_PATHS.app : PUBLIC_STATIC_PATHS.register);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-[var(--accent-primary-hover)]"
          >
            {isAuthenticated ? 'Acessar painel' : 'Criar minha conta'}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </article>
    </PublicShell>
  );
}

export function NotFoundPublicView({
  path,
  isAuthenticated,
  onNavigate = navigateToPath,
}: {
  path: string;
  isAuthenticated: boolean;
  onNavigate?: (path: string) => void;
}) {
  return (
    <PublicShell isAuthenticated={isAuthenticated} onNavigate={onNavigate}>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center space-y-5">
        <p className="font-mono text-[14px] font-semibold text-[var(--accent-primary-fg)]">404</p>
        <h1 className="font-display text-[32px] font-bold tracking-tight">Página não encontrada</h1>
        <p className="text-[15px] text-[var(--text-secondary)]">
          O endereço <span className="font-mono">{path}</span> não corresponde a uma página pública disponível no Laudo Fácil.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <a
            href={PUBLIC_STATIC_PATHS.home}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(PUBLIC_STATIC_PATHS.home);
            }}
            className="inline-flex items-center rounded-lg bg-[var(--accent-primary)] px-5 py-2.5 text-[14px] font-semibold text-white"
          >
            Voltar ao início
          </a>
          <a
            href={PUBLIC_STATIC_PATHS.docs}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(PUBLIC_STATIC_PATHS.docs);
            }}
            className="inline-flex items-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-2.5 text-[14px] font-medium text-[var(--text-primary)]"
          >
            Consultar documentação
          </a>
        </div>
      </div>
    </PublicShell>
  );
}

export const PUBLIC_GUIDES_COUNT = PUBLIC_GUIDES.length;
