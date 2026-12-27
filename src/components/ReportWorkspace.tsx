import { Download, FileCheck2, Lock, RotateCcw, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getDefaultTemplateForModality } from '../data/nativeTemplates';
import { generateTechnicalReportPdf } from '../engine/reportPdfEngine';
import { validateReportReadinessForEmission } from '../engine/dossierIntelligence';
import { buildDeterministicReportSections, buildReportProvenanceLedger } from '../engine/deterministicReportComposer';
import { discardPendingIssuedReportPdf, finalizeIssuedReportPdf, issueReportVersion, listReportVersions, listPropertyDocuments, listReports, saveReport, storeIssuedReportPdf } from '../lib/dataService';
import { hasPermission } from '../lib/rbac';
import { getSupabaseClient } from '../lib/supabase';
import {
  REPORT_STATUS_LABELS,
  type CalculationRecord,
  type Client,
  type InspectionFinding,
  type JobPhoto,
  type MarketSample,
  type MemberRole,
  type Organization,
  type Professional,
  type Property,
  type ReportSectionContent,
  type ReportTemplate,
  type ReportVersion,
  type TechnicalJob,
  type TechnicalReport,
} from '../types/domain';

interface ReportWorkspaceProps {
  org: Organization;
  role: MemberRole;
  job: TechnicalJob;
  client?: Client;
  property?: Property;
  responsible?: Professional;
  templates: ReportTemplate[];
  reports: TechnicalReport[];
  samples: MarketSample[];
  calculations: CalculationRecord[];
  findings: InspectionFinding[];
  photos: JobPhoto[];
  onRefresh: () => Promise<void>;
}

