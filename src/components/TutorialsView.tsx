import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  Layers,
  PlayCircle,
  Search,
  Share2,
  Video,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  computeCourseProgress,
  filterTutorials,
  FULL_COURSE_META,
  getCategoryMeta,
  getTotalCourseMinutes,
  getTutorialById,
  TUTORIAL_CATEGORIES,
  TUTORIALS_CATALOG,
  type TutorialCategoryId,
  type TutorialItem,
} from '../data/tutorialsCatalog';
import {
  downloadTutorialPdf,
  generateTutorialPdfBlob,
  type GeneratedTutorialPdf,
} from '../lib/tutorialPdfGenerator';
import {
  applyToggleCompleted,
  EMPTY_TUTORIAL_PROGRESS,
  loadTutorialProgress,
  saveTutorialProgress,
  type TutorialProgressRecord,
} from '../lib/tutorialProgressService';
import type { Organization } from '../types/domain';
import { TutorialStepDiagram } from './tutorials/TutorialStepDiagram';
import { AlertBanner, Button, Card, Input } from './ui/DesignSystem';

type TutorialDetailTab = 'guia_visual' | 'video_roteiro' | 'pdf';

const GUEST_TUTORIAL_PROGRESS_KEY = 'laudo_facil_guest_tutorials_v1';

function loadGuestTutorialProgress(): TutorialProgressRecord {
  if (typeof localStorage === 'undefined') return EMPTY_TUTORIAL_PROGRESS;
  try {
    const raw = localStorage.getItem(GUEST_TUTORIAL_PROGRESS_KEY);
    if (!raw) return EMPTY_TUTORIAL_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<TutorialProgressRecord>;
    return {
      completedIds: Array.isArray(parsed.completedIds) ? parsed.completedIds : [],
      lastTutorialId: typeof parsed.lastTutorialId === 'string' ? parsed.lastTutorialId : undefined,
      updatedAtIso: typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : new Date().toISOString(),
    };
  } catch {
    return EMPTY_TUTORIAL_PROGRESS;
  }
}

function saveGuestTutorialProgress(record: TutorialProgressRecord): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(GUEST_TUTORIAL_PROGRESS_KEY, JSON.stringify(record));
  } catch {
    // ignore storage errors
  }
}

interface TutorialsViewProps {
  mode?: 'authenticated' | 'public';
  org?: Organization;
  userId?: string;
  initialTutorialId?: string | null;
  initialCategory?: TutorialCategoryId | null;
  onSelectCategory?: (category: TutorialCategoryId | null) => void;
  onSelectTutorialRoute?: (tutorialId: string | null) => void;
  onNavigateToSection?: (
    navKey: NonNullable<TutorialItem['targetNavKey']>,
  ) => void;
  onBackToDocs?: () => void;
}

