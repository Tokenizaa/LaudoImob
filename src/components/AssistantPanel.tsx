import { Send } from 'lucide-react';
import { useState } from 'react';
import { recordAiExecutionLog } from '../lib/dataService';
import { getAccessToken } from '../lib/supabase';
import type {
  AiExecutionLog,
  CalculationRecord,
  InspectionFinding,
  MarketSample,
  Property,
  TechnicalJob,
} from '../types/domain';

interface AssistantPanelProps {
  orgId: string;
  job: TechnicalJob;
  property?: Property;
  samples: MarketSample[];
  calculations: CalculationRecord[];
  findings: InspectionFinding[];
}

const TASKS = [
  { id: 'verificar_lacunas', label: 'Verificar informações ausentes' },
  { id: 'redigir_descricao', label: 'Redigir descrição do imóvel' },
  { id: 'organizar_amostras', label: 'Revisar consistência das amostras' },
  { id: 'classificar_ocorrencia', label: 'Organizar ocorrências (fato vs. hipótese)' },
  { id: 'rascunhar_conclusao', label: 'Estruturar minuta de conclusão' },
];

export function AssistantPanel({ orgId, job, property, samples, calculations, findings }: AssistantPanelProps) {
  const [task, setTask] = useState('verificar_lacunas');
  const [prompt, setPrompt] = useState(
    'Analise exclusivamente os dados cadastrados deste trabalho e liste informações ausentes ou pontos que exigem revisão técnica antes da emissão do laudo.',
  );
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [evidenceSummary, setEvidenceSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setEvidenceSummary(null);

    try {
      const idToken = await getAccessToken();
      if (!idToken) {
        setError('Sessão expirada. Faça login novamente para usar o assistente técnico.');
        return;
      }
      const res = await fetch('/api/ai/assist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          orgId,
          task,
          prompt,
          context: {
            trabalho: {
              titulo: job.title,
              modalidade: job.modality,
              status: job.status,
              finalidade: job.purpose,
              objetivo: job.objective,
              dataReferencia: job.referenceDate,
              norma: job.normativeEdition,
            },
            imovel: property
              ? {
                  titulo: property.title,
                  categoria: property.category,
                  tipo: property.propertyType,
                  cidade: property.city,
                  uf: property.state,
                  areaTerreno: property.landArea,
                  areaConstruida: property.builtArea,
                  areaPrivativa: property.privateArea,
                  padrao: property.constructiveStandard,
                  idadeAparente: property.apparentAge,
                  conservacao: property.conservationState,
                  matricula: property.matricula,
                }
              : null,
            amostrasCount: samples.length,
            amostrasResumo: samples.slice(0, 15).map((s) => ({
              codigo: s.code,
              fonte: s.source,
              tipo: s.transactionType,
              preco: s.totalPrice,
              area: s.area,
              excluida: s.excluded,
            })),
            ultimoCalculo: calculations[0]
              ? {
                  modelo: calculations[0].modelName,
                  valorEstimado: calculations[0].estimatedValue,
                  r2: calculations[0].rSquared,
                  enquadramento: calculations[0].framingGrade,
                  alertas: calculations[0].warnings,
                }
              : null,
            ocorrencias: findings.slice(0, 20).map((f) => ({
              ambiente: f.room,
              elemento: f.element,
              categoria: f.category,
              severidade: f.severity,
              natureza: f.statementType,
              descricao: f.description,
            })),
          },
        }),
      });
      const data = await res.json();
      if (data?.execution && typeof data.execution === 'object') {
        const exec = data.execution as Omit<AiExecutionLog, 'id' | 'orgId' | 'actorUid' | 'createdAt'>;
        void recordAiExecutionLog(orgId, {
          ...exec,
          jobId: job.id,
          propertyId: property?.id,
        });
      }
      if (!res.ok) {
        setError(data.error || 'Falha ao consultar o assistente técnico.');
        return;
      }
      setResult(data.text);
      const count = typeof data?.execution?.evidenceCount === 'number' ? data.execution.evidenceCount : 0;
      setEvidenceSummary(
        count > 0
          ? `Baseado em ${count} registro(s) persistido(s) deste trabalho.`
          : 'Baseado exclusivamente nos dados informados na requisição.',
      );
    } catch {
      setError('Erro de comunicação com o servidor do assistente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
      <div className="border-b border-[var(--border-subtle)] pb-3">
        <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">Assistente técnico revisável</h3>
        <p className="text-[14px] text-[var(--text-muted)] mt-0.5">
          Opera exclusivamente sobre os dados fornecidos neste trabalho. Não inventa amostras, medições ou referências normativas e não aprova laudos automaticamente.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {TASKS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTask(t.id);
              setPrompt(
                t.id === 'redigir_descricao'
                  ? 'Elabore uma proposta de texto técnico para a seção de Caracterização do Imóvel usando somente os campos preenchidos.'
                  : t.id === 'organizar_amostras'
                    ? 'Revise as amostras informadas quanto a possíveis lacunas de fonte, dispersão evidente ou exclusões a justificar.'
                    : t.id === 'classificar_ocorrencia'
                      ? 'Organize as ocorrências listadas separando rigorosamente constatações observadas de hipóteses pendentes.'
                      : t.id === 'rascunhar_conclusao'
                        ? 'Sugira uma minuta estruturada de conclusão mantendo ressalvas técnicas e revisão obrigatória.'
                        : 'Analise exclusivamente os dados cadastrados deste trabalho e liste informações ausentes ou pontos que exigem revisão técnica.',
              );
            }}
            className={`px-3 py-1.5 rounded-lg text-[14px] font-medium border transition-colors cursor-pointer ${
              task === t.id
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary-fg)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleRun} className="space-y-3">
        <textarea
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
        />
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            {loading ? 'Analisando dados...' : 'Gerar sugestão revisável'}
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-lg border border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-4 py-3 text-[14px] text-[var(--status-error-fg)]">
          {error}
        </div>
      )}

      {result && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 space-y-2">
          <p className="text-[13px] font-medium text-[var(--text-muted)]">
            Rascunho assistido — revisão e responsabilidade exclusiva do profissional (CREA/CAU)
            {evidenceSummary ? ` · ${evidenceSummary}` : ''}
          </p>
          <div className="text-[15px] text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">{result}</div>
        </div>
      )}
    </div>
  );
}
