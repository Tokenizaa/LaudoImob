import {
  CheckSquare,
  Download,
  Eye,
  FileArchive,
  FileText,
  Square,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  buildDossierZip,
  generateConsolidatedDossierPdf,
} from '../engine/dossierExportEngine';
import { createDossierSnapshot } from '../lib/dataService';
import {
  formatFileSize,
  loadOriginalFileBlob,
  triggerBrowserDownload,
} from '../lib/fileStorage';
import {
  DOCUMENT_CATEGORY_LABELS,
  DOCUMENT_CONFERENCE_LABELS,
  EVIDENCE_KIND_LABELS,
  STORAGE_BACKEND_LABELS,
  type Organization,
  type Property,
  type PropertyDocument,
  type PropertyDocumentCategory,
  type PropertyEvidence,
  type TechnicalJob,
} from '../types/domain';

type UnifiedItem =
  | {
      kind: 'document';
      id: string;
      key: string;
      propertyId: string;
      name: string;
      categoryKey: string;
      categoryLabel: string;
      statusLabel: string;
      dateStr: string;
      origin: string;
      storageBackend: PropertyDocument['storageBackend'];
      storagePath?: string;
      originalFileName?: string;
      mimeType?: string;
      fileSizeBytes?: number;
      sha256?: string;
      raw: PropertyDocument;
    }
  | {
      kind: 'evidence';
      id: string;
      key: string;
      propertyId: string;
      name: string;
      categoryKey: string;
      categoryLabel: string;
      statusLabel: string;
      dateStr: string;
      origin: string;
      storageBackend: PropertyEvidence['storageBackend'];
      storagePath?: string;
      originalFileName?: string;
      mimeType?: string;
      fileSizeBytes?: number;
      sha256?: string;
      raw: PropertyEvidence;
    };

interface DocumentCenterViewProps {
  org: Organization;
  properties: Property[];
  jobs: TechnicalJob[];
  documents: PropertyDocument[];
  evidence: PropertyEvidence[];
  initialPropertyFilter?: string | null;
  onClearInitialPropertyFilter?: () => void;
  onOpenPropertyDossier: (property: Property) => void;
  onRefresh: () => Promise<void>;
}

