import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Database, FileText, Loader2, RefreshCw } from 'lucide-react';
import { getAccessToken } from '../lib/supabase';

interface PendingDocument {
  id: string;
  titulo: string;
  instituicao?: string;
  status: string;
  chunks: number;
  chunksComEmbedding: number;
}

interface PendingResponse {
  pendingCount: number;
  totalEligible: number;
  pending: PendingDocument[];
}

interface WorkItem extends PendingDocument {
  library: 'technical' | 'legal';
}

async function readPendingStatus(path: string, token: string): Promise<PendingResponse> {
  const response = await fetch(path, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    cache: 'no-store',
  });
  const payload = await response.json().catch(() => ({})) as Partial<PendingResponse> & { error?: string };
  if (!response.ok) throw new Error(payload.error || `Falha ao consultar biblioteca (HTTP ${response.status}).`);
  return {
    pendingCount: Number(payload.pendingCount ?? 0),
    totalEligible: Number(payload.totalEligible ?? 0),
    pending: Array.isArray(payload.pending) ? payload.pending : [],
  };
}

export function KnowledgeLibraryAdminView() {
  const [technical, setTechnical] = useState<PendingResponse>({ pendingCount: 0, totalEligible: 0, pending: [] });
  const [legal, setLegal] = useState<PendingResponse>({ pendingCount: 0, totalEligible: 0, pending: [] });
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ completed: 0, total: 0, current: '' });
  const [message, setMessage] = useState<{ type: 'ok' | 'err' | 'warn'; text: string } | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setMessage(null);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sua sessão expirou. Entre novamente para consultar a biblioteca.');
      const [technicalStatus, legalStatus] = await Promise.all([
        readPendingStatus('/api/knowledge/reindex-status', token),
        readPendingStatus('/api/legal/reindex-status', token),
      ]);
      setTechnical(technicalStatus);
      setLegal(legalStatus);
      return { technicalStatus, legalStatus };
    } catch (error) {
      setMessage({ type: 'err', text: error instanceof Error ? error.message : 'Falha ao consultar o estado da biblioteca.' });
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const queue = useMemo<WorkItem[]>(() => [
    ...technical.pending.map((document) => ({ ...document, library: 'technical' as const })),
    ...legal.pending.map((document) => ({ ...document, library: 'legal' as const })),
  ], [technical.pending, legal.pending]);

  const runPending = async () => {
    if (running || queue.length === 0) return;
    setRunning(true);
    setMessage(null);
    setProgress({ completed: 0, total: queue.length, current: '' });
    let succeeded = 0;
    const failures: string[] = [];

    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sua sessão expirou. Entre novamente para processar a biblioteca.');

      for (let index = 0; index < queue.length; index++) {
        const item = queue[index];
        setProgress({ completed: index, total: queue.length, current: item.titulo });
        const endpoint = item.library === 'technical'
          ? `/api/knowledge/documents/${encodeURIComponent(item.id)}/reindex`
          : `/api/legal/documents/${encodeURIComponent(item.id)}/reindex`;

        try {
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: 'application/json',
              'Content-Type': 'application/json',
            },
            body: '{}',
          });
          const payload = await response.json().catch(() => ({})) as { error?: string; chunksIndexed?: number };
          if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
          succeeded++;
        } catch (error) {
          failures.push(`${item.titulo}: ${error instanceof Error ? error.message : 'falha desconhecida'}`);
        }

        setProgress({ completed: index + 1, total: queue.length, current: item.titulo });
      }

      const refreshed = await loadStatus();
      const remaining = refreshed
        ? refreshed.technicalStatus.pendingCount + refreshed.legalStatus.pendingCount
        : totalPending;
      if (failures.length > 0) {
        setMessage({
          type: 'warn',
          text: `${succeeded} documentos processados; ${failures.length} falharam. Pendências restantes: ${remaining}. ${failures.slice(0, 2).join(' | ')}`,
        });
      } else {
        setMessage({
          type: remaining > 0 ? 'warn' : 'ok',
          text: remaining > 0
            ? `Reprocessamento executado em ${succeeded} documentos. ${remaining} ainda precisam de embeddings válidos; confira o histórico de processamento.`
            : `Concluído: ${succeeded} documentos reprocessados e nenhuma pendência de embedding detectada.`,
        });
      }
    } catch (error) {
      setMessage({ type: 'err', text: error instanceof Error ? error.message : 'Falha ao processar a biblioteca.' });
    } finally {
      setRunning(false);
      setProgress((current) => ({ ...current, current: '' }));
    }
  };

  const totalPending = technical.pendingCount + legal.pendingCount;
  const totalEligible = technical.totalEligible + legal.totalEligible;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-line bg-surface p-5 space-y-2">
        <div className="flex items-center gap-2">
          <Database className="h-5 w-5 text-brand" />
          <h2 className="font-display text-lg font-semibold text-ink">Biblioteca de conhecimento</h2>
        </div>
        <p className="text-sm leading-relaxed text-ink-secondary">
          Acervo técnico e acervo jurídico permanecem em domínios próprios, mas compartilham o motor de recuperação. Esta área reprocessa documentos elegíveis e verifica a persistência dos embeddings NVIDIA antes de liberá-los para busca híbrida.
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
          <div className="rounded-lg border border-line p-3">
            <p className="text-xs text-ink-muted">Documentos elegíveis</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{loading ? '—' : totalEligible}</p>
          </div>
          <div className="rounded-lg border border-line p-3">
            <p className="text-xs text-ink-muted">Com pendências</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{loading ? '—' : totalPending}</p>
          </div>
          <div className="rounded-lg border border-line p-3 col-span-2 sm:col-span-1">
            <p className="text-xs text-ink-muted">Situação</p>
            <p className="mt-1 text-sm font-semibold text-ink">{loading ? 'Consultando…' : totalPending === 0 ? 'Sem pendências' : 'Reprocessamento necessário'}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-xl border border-line bg-surface p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-ink-secondary" />
              <h3 className="font-semibold text-ink">Biblioteca técnica</h3>
            </div>
            <span className="text-xs tabular-nums text-ink-muted">{technical.pendingCount} pendentes</span>
          </div>
          {technical.pending.length === 0 ? (
            <p className="text-sm text-ink-muted">{loading ? 'Consultando documentos…' : 'Nenhuma pendência detectada.'}</p>
          ) : (
            <ul className="space-y-2">
              {technical.pending.map((document) => (
                <li key={document.id} className="border-t border-line pt-2">
                  <p className="text-sm font-medium text-ink">{document.titulo}</p>
                  <p className="text-xs text-ink-muted mt-0.5">{document.chunksComEmbedding}/{document.chunks} fragmentos com embedding · {document.status}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-line bg-surface p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-ink-secondary" />
              <h3 className="font-semibold text-ink">Biblioteca jurídica</h3>
            </div>
            <span className="text-xs tabular-nums text-ink-muted">{legal.pendingCount} pendentes</span>
          </div>
          {legal.pending.length === 0 ? (
            <p className="text-sm text-ink-muted">{loading ? 'Consultando documentos…' : 'Nenhuma pendência detectada.'}</p>
          ) : (
            <ul className="space-y-2">
              {legal.pending.map((document) => (
                <li key={document.id} className="border-t border-line pt-2">
                  <p className="text-sm font-medium text-ink">{document.titulo}</p>
                  <p className="text-xs text-ink-muted mt-0.5">{document.chunksComEmbedding}/{document.chunks} fragmentos com embedding · {document.status}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {running && (
        <div className="rounded-xl border border-line bg-surface p-4 space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-ink">Reprocessando biblioteca</span>
            <span className="tabular-nums text-ink-muted">{progress.completed}/{progress.total}</span>
          </div>
          <div className="h-2 rounded-full bg-surface-raised overflow-hidden">
            <div className="h-full bg-brand transition-all" style={{ width: `${progress.total ? (progress.completed / progress.total) * 100 : 0}%` }} />
          </div>
          <p className="text-xs text-ink-muted truncate">{progress.current}</p>
        </div>
      )}

      {message && (
        <div className={`rounded-lg border p-3 flex gap-2 text-sm ${
          message.type === 'ok'
            ? 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]'
            : message.type === 'warn'
              ? 'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]'
              : 'border-[var(--status-error-border)] bg-[var(--status-error-bg)] text-[var(--status-error-fg)]'
        }`}>
          {message.type === 'ok' ? <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" /> : <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />}
          <p>{message.text}</p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loading || running}
          className="bt-btn bt-btn-secondary text-sm"
        >
          <RefreshCw className="h-4 w-4" />
          Atualizar estado
        </button>
        <button
          type="button"
          onClick={() => void runPending()}
          disabled={loading || running || totalPending === 0}
          className="bt-btn bt-btn-primary text-sm"
        >
          {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />}
          {running ? 'Processando…' : `Processar ${totalPending} pendências`}
        </button>
      </div>
      <p className="text-xs text-ink-muted">
        Documentos em revisão de licença não entram nesta fila. Os arquivos originais e os fragmentos existentes são preservados quando uma nova geração de embeddings falha.
      </p>
    </div>
  );
}
