import { FileText, Upload } from 'lucide-react';
import { useState } from 'react';
import { NORMATIVE_REFERENCES } from '../data/normativeReferences';
import { saveOrgTemplate } from '../lib/dataService';
import { getAccessToken } from '../lib/supabase';
import { hasPermission } from '../lib/rbac';
import { MODALITY_LABELS, type JobModality, type MemberRole, type ReportTemplate } from '../types/domain';

interface TemplatesLibraryViewProps {
  orgId: string;
  role: MemberRole;
  templates: ReportTemplate[];
  onRefresh: () => Promise<void>;
}

export function TemplatesLibraryView({ orgId, role, templates, onRefresh }: TemplatesLibraryViewProps) {
  const [selectedId, setSelectedId] = useState(templates[0]?.id ?? '');
  const [rawText, setRawText] = useState('');
  const [docName, setDocName] = useState('');
  const [targetModality, setTargetModality] = useState<JobModality>('avaliacao_urbana');
  const [analyzing, setAnalyzing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const canManage = hasPermission(role, 'templates.manage');
  const selected = templates.find((t) => t.id === selectedId) ?? templates[0];

  const handleAnalyzeCustomDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rawText.trim().length < 20) {
      setFeedback('Cole ao menos 20 caracteres de texto extraído do PDF/DOCX para análise estrutural.');
      return;
    }
    setAnalyzing(true);
    setFeedback(null);
    try {
      const idToken = await getAccessToken();
      if (!idToken) {
        setFeedback('Sessão expirada. Faça login novamente para analisar o modelo.');
        return;
      }
      const res = await fetch('/api/ai/analyze-template', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ orgId, rawText, documentName: docName, targetModality }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error || 'Falha ao estruturar modelo personalizado.');
        return;
      }
      const proposal = data.proposal as {
        suggestedName?: string;
        sections?: Array<{ number: string; title: string; content: string; required?: boolean }>;
      };
      if (proposal?.sections?.length) {
        await saveOrgTemplate(orgId, {
          code: `PERS-${String(Date.now()).slice(-4)}`,
          name: proposal.suggestedName || docName || 'Modelo personalizado',
          modality: targetModality,
          version: '1.0.0',
          normativeEdition: 'Modelo personalizado (validar aderência normativa)',
          sourceType: 'personalizado_upload',
          isActive: true,
          sections: proposal.sections.slice(0, 25).map((s, idx) => ({
            id: `cs_${idx + 1}`,
            number: s.number || String(idx + 1),
            title: s.title,
            content: s.content,
            required: Boolean(s.required),
          })),
        });
        setRawText('');
        setDocName('');
        setFeedback('Novo modelo personalizado criado e salvo sem alterar os modelos nativos.');
        await onRefresh();
      }
    } catch {
      setFeedback('Erro de comunicação ao analisar estrutura do documento.');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--border-subtle)] pb-4">
        <h1 className="font-display text-[30px] font-semibold text-[var(--text-primary)]">Biblioteca de modelos e normas</h1>
        <p className="mt-1 text-[15px] text-[var(--text-muted)]">
          Os 6 modelos nativos da plataforma estão prontos para uso imediato. Modelos personalizados podem ser adicionados sem substituir os nativos.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-2">
          {templates.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => setSelectedId(tpl.id)}
              className={`w-full rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                selected?.id === tpl.id
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)]'
              }`}
            >
              <p className="text-[13px] font-mono text-[var(--text-muted)]">
                {tpl.code} · v{tpl.version} · {tpl.sourceType === 'nativo' ? 'Nativo' : 'Personalizado'}
              </p>
              <p className="mt-1 text-[15px] font-semibold text-[var(--text-primary)]">{tpl.name}</p>
              <p className="mt-0.5 text-[14px] text-[var(--text-muted)]">{MODALITY_LABELS[tpl.modality]}</p>
            </button>
          ))}
        </div>

        <div className="lg:col-span-7 space-y-6">
          {selected && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
              <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
                <div>
                  <p className="text-[14px] font-mono text-[var(--text-muted)]">
                    {selected.code} · Versão {selected.version}
                  </p>
                  <h2 className="font-display text-[19px] font-semibold text-[var(--text-primary)] mt-1">
                    {selected.name}
                  </h2>
                  <p className="text-[14px] text-[var(--text-muted)] mt-1">{selected.description}</p>
                </div>
                <FileText className="h-5 w-5 text-[var(--text-muted)] shrink-0" />
              </div>

              <div className="text-[14px] text-[var(--text-muted)]">
                <span className="font-medium text-[var(--text-primary)]">Referência normativa:</span>{' '}
                {selected.normativeEdition || 'Verificar edição vigente'}
              </div>

              <div className="space-y-2">
                <p className="text-[14px] font-semibold text-[var(--text-primary)]">Estrutura de capítulos ({selected.sections.length})</p>
                <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-lg">
                  {selected.sections.map((s) => (
                    <div key={s.id} className="px-3.5 py-2.5 text-[14px]">
                      <p className="font-medium text-[var(--text-primary)]">
                        {s.number}. {s.title}
                        {s.autoSource ? ` · Automático (${s.autoSource})` : ''}
                      </p>
                      <p className="text-[var(--text-muted)] mt-0.5">{s.content}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Custom template architecture (future PDF/DOCX/OCR pipeline entry point) */}
          {canManage && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Upload className="h-4 w-4 text-[var(--text-muted)]" />
                <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Importar estrutura de modelo personalizado (preparado para OCR/PDF/DOCX)
                </h3>
              </div>
              <p className="text-[14px] text-[var(--text-muted)]">
                Na V1, cole o texto/sumário extraído de um documento de referência para que o assistente proponha a estrutura de capítulos reutilizável. Os modelos nativos permanecem preservados.
              </p>
              <form onSubmit={handleAnalyzeCustomDoc} className="space-y-3">
                <div className="grid sm:grid-cols-2 gap-3">
                  <input
                    value={docName}
                    onChange={(e) => setDocName(e.target.value)}
                    placeholder="Nome do modelo personalizado"
                    className="rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]"
                  />
                  <select
                    value={targetModality}
                    onChange={(e) => setTargetModality(e.target.value as JobModality)}
                    className="rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]"
                  >
                    {(Object.keys(MODALITY_LABELS) as JobModality[]).map((m) => (
                      <option key={m} value={m}>{MODALITY_LABELS[m]}</option>
                    ))}
                  </select>
                </div>
                <textarea
                  rows={3}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Cole capítulos, títulos e campos extraídos do documento..."
                  className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]"
                />
                {feedback && <p className="text-[14px] font-medium text-[var(--accent-primary-fg)]">{feedback}</p>}
                <button
                  type="submit"
                  disabled={analyzing}
                  className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 cursor-pointer"
                >
                  {analyzing ? 'Estruturando...' : 'Analisar e criar modelo personalizado'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* Normative Reference Matrix */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border-subtle)]">
          <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Mapeamento de referências normativas ABNT</h2>
          <p className="text-[14px] text-[var(--text-muted)] mt-0.5">
            Resumo estrutural para rastreabilidade de revisão. Textos integrais protegidos não são reproduzidos.
          </p>
        </div>
        <div className="divide-y divide-[var(--border-subtle)]">
          {NORMATIVE_REFERENCES.map((ref) => (
            <div key={ref.code} className="p-5 grid md:grid-cols-12 gap-4 text-[14px]">
              <div className="md:col-span-4">
                <p className="font-semibold text-[var(--text-primary)]">{ref.code}</p>
                <p className="text-[var(--text-muted)] mt-0.5">{ref.title}</p>
                <p className="text-[var(--text-muted)] mt-1">{ref.edition}</p>
              </div>
              <div className="md:col-span-8 space-y-1.5">
                <p className="text-[var(--text-secondary)]">{ref.scope}</p>
                <ul className="list-disc pl-4 text-[var(--text-muted)] space-y-0.5">
                  {ref.checklistNotes.map((n, idx) => <li key={idx}>{n}</li>)}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