export function DocumentCenterView({
  org,
  properties,
  jobs,
  documents,
  evidence,
  initialPropertyFilter,
  onClearInitialPropertyFilter,
  onOpenPropertyDossier,
  onRefresh,
}: DocumentCenterViewProps) {
  const [propertyFilter, setPropertyFilter] = useState<string>(initialPropertyFilter || 'todos');
  const [typeFilter, setTypeFilter] = useState<'todos' | 'document' | 'evidence'>('todos');
  const [categoryFilter, setCategoryFilter] = useState<string>('todas');
  const [statusFilter, setStatusFilter] = useState<string>('todas');
  const [search, setSearch] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  const [progress, setProgress] = useState<{ label: string; current: number; total: number } | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [preview, setPreview] = useState<{
    title: string;
    mimeType: string;
    url: string;
    text?: string;
    fileName: string;
  } | null>(null);

  useEffect(() => {
    if (initialPropertyFilter) {
      setPropertyFilter(initialPropertyFilter);
      onClearInitialPropertyFilter?.();
    }
  }, [initialPropertyFilter, onClearInitialPropertyFilter]);

  useEffect(() => {
    return () => {
      if (preview?.url) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  const propertyMap = useMemo(
    () => new Map(properties.map((p) => [p.id, p])),
    [properties],
  );

  const allItems = useMemo<UnifiedItem[]>(() => {
    const docItems: UnifiedItem[] = documents.map((d) => ({
      kind: 'document',
      id: d.id,
      key: `doc:${d.id}`,
      propertyId: d.propertyId,
      name: d.name,
      categoryKey: d.category,
      categoryLabel: DOCUMENT_CATEGORY_LABELS[d.category],
      statusLabel: DOCUMENT_CONFERENCE_LABELS[d.conferenceStatus],
      dateStr: d.issueDate || d.includedDate || '',
      origin: d.sourceOrigin || '—',
      storageBackend: d.storageBackend,
      storagePath: d.storagePath,
      originalFileName: d.originalFileName,
      mimeType: d.mimeType,
      fileSizeBytes: d.fileSizeBytes,
      sha256: d.sha256,
      raw: d,
    }));

    const evItems: UnifiedItem[] = evidence.map((e) => ({
      kind: 'evidence',
      id: e.id,
      key: `ev:${e.id}`,
      propertyId: e.propertyId,
      name: e.title,
      categoryKey: `ev_${e.kind}`,
      categoryLabel: `Evidência · ${EVIDENCE_KIND_LABELS[e.kind]}`,
      statusLabel: 'Preservada',
      dateStr: e.recordedDate || '',
      origin: e.origin || 'Campo',
      storageBackend: e.storageBackend,
      storagePath: e.storagePath,
      originalFileName: e.originalFileName,
      mimeType: e.mimeType,
      fileSizeBytes: e.fileSizeBytes,
      sha256: e.sha256,
      raw: e,
    }));

    return [...docItems, ...evItems].sort((a, b) => (b.dateStr || '').localeCompare(a.dateStr || ''));
  }, [documents, evidence]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (propertyFilter !== 'todos' && item.propertyId !== propertyFilter) return false;
      if (typeFilter !== 'todos' && item.kind !== typeFilter) return false;
      if (categoryFilter !== 'todas' && item.categoryKey !== categoryFilter) return false;
      if (statusFilter !== 'todas') {
        if (item.kind === 'document' && item.raw.conferenceStatus !== statusFilter) return false;
        if (item.kind === 'evidence') return false;
      }
      if (q) {
        const prop = propertyMap.get(item.propertyId);
        const hay = `${item.name} ${item.categoryLabel} ${item.origin} ${item.originalFileName || ''} ${prop?.title || ''} ${prop?.code || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allItems, propertyFilter, typeFilter, categoryFilter, statusFilter, search, propertyMap]);

  const allFilteredSelected =
    filteredItems.length > 0 && filteredItems.every((i) => selectedKeys.has(i.key));

  const toggleItem = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredItems.forEach((i) => next.delete(i.key));
      } else {
        filteredItems.forEach((i) => next.add(i.key));
      }
      return next;
    });
  };

  const selectByCategory = (catKey: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      filteredItems.filter((i) => i.categoryKey === catKey).forEach((i) => next.add(i.key));
      return next;
    });
  };

  const selectedItems = useMemo(
    () => allItems.filter((i) => selectedKeys.has(i.key)),
    [allItems, selectedKeys],
  );

  const uniqueCategoriesInFiltered = useMemo(() => {
    const map = new Map<string, string>();
    filteredItems.forEach((i) => map.set(i.categoryKey, i.categoryLabel));
    return Array.from(map.entries());
  }, [filteredItems]);

  const handleDownloadOne = async (item: UnifiedItem) => {
    setBanner(null);
    try {
      const blob = await loadOriginalFileBlob({
        storageBackend: item.storageBackend,
        storagePath: item.storagePath,
      });
      triggerBrowserDownload(blob, item.originalFileName || item.name);
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Arquivo indisponível.' });
    }
  };

  const handlePreviewOne = async (item: UnifiedItem) => {
    setBanner(null);
    try {
      const blob = await loadOriginalFileBlob({
        storageBackend: item.storageBackend,
        storagePath: item.storagePath,
      });
      const mime = item.mimeType || blob.type || 'application/octet-stream';
      const url = URL.createObjectURL(blob);
      if (mime.startsWith('text/')) {
        const text = (await blob.text()).slice(0, 12000);
        setPreview({ title: item.name, mimeType: mime, url, text, fileName: item.originalFileName || item.name });
      } else {
        setPreview({ title: item.name, mimeType: mime, url, fileName: item.originalFileName || item.name });
      }
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Não foi possível visualizar este arquivo.' });
    }
  };

  const handleBatchZip = async () => {
    if (selectedItems.length === 0) return;
    setBanner(null);
    const docs = selectedItems.filter((i): i is Extract<UnifiedItem, { kind: 'document' }> => i.kind === 'document').map((i) => i.raw);
    const evs = selectedItems.filter((i): i is Extract<UnifiedItem, { kind: 'evidence' }> => i.kind === 'evidence').map((i) => i.raw);
    const propIds = Array.from(new Set(selectedItems.map((i) => i.propertyId)));
    const singleProp = propIds.length === 1 ? propertyMap.get(propIds[0]) : undefined;

    try {
      const result = await buildDossierZip({
        property: singleProp,
        documents: docs,
        evidence: evs,
        includeIdentificationSummary: Boolean(singleProp),
        onProgress: (label, current, total) => setProgress({ label, current, total }),
      });
      triggerBrowserDownload(result.blob, result.fileName);

      if (singleProp) {
        try {
          await createDossierSnapshot(org.id, singleProp.id, {
            title: `Pacote ZIP — Central de Documentos (${result.packedCount} arquivo(s))`,
            exportType: 'zip',
            selectedDocumentIds: docs.map((d) => d.id),
            selectedEvidenceIds: evs.map((e) => e.id),
            selectedJobIds: [],
            itemCount: result.packedCount,
          });
        } catch {
          // secondary audit record
        }
      }

      if (result.skippedItems.length > 0) {
        setBanner({
          type: 'warn',
          text: `ZIP gerado com ${result.packedCount} arquivo(s) em ${result.foldersCreated.length} pasta(s). ${result.skippedItems.length} item(ns) não possuíam binário acessível (listados em INDICE_DOSSIE.txt).`,
        });
      } else {
        setBanner({
          type: 'ok',
          text: `Pacote ZIP gerado com ${result.packedCount} arquivo(s) originais em ${result.foldersCreated.join(', ')}.`,
        });
      }
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Erro ao gerar ZIP.' });
    } finally {
      setProgress(null);
    }
  };

  const handleConsolidatedPdf = async () => {
    if (selectedItems.length === 0) return;
    setBanner(null);
    setProgress({ label: 'Montando PDF consolidado...', current: 1, total: 2 });
    const docs = selectedItems.filter((i): i is Extract<UnifiedItem, { kind: 'document' }> => i.kind === 'document').map((i) => i.raw);
    const evs = selectedItems.filter((i): i is Extract<UnifiedItem, { kind: 'evidence' }> => i.kind === 'evidence').map((i) => i.raw);
    const propIds = Array.from(new Set(selectedItems.map((i) => i.propertyId)));
    const singleProp = propIds.length === 1 ? propertyMap.get(propIds[0]) : undefined;
    const relatedJobs = singleProp
      ? jobs.filter((j) => j.propertyId === singleProp.id)
      : jobs.filter((j) => propIds.includes(j.propertyId || ''));

    try {
      const pdf = await generateConsolidatedDossierPdf({
        organization: org,
        property: singleProp,
        docType: 'dossie_completo',
        documents: docs,
        evidence: evs,
        jobs: relatedJobs,
      });
      const fileSlug = singleProp ? singleProp.code || singleProp.id : 'SELECAO';
      pdf.save(`DOSSIE_CONSOLIDADO_${fileSlug}_${new Date().toISOString().slice(0, 10)}.pdf`);
      setBanner({
        type: 'ok',
        text: 'PDF consolidado gerado. Formatos não-PDF/imagem originais permanecem preservados no pacote ZIP.',
      });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Erro ao gerar PDF consolidado.' });
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            {properties.length === 1 && (
              <button
                type="button"
                onClick={() => onOpenPropertyDossier(properties[0])}
                className="text-[14px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                ← Voltar ao dossiê
              </button>
            )}
            <h1 className="font-display text-[30px] font-semibold text-[var(--text-primary)]">
              {properties.length === 1 ? 'Gestão documental' : 'Central de documentos'}
            </h1>
          </div>
          <p className="text-[15px] text-[var(--text-muted)] mt-1">
            {properties.length === 1
              ? `Documentos e evidências de ${properties[0].title}, com filtros e exportação em lote.`
              : 'Gerencie, filtre e exporte em lote documentos e evidências preservados nos seus formatos originais.'}
          </p>
        </div>
        <div className="text-[14px] text-[var(--text-muted)] tabular-nums">
          {allItems.length} item(ns) · {documents.length} doc(s) · {evidence.length} evidência(s)
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nome, arquivo ou imóvel..."
          className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-[15px]"
        />
        <select
          value={propertyFilter}
          onChange={(e) => setPropertyFilter(e.target.value)}
          className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-[15px]"
        >
          <option value="todos">Todos os imóveis</option>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code ? `${p.code} — ` : ''}{p.title}
            </option>
          ))}
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'todos' | 'document' | 'evidence')}
          className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-[15px]"
        >
          <option value="todos">Documentos e evidências</option>
          <option value="document">Apenas documentos</option>
          <option value="evidence">Apenas evidências</option>
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-[15px]"
        >
          <option value="todas">Todas as categorias</option>
          {(Object.keys(DOCUMENT_CATEGORY_LABELS) as PropertyDocumentCategory[]).map((cat) => (
            <option key={cat} value={cat}>
              {DOCUMENT_CATEGORY_LABELS[cat]}
            </option>
          ))}
          <option value="ev_fotografia">Evidência · Fotografia</option>
          <option value="ev_video">Evidência · Vídeo</option>
          <option value="ev_medicao">Evidência · Medição</option>
          <option value="ev_documento_campo">Evidência · Doc. de campo</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-[15px]"
        >
          <option value="todas">Todas as situações</option>
          <option value="conferido">Conferido</option>
          <option value="pendente">Pendente</option>
          <option value="inconsistente">Inconsistente</option>
          <option value="rascunho">Rascunho</option>
          <option value="emitido">Emitido</option>
          <option value="retificado">Retificado</option>
        </select>
      </div>

      {/* Category quick-select row */}
      {uniqueCategoriesInFiltered.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-[14px]">
          <span className="text-[var(--text-muted)]">Selecionar por categoria:</span>
          {uniqueCategoriesInFiltered.slice(0, 6).map(([catKey, catLabel]) => (
            <button
              key={catKey}
              type="button"
              onClick={() => selectByCategory(catKey)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer whitespace-nowrap shrink-0"
            >
              + {catLabel}
            </button>
          ))}
        </div>
      )}

      {/* Selection action bar */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-[15px]">
          <button
            type="button"
            onClick={toggleSelectAllFiltered}
            className="inline-flex items-center gap-2 text-[14px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {allFilteredSelected ? (
              <CheckSquare className="h-4 w-4 text-[var(--accent-primary-fg)]" />
            ) : (
              <Square className="h-4 w-4 text-[var(--text-muted)]" />
            )}
            Selecionar visíveis ({filteredItems.length})
          </button>
          <span className="text-[var(--border-strong)]">|</span>
          <span className="text-[14px] text-[var(--text-muted)] tabular-nums">
            <strong className="font-semibold text-[var(--text-primary)]">{selectedItems.length}</strong> selecionado(s)
          </span>
          {selectedItems.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedKeys(new Set())}
              className="text-[14px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Limpar seleção
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={selectedItems.length === 0 || Boolean(progress)}
            onClick={handleBatchZip}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileArchive className="h-3.5 w-3.5" />
            Baixar ZIP ({selectedItems.length})
          </button>
          <button
            type="button"
            disabled={selectedItems.length === 0 || Boolean(progress)}
            onClick={handleConsolidatedPdf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileText className="h-3.5 w-3.5" />
            PDF consolidado
          </button>
        </div>
      </div>

      {/* Progress */}
      {progress && (
        <div className="rounded-lg border border-[var(--status-info-border)] bg-[var(--accent-primary-soft)] px-4 py-3 space-y-1.5">
          <div className="flex items-center justify-between text-[14px] font-medium text-[var(--accent-primary-soft-fg)]">
            <span>{progress.label}</span>
            <span className="tabular-nums">
              {progress.current}/{progress.total || 1}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-[var(--bg-surface)] border border-[var(--status-info-border)] overflow-hidden">
            <div
              className="h-full bg-[var(--accent-primary)] transition-all"
              style={{ width: `${Math.min(100, Math.round((progress.current / Math.max(1, progress.total)) * 100))}%` }}
            />
          </div>
        </div>
      )}

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-2.5 text-[14px] ${
            banner.type === 'ok'
              ? 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]'
              : banner.type === 'warn'
                ? 'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]'
                : 'border-[var(--status-error-border)] bg-[var(--status-error-bg)] text-[var(--status-error-fg)]'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer shrink-0">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Items List */}
      {filteredItems.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center text-[15px] text-[var(--text-muted)]">
          Nenhum documento ou evidência corresponde aos filtros atuais. Adicione arquivos dentro do dossiê de um imóvel.
        </div>
      ) : (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)] overflow-hidden">
          {filteredItems.map((item) => {
            const prop = propertyMap.get(item.propertyId);
            const checked = selectedKeys.has(item.key);
            return (
              <div
                key={item.key}
                className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors ${
                  checked ? 'bg-[var(--accent-primary-soft)]' : 'hover:bg-[var(--bg-surface-hover)]'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => toggleItem(item.key)}
                    aria-label={`Selecionar ${item.name}`}
                    className="mt-0.5 cursor-pointer shrink-0"
                  >
                    {checked ? (
                      <CheckSquare className="h-4 w-4 text-[var(--accent-primary-fg)]" />
                    ) : (
                      <Square className="h-4 w-4 text-[var(--text-muted)]" />
                    )}
                  </button>
                  <div className="min-w-0 space-y-1">
                    <p className="text-[15px] font-medium text-[var(--text-primary)] truncate">{item.name}</p>
                    <p className="text-[14px] text-[var(--text-muted)] tabular-nums">
                      {item.categoryLabel} · {item.statusLabel}
                      {item.dateStr ? ` · ${item.dateStr}` : ''}
                      {item.fileSizeBytes ? ` · ${formatFileSize(item.fileSizeBytes)}` : ''}
                      {` · ${STORAGE_BACKEND_LABELS[item.storageBackend]}`}
                    </p>
                    {prop && (
                      <button
                        type="button"
                        onClick={() => onOpenPropertyDossier(prop)}
                        className="text-[14px] font-medium text-[var(--accent-primary-fg)] hover:underline cursor-pointer"
                      >
                        Imóvel: {prop.code ? `${prop.code} — ` : ''}{prop.title}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 pl-7 md:pl-0">
                  {item.storageBackend !== 'metadata_only' && item.storagePath ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handlePreviewOne(item)}
                        className="rounded border border-[var(--border-subtle)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                        title="Visualizar"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadOne(item)}
                        className="rounded border border-[var(--border-subtle)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                        title="Baixar original"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    </>
                  ) : (
                    <span className="text-[13px] text-[var(--text-muted)]">Somente registro</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Preview Modal */}
      {preview && (
        <div className="fixed inset-0 z-50 bg-[var(--bg-overlay)] flex items-center justify-center p-4">
          <div className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-subtle)] max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-[var(--text-primary)] truncate">{preview.title}</p>
                <p className="text-[14px] text-[var(--text-muted)] truncate">{preview.fileName}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={preview.url}
                  download={preview.fileName}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-2.5 py-1.5 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Baixar
                </a>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(preview.url);
                    setPreview(null);
                  }}
                  className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-[var(--bg-surface-subtle)] flex items-center justify-center">
              {preview.mimeType.startsWith('image/') ? (
                <img src={preview.url} alt={preview.title} className="max-h-[70vh] object-contain rounded" />
              ) : preview.mimeType === 'application/pdf' ? (
                <iframe src={preview.url} title={preview.title} className="w-full h-[70vh] rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)]" />
              ) : preview.text !== undefined ? (
                <pre className="w-full text-[14px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded p-4 whitespace-pre-wrap font-mono text-[var(--text-secondary)]">
                  {preview.text}
                </pre>
              ) : (
                <div className="text-center space-y-2 text-[15px] text-[var(--text-muted)] p-8">
                  <p>Pré-visualização não suportada pelo navegador ({preview.mimeType}).</p>
                  <p className="text-[14px] text-[var(--text-muted)]">Baixe o arquivo original para abri-lo no aplicativo apropriado.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