export function TutorialsView({
  mode = 'authenticated',
  org,
  userId,
  initialTutorialId = null,
  initialCategory = null,
  onSelectCategory,
  onSelectTutorialRoute,
  onNavigateToSection,
  onBackToDocs,
}: TutorialsViewProps) {
  const isPublic = mode === 'public' || !org || !userId;
  const [progress, setProgress] = useState<TutorialProgressRecord>(EMPTY_TUTORIAL_PROGRESS);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<TutorialCategoryId | 'todos'>(initialCategory ?? 'todos');
  const [activeTutorialId, setActiveTutorialId] = useState<string | null>(initialTutorialId);
  const [detailTab, setDetailTab] = useState<TutorialDetailTab>('guia_visual');
  const [pdfPreview, setPdfPreview] = useState<GeneratedTutorialPdf | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    setActiveTutorialId(initialTutorialId ?? null);
  }, [initialTutorialId]);

  useEffect(() => {
    setSelectedCategory(initialCategory ?? 'todos');
  }, [initialCategory]);

  useEffect(() => {
    if (isPublic) {
      setProgress(loadGuestTutorialProgress());
      return;
    }
    let active = true;
    void loadTutorialProgress(userId!, org!.id).then((loaded) => {
      if (active) setProgress(loaded);
    });
    return () => {
      active = false;
    };
  }, [isPublic, userId, org?.id]);

  // Revoke previous PDF object URL to avoid memory leaks
  useEffect(() => {
    return () => {
      if (pdfPreview?.url) {
        URL.revokeObjectURL(pdfPreview.url);
      }
    };
  }, [pdfPreview]);

  const activeTutorial = useMemo(
    () => (activeTutorialId ? getTutorialById(activeTutorialId) ?? null : null),
    [activeTutorialId],
  );

  // Generate real PDF preview when opening the PDF tab
  useEffect(() => {
    if (!activeTutorial || detailTab !== 'pdf') return;
    setGeneratingPdf(true);
    setPdfError(null);
    try {
      const generated = generateTutorialPdfBlob(activeTutorial);
      setPdfPreview((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return generated;
      });
    } catch (err) {
      console.error('Erro ao gerar PDF do tutorial:', err);
      setPdfError('Não foi possível gerar a prévia do PDF neste navegador. Tente o download direto.');
    } finally {
      setGeneratingPdf(false);
    }
  }, [activeTutorial, detailTab]);

  const courseProgress = useMemo(
    () => computeCourseProgress(progress.completedIds),
    [progress.completedIds],
  );

  const totalMinutes = useMemo(() => getTotalCourseMinutes(), []);

  const filteredTutorials = useMemo(
    () => filterTutorials(searchQuery, selectedCategory),
    [searchQuery, selectedCategory],
  );

  const persistProgress = (nextProgress: TutorialProgressRecord) => {
    setProgress(nextProgress);
    if (isPublic) {
      saveGuestTutorialProgress(nextProgress);
    } else {
      void saveTutorialProgress(userId!, org!.id, nextProgress);
    }
  };

  const openTutorial = (tutorialId: string, initialTab: TutorialDetailTab = 'guia_visual') => {
    setActiveTutorialId(tutorialId);
    setDetailTab(initialTab);
    setPdfError(null);
    onSelectTutorialRoute?.(tutorialId);
    const nextProgress: TutorialProgressRecord = {
      ...progress,
      lastTutorialId: tutorialId,
      updatedAtIso: new Date().toISOString(),
    };
    persistProgress(nextProgress);
  };

  const handleCloseTutorial = () => {
    setActiveTutorialId(null);
    onSelectTutorialRoute?.(null);
  };

  const handleCopyShareLink = async (tutorialId: string) => {
    if (typeof window === 'undefined' || !navigator.clipboard) return;
    const shareUrl = `${window.location.origin}/documentacao/tutoriais/${encodeURIComponent(tutorialId)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleToggleCompleted = (tutorialId: string) => {
    const updated = applyToggleCompleted(progress, tutorialId);
    persistProgress(updated);
  };

  const handleDownloadPdf = (tutorial: TutorialItem) => {
    setPdfError(null);
    try {
      downloadTutorialPdf(tutorial);
    } catch (err) {
      console.error('Erro ao baixar PDF do tutorial:', err);
      setPdfError('Não foi possível baixar o arquivo PDF. Tente novamente.');
    }
  };

  const resumeTutorialId =
    progress.lastTutorialId && getTutorialById(progress.lastTutorialId)
      ? progress.lastTutorialId
      : courseProgress.nextTutorialId;

  // --- Detail View ---
  if (activeTutorial) {
    const currentIndex = TUTORIALS_CATALOG.findIndex((t) => t.id === activeTutorial.id);
    const prevTutorial = currentIndex > 0 ? TUTORIALS_CATALOG[currentIndex - 1] : null;
    const nextTutorial =
      currentIndex >= 0 && currentIndex < TUTORIALS_CATALOG.length - 1
        ? TUTORIALS_CATALOG[currentIndex + 1]
        : null;
    const isCompleted = progress.completedIds.includes(activeTutorial.id);
    const categoryMeta = getCategoryMeta(activeTutorial.category);
    const courseLessons = TUTORIALS_CATALOG.filter((item) => item.category === activeTutorial.category);
    const courseCompletedCount = courseLessons.filter((item) => progress.completedIds.includes(item.id)).length;
    const relatedItems = activeTutorial.relatedIds
      .map((id) => getTutorialById(id))
      .filter((x): x is TutorialItem => Boolean(x));

    return (
      <div className="space-y-6">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleCloseTutorial}
            className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Voltar à Central de Tutoriais
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleCopyShareLink(activeTutorial.id)}
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
              {copiedLink ? 'Link copiado' : 'Compartilhar link'}
            </Button>
            {!isPublic && activeTutorial.targetNavKey && onNavigateToSection && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onNavigateToSection(activeTutorial.targetNavKey!)}
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                Abrir módulo no app
              </Button>
            )}
            <Button
              variant={isCompleted ? 'secondary' : 'primary'}
              size="sm"
              onClick={() => handleToggleCompleted(activeTutorial.id)}
            >
              {isCompleted ? (
                <CheckCircle2 className="h-4 w-4 text-[var(--status-success-fg)]" aria-hidden="true" />
              ) : (
                <Circle className="h-4 w-4" aria-hidden="true" />
              )}
              {isCompleted ? 'Concluído' : 'Marcar como concluído'}
            </Button>
          </div>
        </div>

        <div className="grid xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-8 min-w-0 space-y-5">
        {/* Tutorial header card */}
        <Card className="p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <span className="font-semibold uppercase tracking-[0.06em] text-[var(--accent-primary-fg)]">
              Aula {String(activeTutorial.order).padStart(2, '0')} de {TUTORIALS_CATALOG.length}
            </span>
            <span className="text-[var(--text-muted)]">·</span>
            <span className="text-[var(--text-secondary)] font-medium">
              {categoryMeta?.label}
            </span>
            <span className="text-[var(--text-muted)]">·</span>
            <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {activeTutorial.estimatedMinutes} min
            </span>
            <span className="text-[var(--text-muted)]">·</span>
            <span className="text-[var(--text-muted)]">
              v{activeTutorial.version} · {activeTutorial.lastUpdatedIso}
            </span>
            <span
              className={`ml-auto rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                activeTutorial.status === 'publicado'
                  ? 'bg-[var(--status-success-bg)] text-[var(--status-success-fg)]'
                  : 'bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]'
              }`}
            >
              {activeTutorial.status === 'publicado' ? 'Atualizado' : 'Potencialmente desatualizado'}
            </span>
          </div>

          <div>
            <h1 className="font-display text-[24px] sm:text-[28px] font-bold text-[var(--text-primary)] tracking-tight">
              {activeTutorial.title}
            </h1>
            <p className="mt-2 text-[15px] text-[var(--text-secondary)] leading-relaxed max-w-3xl">
              {activeTutorial.objective}
            </p>
          </div>

          {/* 3-format tabs on the same page */}
          <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-4" role="tablist">
            {[
              { key: 'guia_visual' as const, label: 'Guia visual ilustrado', icon: Layers },
              {
                key: 'video_roteiro' as const,
                label:
                  activeTutorial.videoStatus === 'disponivel'
                    ? 'Vídeo explicativo'
                    : 'Vídeo (em produção) / Roteiro',
                icon: Video,
              },
              { key: 'pdf' as const, label: 'PDF para leitura e download', icon: FileText },
            ].map((tab) => {
              const Icon = tab.icon;
              const selected = detailTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setDetailTab(tab.key)}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-[14px] font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </Card>

        {/* Format content */}
        {detailTab === 'guia_visual' && (
          <div className="space-y-5">
            {activeTutorial.prerequisites.length > 0 && (
              <Card className="p-5">
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)] mb-2">
                  Pré-requisitos
                </h2>
                <ul className="list-disc list-inside space-y-1 text-[14px] text-[var(--text-secondary)]">
                  {activeTutorial.prerequisites.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </Card>
            )}

            <div className="space-y-4">
              {activeTutorial.visualGuideSteps.map((step) => (
                <Card key={step.stepNumber} className="p-5 sm:p-6">
                  <div className="grid lg:grid-cols-12 gap-5 items-start">
                    <div className="lg:col-span-7 space-y-3">
                      <div className="flex items-center gap-2.5">
                        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-primary)] text-white text-[13px] font-bold tabular-nums">
                          {step.stepNumber}
                        </span>
                        <h3 className="font-display text-[18px] font-semibold text-[var(--text-primary)]">
                          {step.title}
                        </h3>
                      </div>

                      <div className="text-[13px] text-[var(--text-muted)]">
                        <strong className="font-semibold text-[var(--text-secondary)]">
                          Elementos na tela:
                        </strong>{' '}
                        {step.uiElements.join(' · ')}
                      </div>

                      <p className="text-[15px] text-[var(--text-primary)] leading-relaxed">
                        <strong>Ação:</strong> {step.action}
                      </p>

                      <p className="text-[14px] text-[var(--status-success-fg)] leading-relaxed font-medium">
                        Resultado esperado: {step.expectedResult}
                      </p>

                      {step.callout && (
                        <AlertBanner tone="info">{step.callout}</AlertBanner>
                      )}
                    </div>

                    <div className="lg:col-span-5">
                      <TutorialStepDiagram
                        layout={step.layout}
                        stepNumber={step.stepNumber}
                        highlightLabels={step.uiElements}
                      />
                    </div>
                  </div>
                </Card>
              ))}
            </div>

            {/* Notes & Troubleshooting */}
            <div className="grid md:grid-cols-2 gap-4">
              <Card className="p-5 space-y-2.5">
                <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Observações importantes
                </h3>
                <ul className="space-y-2 text-[14px] text-[var(--text-secondary)] leading-relaxed">
                  {activeTutorial.notes.map((note) => (
                    <li key={note} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)] shrink-0" />
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
              </Card>

              <Card className="p-5 space-y-3">
                <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Problemas comuns e soluções
                </h3>
                <div className="space-y-3">
                  {activeTutorial.troubleshooting.map((item) => (
                    <div
                      key={item.problem}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 text-[13px] space-y-1"
                    >
                      <p className="font-semibold text-[var(--status-warning-fg)] flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {item.problem}
                      </p>
                      <p className="text-[var(--text-secondary)] leading-relaxed">
                        {item.solution}
                      </p>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </div>
        )}

        {detailTab === 'video_roteiro' && (
          <Card className="p-6 space-y-5">
            <AlertBanner tone="warning">
              <strong>Vídeo em produção:</strong> o arquivo de vídeo narrado ({activeTutorial.videoDurationEstimate}) ainda não foi renderizado neste ambiente. Enquanto isso, você pode acompanhar o roteiro completo de narração, legendas e destaques cena a cena abaixo, além do guia visual e do PDF real para download.
            </AlertBanner>

            <div className="space-y-2">
              <h2 className="font-display text-[18px] font-semibold text-[var(--text-primary)]">
                Introdução da narração
              </h2>
              <p className="text-[15px] text-[var(--text-secondary)] leading-relaxed">
                {activeTutorial.videoScript.intro}
              </p>
            </div>

            <div className="space-y-3">
              <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Storyboard e roteiro cena a cena
              </h3>
              <div className="space-y-3">
                {activeTutorial.videoScript.scenes.map((scene) => (
                  <div
                    key={scene.sceneNumber}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                      <span className="font-semibold text-[var(--accent-primary-fg)]">
                        Cena {scene.sceneNumber} · {scene.timecode}
                      </span>
                      <span className="text-[var(--text-muted)]">
                        Destaque: {scene.highlightElement}
                      </span>
                    </div>
                    <p className="text-[13px] text-[var(--text-muted)]">
                      <strong>Visual:</strong> {scene.visualCue}
                    </p>
                    <p className="text-[15px] text-[var(--text-primary)] leading-relaxed">
                      <strong>Narração:</strong> {scene.narration}
                    </p>
                    <p className="rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2.5 py-1.5 text-[13px] text-[var(--text-secondary)]">
                      <strong>Legenda:</strong> “{scene.subtitle}”
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-4 space-y-1.5">
              <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">Conclusão</h3>
              <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed">
                {activeTutorial.videoScript.conclusion}
              </p>
            </div>
          </Card>
        )}

        {detailTab === 'pdf' && (
          <Card className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-[18px] font-semibold text-[var(--text-primary)]">
                  Manual em PDF — Aula {String(activeTutorial.order).padStart(2, '0')}
                </h2>
                <p className="text-[14px] text-[var(--text-secondary)] mt-0.5">
                  Documento A4 gerado localmente com objetivo, pré-requisitos, passos, observações e soluções.
                  {pdfPreview ? ` (${Math.max(1, Math.round(pdfPreview.sizeBytes / 1024))} KB)` : ''}
                </p>
              </div>
              <Button
                variant="primary"
                onClick={() => handleDownloadPdf(activeTutorial)}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Baixar PDF
              </Button>
            </div>

            {pdfError && <AlertBanner tone="error">{pdfError}</AlertBanner>}

            {generatingPdf ? (
              <div className="h-[460px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] flex items-center justify-center text-[14px] text-[var(--text-muted)]">
                Gerando prévia do PDF...
              </div>
            ) : pdfPreview ? (
              <iframe
                title={`Prévia do PDF - ${activeTutorial.title}`}
                src={pdfPreview.url}
                className="w-full h-[540px] rounded-lg border border-[var(--border-subtle)] bg-white"
              />
            ) : null}
          </Card>
        )}

          </div>
          <aside className="xl:col-span-4 xl:sticky xl:top-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="p-4 border-b border-[var(--border-subtle)]">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent-primary-fg)]">Trilha de aprendizagem</p>
              <h2 className="mt-1 text-[16px] font-semibold text-[var(--text-primary)]">Conteúdo do curso</h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {courseCompletedCount} de {courseLessons.length} aulas concluídas
              </p>
              <div className="mt-3 h-1.5 rounded-full bg-[var(--bg-surface-subtle)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent-primary)]"
                  style={{ width: `${courseLessons.length ? (courseCompletedCount / courseLessons.length) * 100 : 0}%` }}
                />
              </div>
            </div>
            <div className="max-h-[min(62vh,680px)] overflow-y-auto p-2 space-y-1">
              {courseLessons.map((lesson) => {
                const lessonDone = progress.completedIds.includes(lesson.id);
                const lessonActive = lesson.id === activeTutorial.id;
                return (
                  <button
                    key={lesson.id}
                    type="button"
                    onClick={() => openTutorial(lesson.id)}
                    aria-current={lessonActive ? 'step' : undefined}
                    className={`w-full flex items-start gap-3 rounded-lg p-3 text-left transition-colors cursor-pointer ${
                      lessonActive
                        ? 'bg-[var(--accent-primary-soft)] ring-1 ring-[var(--accent-primary)]/30'
                        : 'hover:bg-[var(--bg-surface-subtle)]'
                    }`}
                  >
                    <span className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                      lessonDone
                        ? 'bg-[var(--status-success-bg)] text-[var(--status-success-fg)]'
                        : lessonActive
                          ? 'bg-[var(--accent-primary)] text-white'
                          : 'bg-[var(--bg-surface-subtle)] text-[var(--text-muted)]'
                    }`}>
                      {lessonDone ? <CheckCircle2 className="h-4 w-4" /> : <span className="text-xs font-semibold">{lesson.order}</span>}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-[13px] font-semibold leading-snug ${
                        lessonActive ? 'text-[var(--accent-primary-fg)]' : 'text-[var(--text-primary)]'
                      }`}>{lesson.title}</span>
                      <span className="mt-1 flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                        <Clock className="h-3 w-3" /> {lesson.estimatedMinutes} min
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>
        </div>

        {/* Related tutorials */}
        {relatedItems.length > 0 && (
          <Card className="p-5 space-y-3">
            <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
              Tutoriais relacionados
            </h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {relatedItems.map((rel) => (
                <button
                  key={rel.id}
                  type="button"
                  onClick={() => openTutorial(rel.id)}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5 text-left hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer space-y-1"
                >
                  <p className="text-[11px] font-semibold text-[var(--accent-primary-fg)] uppercase tracking-[0.06em]">
                    Aula {String(rel.order).padStart(2, '0')}
                  </p>
                  <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                    {rel.title}
                  </p>
                </button>
              ))}
            </div>
          </Card>
        )}

        {/* Sequential Prev / Next navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
          {prevTutorial ? (
            <Button variant="secondary" onClick={() => openTutorial(prevTutorial.id)}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Aula {String(prevTutorial.order).padStart(2, '0')}: {prevTutorial.title}
            </Button>
          ) : (
            <span />
          )}
          {nextTutorial ? (
            <Button variant="primary" onClick={() => openTutorial(nextTutorial.id)}>
              Próxima: {nextTutorial.title}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          ) : (
            <Button variant="primary" onClick={handleCloseTutorial}>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Finalizar trilha
            </Button>
          )}
        </div>
      </div>
    );
  }

  // --- Academy Home / Course Catalog ---
  const selectedCategoryMeta =
    selectedCategory === 'todos' ? null : getCategoryMeta(selectedCategory);
  const selectedCategoryTutorials =
    selectedCategory === 'todos'
      ? []
      : filteredTutorials.filter((item) => item.category === selectedCategory);
  const selectedCategoryAll =
    selectedCategory === 'todos'
      ? []
      : TUTORIALS_CATALOG.filter((item) => item.category === selectedCategory);
  const selectedCategoryCompleted = selectedCategoryAll.filter((item) =>
    progress.completedIds.includes(item.id),
  ).length;
  const categoryArtwork = [
    'from-blue-600 to-indigo-800',
    'from-violet-600 to-fuchsia-800',
    'from-emerald-600 to-teal-800',
    'from-amber-500 to-orange-700',
    'from-cyan-600 to-blue-800',
    'from-rose-600 to-red-800',
    'from-purple-600 to-indigo-800',
    'from-slate-600 to-slate-900',
    'from-sky-600 to-cyan-800',
    'from-stone-600 to-zinc-900',
  ];

  return (
    <div className="space-y-8">
      <header className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-5">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-[var(--accent-primary-fg)] mb-2">
            <GraduationCap className="h-4 w-4" aria-hidden="true" />
            Academia Laudo Fácil
          </div>
          <h1 className="font-display text-[30px] sm:text-[36px] font-bold text-[var(--text-primary)] tracking-tight">
            {selectedCategoryMeta?.label ?? 'Aprenda no seu ritmo'}
          </h1>
          <p className="mt-2 text-[15px] text-[var(--text-secondary)] max-w-2xl leading-relaxed">
            {selectedCategoryMeta?.description ??
              'Cursos práticos para dominar os recursos do Laudo Fácil, acompanhar seus trabalhos e evoluir em cada etapa.'}
          </p>
        </div>
        <div className="relative w-full xl:w-80 shrink-0">
          <Search
            className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={selectedCategoryMeta ? 'Buscar aula neste curso...' : 'Buscar um curso...'}
            aria-label="Buscar cursos e aulas"
            className="pl-9"
          />
        </div>
      </header>

      {selectedCategory === 'todos' ? (
        <>
          <Card className="overflow-hidden p-0 border-[var(--border-subtle)]">
            <div className="grid lg:grid-cols-12">
              <div className="lg:col-span-8 p-6 sm:p-8 space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--accent-primary-fg)]">
                  <span>Trilha completa</span>
                  <span className="text-[var(--text-muted)]">•</span>
                  <span>{TUTORIALS_CATALOG.length} aulas</span>
                  <span className="text-[var(--text-muted)]">•</span>
                  <span>~{totalMinutes} minutos</span>
                </div>
                <h2 className="font-display text-[24px] sm:text-[30px] font-bold text-[var(--text-primary)] tracking-tight">
                  {FULL_COURSE_META.title}
                </h2>
                <p className="text-[15px] text-[var(--text-secondary)] leading-relaxed max-w-2xl">
                  {FULL_COURSE_META.description}
                </p>
                <div className="max-w-xl space-y-2">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="font-medium text-[var(--text-secondary)]">Seu progresso</span>
                    <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                      {courseProgress.completedCount} de {courseProgress.totalCount} aulas · {courseProgress.percent}%
                    </span>
                  </div>
                  <div
                    className="h-2.5 rounded-full bg-[var(--bg-surface-subtle)] overflow-hidden"
                    role="progressbar"
                    aria-valuenow={courseProgress.percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
                      style={{ width: `${courseProgress.percent}%` }}
                    />
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="lg"
                  onClick={() => openTutorial(resumeTutorialId ?? TUTORIALS_CATALOG[0].id)}
                >
                  <PlayCircle className="h-5 w-5" aria-hidden="true" />
                  {progress.lastTutorialId || courseProgress.completedCount > 0
                    ? 'Continuar aprendendo'
                    : 'Começar curso'}
                </Button>
              </div>
              <div className="hidden lg:flex lg:col-span-4 bg-gradient-to-br from-blue-700 via-indigo-800 to-slate-950 items-center justify-center p-8">
                <div className="text-center text-white space-y-3">
                  <GraduationCap className="h-20 w-20 mx-auto opacity-90" strokeWidth={1.2} />
                  <p className="text-sm font-semibold tracking-wide">FORMAÇÃO COMPLETA</p>
                  <p className="text-xs text-white/70">Do primeiro acesso à entrega do laudo</p>
                </div>
              </div>
            </div>
          </Card>

          <section className="space-y-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-[var(--text-primary)]">Explore os cursos</h2>
                <p className="text-sm text-[var(--text-secondary)] mt-1">Escolha um assunto para ver as aulas e materiais.</p>
              </div>
              <span className="text-xs text-[var(--text-muted)]">{TUTORIAL_CATEGORIES.length} cursos</span>
            </div>
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {TUTORIAL_CATEGORIES.filter((category) =>
                `${category.label} ${category.description}`.toLowerCase().includes(searchQuery.toLowerCase()),
              ).map((category, index) => {
                const lessons = TUTORIALS_CATALOG.filter((item) => item.category === category.id);
                const completed = lessons.filter((item) => progress.completedIds.includes(item.id)).length;
                const minutes = lessons.reduce((sum, item) => sum + item.estimatedMinutes, 0);
                return (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(category.id);
                      onSelectCategory?.(category.id);
                    }}
                    className="group overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-left hover:border-[var(--accent-primary)]/60 hover:shadow-[var(--shadow-elevated)] transition-all cursor-pointer"
                  >
                    <div className={`h-28 bg-gradient-to-br ${categoryArtwork[index % categoryArtwork.length]} flex items-center justify-between px-5 text-white`}>
                      <span className="text-[11px] font-semibold tracking-[0.14em] uppercase opacity-85">CURSO {String(index + 1).padStart(2, '0')}</span>
                      <BookOpen className="h-10 w-10 opacity-80" strokeWidth={1.3} />
                    </div>
                    <div className="p-5 space-y-3">
                      <div>
                        <h3 className="font-semibold text-[16px] text-[var(--text-primary)] group-hover:text-[var(--accent-primary-fg)]">{category.label}</h3>
                        <p className="text-[13px] text-[var(--text-secondary)] mt-1 leading-relaxed min-h-[40px]">{category.description}</p>
                      </div>
                      <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                        <span>{lessons.length} {lessons.length === 1 ? 'aula' : 'aulas'} · {minutes} min</span>
                        <span>{completed}/{lessons.length} concluídas</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--bg-surface-subtle)] overflow-hidden">
                        <div className="h-full bg-[var(--accent-primary)]" style={{ width: `${lessons.length ? (completed / lessons.length) * 100 : 0}%` }} />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSelectedCategory('todos');
                onSelectCategory?.(null);
              }}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Todos os cursos
            </Button>
            <span className="text-xs text-[var(--text-muted)]">
              {selectedCategoryCompleted} de {selectedCategoryAll.length} aulas concluídas
            </span>
          </div>

          <Card className="p-5 sm:p-7 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--accent-primary-fg)]">
              <span>Curso</span>
              <span className="text-[var(--text-muted)]">•</span>
              <span>{selectedCategoryAll.length} {selectedCategoryAll.length === 1 ? 'aula' : 'aulas'}</span>
              <span className="text-[var(--text-muted)]">•</span>
              <span>{selectedCategoryAll.reduce((sum, item) => sum + item.estimatedMinutes, 0)} min</span>
            </div>
            <h2 className="font-display text-[24px] sm:text-[28px] font-bold text-[var(--text-primary)]">
              {selectedCategoryMeta?.label}
            </h2>
            <p className="text-[14px] text-[var(--text-secondary)] max-w-3xl leading-relaxed">
              {selectedCategoryMeta?.description}
            </p>
            <div className="max-w-xl space-y-2">
              <div className="flex justify-between text-[13px]">
                <span className="text-[var(--text-secondary)]">Progresso deste curso</span>
                <strong className="text-[var(--text-primary)]">{selectedCategoryCompleted}/{selectedCategoryAll.length}</strong>
              </div>
              <div className="h-2 rounded-full bg-[var(--bg-surface-subtle)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent-primary)]"
                  style={{ width: `${selectedCategoryAll.length ? (selectedCategoryCompleted / selectedCategoryAll.length) * 100 : 0}%` }}
                />
              </div>
            </div>
          </Card>

          <section className="space-y-3">
            <h3 className="text-lg font-semibold text-[var(--text-primary)]">Conteúdo do curso</h3>
            {selectedCategoryTutorials.length === 0 ? (
              <Card className="p-7 text-center space-y-2">
                <p className="font-semibold text-[var(--text-primary)]">Nenhuma aula encontrada</p>
                <p className="text-sm text-[var(--text-secondary)]">Altere a busca para localizar outra aula deste curso.</p>
              </Card>
            ) : (
              <div className="space-y-2">
                {selectedCategoryTutorials.map((item) => {
                  const done = progress.completedIds.includes(item.id);
                  return (
                    <div key={item.id} className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:px-5 hover:border-[var(--border-strong)] transition-colors">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${done ? 'bg-[var(--status-success-bg)] text-[var(--status-success-fg)]' : 'bg-[var(--bg-surface-subtle)] text-[var(--text-muted)]'}`}>
                          {done ? <CheckCircle2 className="h-5 w-5" /> : <PlayCircle className="h-5 w-5" />}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Aula {String(item.order).padStart(2, '0')}</p>
                          <h4 className="font-semibold text-[15px] text-[var(--text-primary)]">{item.title}</h4>
                          <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">{item.shortDescription}</p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-3 sm:pl-4">
                        <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] whitespace-nowrap">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {item.estimatedMinutes} min
                        </span>
                        <Button variant="primary" size="sm" onClick={() => openTutorial(item.id)}>
                          {done ? 'Revisar aula' : 'Iniciar aula'}
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
