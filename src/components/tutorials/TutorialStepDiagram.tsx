import type { TutorialSchematicLayout } from '../../data/tutorialsCatalog';

interface TutorialStepDiagramProps {
  layout: TutorialSchematicLayout;
  stepNumber: number;
  highlightLabels: string[];
}

/**
 * Clean illustrative vector/UI schematic card showing where each action sits
 * inside the real Laudo Fácil interface. Explicitly labeled as an illustrative
 * diagram (never pretending to be a raw screenshot).
 */
export function TutorialStepDiagram({
  layout,
  stepNumber,
  highlightLabels,
}: TutorialStepDiagramProps) {
  const labelOne = highlightLabels[0] ?? 'Área principal';
  const labelTwo = highlightLabels[1] ?? 'Ação guiada';

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
          Esquema ilustrativo da tela · Passo {stepNumber}
        </span>
        <span className="text-[11px] text-[var(--text-muted)]">Diagrama didático</span>
      </div>

      {/* Browser-like minimal frame */}
      <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="flex items-center gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-1.5">
          <span className="h-2 w-2 rounded-full bg-[var(--border-strong)]" />
          <span className="h-2 w-2 rounded-full bg-[var(--border-strong)]" />
          <span className="h-2 w-2 rounded-full bg-[var(--border-strong)]" />
          <span className="ml-2 text-[11px] text-[var(--text-muted)] truncate">
            Laudo Fácil · {LAYOUT_LABELS[layout]}
          </span>
        </div>

        <div className="p-3 min-h-[124px] flex flex-col justify-center">
          {layout === 'auth' && (
            <div className="grid grid-cols-12 gap-2.5 items-stretch">
              <div className="col-span-5 rounded-md bg-[var(--bg-sidebar)] p-2.5 flex flex-col justify-between">
                <div className="h-2 w-14 rounded bg-white/70" />
                <div className="space-y-1">
                  <div className="h-2 w-full rounded bg-white/30" />
                  <div className="h-2 w-4/5 rounded bg-white/25" />
                </div>
              </div>
              <div className="col-span-7 space-y-2 p-1">
                <div className="rounded border border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] px-2 py-1 text-[11px] font-medium text-[var(--accent-primary-fg)] truncate">
                  {stepNumber}. {labelOne}
                </div>
                <div className="h-5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]" />
                <div className="h-5 rounded bg-[var(--accent-primary)]/90 flex items-center justify-center text-[10px] font-semibold text-white truncate px-2">
                  {labelTwo}
                </div>
              </div>
            </div>
          )}

          {(layout === 'sidebar' || layout === 'dossier' || layout === 'settings') && (
            <div className="grid grid-cols-12 gap-2.5 items-stretch">
              <div className="col-span-4 rounded-md bg-[var(--bg-sidebar)] p-2 space-y-1.5">
                {['Dashboard', 'Imóveis', 'Clientes', 'Trabalhos', 'Tutoriais'].map((item, idx) => (
                  <div
                    key={item}
                    className={`rounded px-1.5 py-0.5 text-[10px] truncate ${
                      (layout === 'sidebar' && idx === 0) ||
                      (layout === 'dossier' && idx === 1) ||
                      (layout === 'settings' && idx === 4)
                        ? 'bg-[var(--accent-primary)] text-white font-semibold'
                        : 'text-slate-300'
                    }`}
                  >
                    {item}
                  </div>
                ))}
              </div>
              <div className="col-span-8 space-y-2">
                <div className="rounded border border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] px-2 py-1 text-[11px] font-medium text-[var(--accent-primary-fg)] truncate">
                  {stepNumber}. {labelOne}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="h-9 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2 flex items-center text-[10px] text-[var(--text-muted)] truncate">
                    {labelTwo}
                  </div>
                  <div className="h-9 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]" />
                </div>
                <div className="h-6 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]" />
              </div>
            </div>
          )}

          {(layout === 'onboarding' || layout === 'wizard' || layout === 'chat_ai') && (
            <div className="grid grid-cols-12 gap-2.5 items-stretch">
              <div className="col-span-8 space-y-2">
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((dot) => (
                    <span
                      key={dot}
                      className={`h-1.5 flex-1 rounded-full ${
                        dot <= Math.min(stepNumber + 1, 5)
                          ? 'bg-[var(--accent-primary)]'
                          : 'bg-[var(--border-strong)]'
                      }`}
                    />
                  ))}
                </div>
                <div className="rounded border border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] px-2 py-1.5 text-[11px] font-medium text-[var(--accent-primary-fg)] truncate">
                  {stepNumber}. {labelOne}
                </div>
                <div className="h-6 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]" />
                <div className="h-6 w-2/3 rounded bg-[var(--accent-primary)]/90 flex items-center justify-center text-[10px] font-semibold text-white truncate px-2">
                  {labelTwo}
                </div>
              </div>
              <div className="col-span-4 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-2 flex flex-col justify-between">
                <div className="text-[10px] font-semibold text-[var(--text-primary)] truncate">
                  {layout === 'chat_ai' ? 'Agentes IA' : 'Clara Mendes'}
                </div>
                <div className="space-y-1">
                  <div className="h-2.5 w-full rounded bg-[var(--border-strong)]/60" />
                  <div className="h-2.5 w-3/4 rounded bg-[var(--border-strong)]/40" />
                </div>
              </div>
            </div>
          )}

          {(layout === 'list_form' ||
            layout === 'documents' ||
            layout === 'research' ||
            layout === 'editor_report') && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="rounded border border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] px-2 py-1 text-[11px] font-medium text-[var(--accent-primary-fg)] truncate flex-1">
                  {stepNumber}. {labelOne}
                </div>
                <div className="rounded bg-[var(--accent-primary)] px-2 py-1 text-[10px] font-semibold text-white shrink-0">
                  {labelTwo.slice(0, 18)}
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="h-5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]" />
                <div className="h-5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]" />
                <div className="h-5 w-4/5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]" />
              </div>
            </div>
          )}

          {layout === 'field_mobile' && (
            <div className="flex justify-center">
              <div className="w-48 rounded-xl border-2 border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] p-2 space-y-1.5">
                <div className="mx-auto h-1 w-10 rounded-full bg-[var(--border-strong)]" />
                <div className="rounded border border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] px-2 py-1 text-[10px] font-semibold text-[var(--accent-primary-fg)] truncate">
                  {labelOne}
                </div>
                <div className="h-8 rounded border border-dashed border-[var(--border-strong)] flex items-center justify-center text-[10px] text-[var(--text-muted)]">
                  Foto / Registro offline
                </div>
                <div className="h-5 rounded bg-[var(--accent-primary)] flex items-center justify-center text-[10px] font-semibold text-white truncate px-2">
                  {labelTwo.slice(0, 20)}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const LAYOUT_LABELS: Record<TutorialSchematicLayout, string> = {
  auth: 'Autenticação',
  sidebar: 'Navegação e painel',
  onboarding: 'Onboarding 7 etapas',
  list_form: 'Listagem e cadastro',
  dossier: 'Dossiê do imóvel',
  wizard: 'Assistente guiado',
  field_mobile: 'Modo campo mobile',
  documents: 'Documentos e evidências',
  chat_ai: 'Central de Inteligência',
  research: 'Pesquisa de mercado',
  editor_report: 'Editor e versões de laudo',
  settings: 'Configurações e auditoria',
};