export function ReportWorkspace({
  org,
  role,
  job,
  client,
  property,
  responsible,
  templates,
  reports,
  samples,
  calculations,
  findings,
  photos,
  onRefresh,
}: ReportWorkspaceProps) {
  const existing = reports[0];
  const defaultTemplate =
    templates.find((t) => t.id === (existing?.templateId || job.templateId)) ||
    templates.find((template) => template.modality === job.modality && template.isActive !== false) ||
    getDefaultTemplateForModality(job.modality);

  const [selectedTemplateId, setSelectedTemplateId] = useState(defaultTemplate.id);
  const [title, setTitle] = useState(existing?.title ?? `${defaultTemplate.name} — ${job.title}`);
  const [sections, setSections] = useState<ReportSectionContent[]>(
    existing?.sections ?? defaultTemplate.sections,
  );
  const [conclusions, setConclusions] = useState(existing?.conclusions ?? '');
  const [artRrt, setArtRrt] = useState(existing?.artRrtNumber ?? job.artRrtNumber ?? responsible?.defaultArtRrt ?? '');
  const [versions, setVersions] = useState<ReportVersion[]>([]);
  const [rectifyReason, setRectifyReason] = useState('');
  const [showRectify, setShowRectify] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [aiWorkingSectionId, setAiWorkingSectionId] = useState<string | null>(null);
  const [aiSuggestion, setAiSuggestion] = useState<{ sectionId: string; text: string; evidenceCount: number; ragMode: string } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const composeSections = (template: ReportTemplate, documents: import('../types/domain').PropertyDocument[]) =>
    buildDeterministicReportSections({
      templateSections: template.sections,
      currentSections: sections,
      job,
      client,
      property,
      documents,
      samples,
      calculations,
      findings,
      photos,
      responsibleName: responsible?.name || existing?.responsibleName,
      responsibleCouncil: responsible ? `${responsible.councilType} ${responsible.registrationNumber}` : existing?.responsibleCouncil,
      artRrtNumber: artRrt.trim() || existing?.artRrtNumber || job.artRrtNumber,
      conclusions,
    });

  const canEditDraft = hasPermission(role, 'reports.edit_draft') && !existing?.locked;
  const canIssue = hasPermission(role, 'reports.approve_issue');

  useEffect(() => {
    if (existing) {
      setTitle(existing.title);
      setSections(existing.sections ?? defaultTemplate.sections);
      setConclusions(existing.conclusions ?? '');
      setArtRrt(existing.artRrtNumber ?? '');
      listReportVersions(org.id, job.id, existing.id).then(setVersions).catch(() => {});
    }
  }, [existing?.id, existing?.activeVersion, org.id, job.id]);

  const handleApplyTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    const tpl = templates.find((t) => t.id === tplId);
    if (tpl && !existing?.locked) {
      setSections(tpl.sections.map((s) => ({ ...s })));
      setTitle(`${tpl.name} — ${job.title}`);
    }
  };

  const handleSaveDraft = async (nextStatus?: TechnicalReport['status']) => {
    const tpl = templates.find((t) => t.id === selectedTemplateId) || defaultTemplate;
    setSaving(true);
    setFeedback(null);
    try {
      const documents = property ? await listPropertyDocuments(org.id, property.id) : [];
      const composedSections = composeSections(tpl, documents);
      setSections(composedSections);
      await saveReport(
        org.id,
        job.id,
        {
          title: title.trim(),
          templateId: tpl.id,
          templateVersion: tpl.version,
          normativeEdition: tpl.normativeEdition || existing?.normativeEdition,
          status: nextStatus ?? existing?.status ?? 'rascunho',
          activeVersion: existing?.activeVersion ?? 1,
          locked: existing?.locked ?? false,
          sections: composedSections,
          responsibleName: responsible?.name || existing?.responsibleName || '',
          responsibleCouncil: responsible
            ? `${responsible.councilType} ${responsible.registrationNumber}`
            : existing?.responsibleCouncil || '',
          artRrtNumber: artRrt.trim() || undefined,
          conclusions,
        },
        existing?.id,
      );
      setFeedback(nextStatus === 'em_revisao' ? 'Laudo enviado para revisão técnica.' : 'Rascunho do laudo salvo.');
      await onRefresh();
    } catch (err) {
      console.error(err);
      setFeedback('Erro ao salvar laudo.');
    } finally {
      setSaving(false);
    }
  };

  const handleIssue = async (nextStatus: 'emitido' | 'retificado', reason: string) => {
    if (!existing) {
      setFeedback('Salve o rascunho antes de emitir a versão imutável.');
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const tpl = templates.find((t) => t.id === selectedTemplateId) || defaultTemplate;
      const documents = property ? await listPropertyDocuments(org.id, property.id) : [];
      const composedSections = composeSections(tpl, documents);
      setSections(composedSections);
      const reportId = await saveReport(
        org.id,
        job.id,
        {
          title: title.trim(),
          templateId: tpl.id,
          templateVersion: tpl.version,
          normativeEdition: tpl.normativeEdition || existing.normativeEdition,
          status: existing.status,
          activeVersion: existing.activeVersion,
          locked: nextStatus === 'retificado',
          sections: composedSections,
          responsibleName: responsible?.name || existing.responsibleName || '',
          responsibleCouncil: responsible
            ? `${responsible.councilType} ${responsible.registrationNumber}`
            : existing.responsibleCouncil || '',
          artRrtNumber: artRrt.trim() || undefined,
          conclusions,
        },
        existing.id,
      );
      const persistedReport = (await listReports(org.id, job.id)).find((item) => item.id === reportId);
      if (!persistedReport) throw new Error('Não foi possível confirmar o rascunho salvo antes da emissão.');
      const readiness = {
        property,
        samples,
        hasSavedCalculation: calculations.length > 0,
        calculations,
        valuationMethod: job.valuationMethod ?? [...calculations].sort((a, b) => b.versionNumber - a.versionNumber)[0]?.method,
        modality: job.modality,
        findingsCount: findings.length,
        photoCount: photos.length,
        sections: composedSections,
        templateSections: tpl.sections,
        referenceDate: job.referenceDate,
        clientName: client?.name,
        objective: job.objective,
        purpose: job.purpose,
        responsibleName: responsible?.name || existing.responsibleName,
        responsibleCouncil: responsible ? `${responsible.councilType} ${responsible.registrationNumber}` : existing.responsibleCouncil,
        artRrtNumber: artRrt.trim() || existing.artRrtNumber || job.artRrtNumber,
      };
      const readinessResult = validateReportReadinessForEmission(readiness);
      if (!readinessResult.ready) {
        setFeedback(`Emissão bloqueada: ${readinessResult.blockers.join(' ')}`);
        return;
      }
      const versionNumber = nextStatus === 'emitido' ? 1 : persistedReport.activeVersion + 1;
      const issuedReport: TechnicalReport = {
        ...persistedReport,
        status: nextStatus,
        activeVersion: versionNumber,
        locked: true,
      };
      const issuedPdf = await generateTechnicalReportPdf({
        organization: org,
        job,
        report: issuedReport,
        client,
        property,
        samples,
        calculations,
        findings,
        photos,
        documents,
      });
      const issuedDocumentId = await storeIssuedReportPdf(org.id, job.id, property?.id, reportId, versionNumber, issuedPdf.output('blob'), {
        report: issuedReport,
        template: tpl,
        claimLedger: buildReportProvenanceLedger({
          sections: composedSections, job, client, property, documents, samples, calculations, findings, photos,
        }),
        job,
        property,
        client,
        samples,
        calculations,
        findings,
        photos: photos.map(({ dataUrl: _dataUrl, ...photo }) => photo),
        documents: documents.map(({ storagePath: _storagePath, ...document }) => document),
        referenceDate: job.referenceDate,
      });
      try {
        await issueReportVersion(org.id, job.id, persistedReport, nextStatus, reason, readiness);
      } catch (issueError) {
        await discardPendingIssuedReportPdf(org.id, issuedDocumentId, reportId, versionNumber);
        throw issueError;
      }
      await finalizeIssuedReportPdf(org.id, issuedDocumentId, reportId, versionNumber);
      setShowRectify(false);
      setRectifyReason('');
      setFeedback(
        nextStatus === 'emitido'
          ? 'Laudo emitido em versão imutável.'
          : 'Nova versão retificadora emitida e preservada.',
      );
      await onRefresh();
    } catch (err) {
      console.error(err);
      setFeedback('Sem permissão ou erro ao emitir versão do laudo.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportPdf = async () => {
    const tpl = templates.find((t) => t.id === selectedTemplateId) || defaultTemplate;
    const reportObj: TechnicalReport = existing ? { ...existing, templateId: tpl.id, templateVersion: tpl.version, normativeEdition: tpl.normativeEdition, sections } : {
      id: 'preview',
      title,
      templateId: tpl.id,
      templateVersion: tpl.version,
      normativeEdition: tpl.normativeEdition,
      status: 'rascunho',
      activeVersion: 1,
      locked: false,
      sections,
      responsibleName: responsible?.name,
      responsibleCouncil: responsible ? `${responsible.councilType} ${responsible.registrationNumber}` : undefined,
      artRrtNumber: artRrt,
      conclusions,
      createdBy: '',
    };
    const documents = property ? await listPropertyDocuments(org.id, property.id) : [];
    const composedSections = composeSections(tpl, documents);
    reportObj.sections = composedSections;
    setSections(composedSections);
    const pdf = await generateTechnicalReportPdf({
      organization: org,
      job,
      report: reportObj,
      client,
      property,
      samples,
      calculations,
      findings,
      photos,
      documents,
    });
    const safeName = (job.code || 'laudo').replace(/[^a-zA-Z0-9_-]/g, '_');
    pdf.save(`${safeName}_v${reportObj.activeVersion}.pdf`);
  };

  const handleAiSectionAssist = async (section: ReportSectionContent) => {
    setAiWorkingSectionId(section.id);
    setAiSuggestion(null);
    setAiError(null);
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (error || !token) throw new Error('Sessão autenticada indisponível. Entre novamente.');
      const records = [
        { id: job.id, sourceType: 'knowledge_document', sourceName: 'Cadastro do trabalho', title: job.title, content: JSON.stringify({ objective: job.objective, purpose: job.purpose, referenceDate: job.referenceDate, modality: job.modality, valuationMethod: job.valuationMethod, notes: job.notes, restrictions: job.restrictions }) },
        ...(client ? [{ id: client.id, sourceType: 'knowledge_document', sourceName: 'Contratante', title: client.name, content: JSON.stringify({ type: client.type, city: client.city, state: client.state }) }] : []),
        ...(property ? [{ id: property.id, sourceType: 'knowledge_document', sourceName: 'Imóvel', title: property.title, content: JSON.stringify({ category: property.category, type: property.propertyType, city: property.city, state: property.state, area: property.landArea, ruralAreaHa: property.ruralAreaHa, topography: property.topography, infrastructure: property.infrastructure, notes: property.notes }), propertyCategory: property.category, propertyType: property.propertyType, city: property.city, state: property.state }] : []),
        ...samples.filter((item) => !item.excluded && !item.isDemo).map((item) => ({ id: item.id, sourceType: 'market_sample', sourceName: item.source, title: item.code, content: JSON.stringify({ totalPrice: item.totalPrice, area: item.area, unitPrice: item.unitPrice, transactionType: item.transactionType, address: item.address, notes: item.notes }), dataNature: item.transactionType === 'transacao' ? 'transacao' : 'anuncio', propertyCategory: item.propertyCategory || property?.category, propertyType: item.propertyType || property?.propertyType, city: item.city || property?.city, state: item.state || property?.state, totalPrice: item.totalPrice, area: item.area, unitPrice: item.unitPrice, listingUrl: item.listingUrl, isDemo: false })),
        ...calculations.map((item) => ({ id: item.id, sourceType: 'knowledge_document', sourceName: 'Memória de cálculo', title: `Cálculo v${item.versionNumber}`, content: JSON.stringify({ method: item.method, modelName: item.modelName, estimatedValue: item.estimatedValue, estimatedUnitValue: item.estimatedUnitValue, results: item.results, parameters: item.parameters }) })),
        ...findings.map((item) => ({ id: item.id, sourceType: 'finding', sourceName: 'Constatação técnica', title: item.element || item.room, content: item.description, isDemo: false })),
      ].slice(0, 300);
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
      const ragResponse = await fetch('/api/rag/retrieve', { method: 'POST', headers, body: JSON.stringify({
        query: `Redação técnica da seção "${section.title}" do trabalho "${job.title}". ${section.content || ''}`.slice(0, 1000),
        records,
        options: { subjectCategory: property?.category, subjectType: property?.propertyType, subjectCity: property?.city, subjectState: property?.state, excludeDemo: true, topK: 12 },
      }) });
      const rag = await ragResponse.json().catch(() => ({})) as { mode?: string; chunks?: Array<{ id: string; sourceType: string; sourceName: string; title: string; content: string; score: number; listingUrl?: string }>; warnings?: string[]; error?: string };
      if (!ragResponse.ok) throw new Error(rag.error || 'Falha na recuperação de evidências.');
      const evidence = Array.isArray(rag.chunks) ? rag.chunks : [];
      const aiResponse = await fetch('/api/ai/assist', { method: 'POST', headers, body: JSON.stringify({
        task: 'livre',
        context: {
          trabalho: { id: job.id, titulo: job.title, modalidade: job.modality, objetivo: job.objective, finalidade: job.purpose, dataReferencia: job.referenceDate },
          imovel: property ? { id: property.id, categoria: property.category, tipo: property.propertyType, municipio: property.city, uf: property.state, areaTerreno: property.landArea, areaRuralHa: property.ruralAreaHa } : null,
          ultimoCalculo: calculations.length ? calculations.slice().sort((a, b) => b.versionNumber - a.versionNumber)[0] : null,
          amostrasResumo: evidence.filter((item) => item.sourceType === 'market_sample').map((item) => ({ id: item.id, fonte: item.sourceName, titulo: item.title, conteudo: item.content, score: item.score })),
          ocorrencias: findings.map((item) => ({ id: item.id, ambiente: item.room, elemento: item.element, descricao: item.description, tipo: item.statementType })),
          section: { id: section.id, title: section.title, existingText: section.content },
          retrievedEvidence: evidence.map((item) => ({ id: item.id, sourceType: item.sourceType, source: item.sourceName, title: item.title, content: item.content, score: item.score, url: item.listingUrl })),
          ragMode: rag.mode,
          ragWarnings: rag.warnings,
        },
        prompt: `Elabore uma minuta revisável apenas para a seção "${section.title}". Use exclusivamente fatos explícitos no contexto e nas evidências recuperadas. Não invente medições, documentos, normas, resultados, datas, produtividade, preços ou conclusões. Diferencie documentos, declarações, ofertas, transações e hipóteses. Se faltarem elementos, declare a lacuna. Retorne somente o texto sugerido. Texto-base: ${section.content || '(sem conteúdo)'}`,
      }) });
      const ai = await aiResponse.json().catch(() => ({})) as { text?: string; error?: string };
      if (!aiResponse.ok || !ai.text) throw new Error(ai.error || 'Assistente técnico indisponível.');
      setAiSuggestion({ sectionId: section.id, text: ai.text, evidenceCount: evidence.length, ragMode: rag.mode || 'indisponível' });
    } catch (error) {
      setAiError(error instanceof Error ? error.message : 'Falha ao consultar o assistente técnico.');
    } finally {
      setAiWorkingSectionId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[14px] text-[var(--text-muted)]">
            Status: {existing ? REPORT_STATUS_LABELS[existing.status] : 'Não salvo'} · Versão v{existing?.activeVersion ?? 1} · Modelo {existing?.templateId || selectedTemplateId}
            {existing?.locked ? ' · Bloqueado (imutável)' : ''}
          </p>
          <p className="text-[14px] text-[var(--text-muted)]">{existing?.normativeEdition || defaultTemplate.normativeEdition}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEditDraft && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveDraft()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                Salvar rascunho
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveDraft('em_revisao')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
              >
                Enviar para revisão
              </button>
            </>
          )}
          {canIssue && existing && !existing.locked && (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleIssue('emitido', 'Emissão oficial aprovada pelo revisor/administrador.')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#115E37] px-3.5 py-2 text-[14px] font-medium text-white hover:bg-[#0D4A2B] cursor-pointer"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              Emitir versão imutável
            </button>
          )}
          {canIssue && existing?.locked && (
            <button
              type="button"
              onClick={() => setShowRectify(!showRectify)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-2 text-[14px] font-medium text-[var(--status-warning-fg)] hover:brightness-95 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retificar
            </button>
          )}
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar PDF
          </button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-[var(--status-info-border)] bg-[var(--accent-primary-soft)] px-4 py-2.5 text-[14px] font-medium text-[var(--accent-primary-soft-fg)]">
          {feedback}
        </div>
      )}

      {showRectify && (
        <div className="rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-4 space-y-3">
          <p className="text-[14px] font-semibold text-[var(--status-warning-fg)]">Registrar retificação em nova versão imutável</p>
          <input
            value={rectifyReason}
            onChange={(e) => setRectifyReason(e.target.value)}
            placeholder="Justificativa técnica da retificação *"
            className="w-full rounded-lg border border-[var(--status-warning-border)] bg-[var(--bg-surface)] px-3 py-2 text-[14px]"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowRectify(false)} className="text-[14px] text-[var(--text-muted)] px-3 py-1.5 cursor-pointer">Cancelar</button>
            <button
              type="button"
              disabled={!rectifyReason.trim() || saving}
              onClick={() => handleIssue('retificado', rectifyReason.trim())}
              className="rounded-lg bg-[#9A5B0B] px-4 py-1.5 text-[14px] font-medium text-white hover:bg-[#7D4908] disabled:opacity-50 cursor-pointer"
            >
              Emitir retificação v{(existing?.activeVersion ?? 1) + 1}
            </button>
          </div>
        </div>
      )}

      {/* Header fields */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 grid sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-[14px] text-[var(--text-muted)] mb-1">Modelo documental</label>
          <select
            disabled={!!existing}
            value={selectedTemplateId}
            onChange={(e) => handleApplyTemplate(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} (v{t.version})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[14px] text-[var(--text-muted)] mb-1">Título do documento</label>
          <input
            disabled={!canEditDraft}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
          />
        </div>
        <div>
          <label className="block text-[14px] text-[var(--text-muted)] mb-1">ART / RRT</label>
          <input
            disabled={!canEditDraft}
            value={artRrt}
            onChange={(e) => setArtRrt(e.target.value)}
            placeholder="Número da anotação"
            className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono disabled:bg-[var(--bg-surface-subtle)]"
          />
        </div>
      </div>

      {/* Sections editor */}
      <div className="space-y-3">
        {sections.map((sec, idx) => (
          <div key={sec.id} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-[15px] font-semibold text-[var(--text-primary)]">
                {sec.number}. {sec.title}
              </h4>
              <div className="flex items-center gap-2">
                {sec.autoSource && <span className="text-[13px] text-[var(--text-muted)]">Composição determinística ({sec.autoSource.replace(/_/g, ' ')})</span>}
                {canEditDraft && <button type="button" disabled={saving || aiWorkingSectionId !== null} onClick={() => handleAiSectionAssist(sec)} className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-secondary)] disabled:opacity-50">{aiWorkingSectionId === sec.id ? 'Consultando fontes…' : 'Assistente técnico (RAG + IA)'}</button>}
              </div>
            </div>
            {aiError && aiWorkingSectionId === null && <p className="text-[13px] text-[var(--status-danger-fg)]">{aiError}</p>}
            {aiSuggestion?.sectionId === sec.id && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 space-y-2">
                <p className="text-[12px] text-[var(--text-muted)]">Minuta assistida · {aiSuggestion.evidenceCount} evidência(s) recuperada(s) · {aiSuggestion.ragMode}. Revisão obrigatória.</p>
                <pre className="whitespace-pre-wrap text-[13px] font-sans text-[var(--text-primary)]">{aiSuggestion.text}</pre>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setAiSuggestion(null)} className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-[13px]">Descartar</button>
                  <button type="button" disabled={!canEditDraft} onClick={() => { setSections((current) => current.map((item) => item.id === sec.id ? { ...item, content: aiSuggestion.text, generatedBy: 'manual' } : item)); setAiSuggestion(null); }} className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-[13px] font-medium text-white">Aplicar à seção</button>
                </div>
              </div>
            )}
            <textarea
              rows={3}
              disabled={!canEditDraft}
              value={sec.content}
              onChange={(e) => {
                const copy = [...sections];
                copy[idx] = { ...sec, content: e.target.value, generatedBy: 'manual' };
                setSections(copy);
              }}
              className="w-full rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-[15px] text-[var(--text-secondary)] leading-relaxed disabled:bg-[var(--bg-surface-subtle)]"
            />
          </div>
        ))}

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-2">
          <h4 className="text-[15px] font-semibold text-[var(--text-primary)]">Síntese conclusiva final</h4>
          <textarea
            rows={4}
            disabled={!canEditDraft}
            value={conclusions}
            onChange={(e) => setConclusions(e.target.value)}
            placeholder="Redija a conclusão técnica fundamentada exclusiva do responsável técnico..."
            className="w-full rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-[15px] text-[var(--text-secondary)] leading-relaxed disabled:bg-[var(--bg-surface-subtle)]"
          />
        </div>
      </div>

      {/* Immutable Version History */}
      {versions.length > 0 && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
          <h4 className="text-[15px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-2">
            <Lock className="h-4 w-4 text-[var(--text-muted)]" />
            Histórico imutável de versões emitidas
          </h4>
          <div className="divide-y divide-[var(--border-subtle)]">
            {versions.map((v) => (
              <div key={v.id} className="py-2.5 flex items-center justify-between text-[14px]">
                <div>
                  <p className="font-medium text-[var(--text-primary)]">
                    Versão v{v.versionNumber} · {v.status === 'emitido' ? 'Emitido' : 'Retificado'}
                  </p>
                  <p className="text-[var(--text-muted)]">{v.snapshotReason || 'Emissão registrada'}</p>
                </div>
                <span className="font-mono text-[var(--text-muted)]">{v.templateId} v{v.templateVersion}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
