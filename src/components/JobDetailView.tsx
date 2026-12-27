import { ArrowLeft } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  listCalculations,
  listFindings,
  listInspections,
  listPhotos,
  listReports,
  listSamples,
  updateJobPatch,
} from '../lib/dataService';
import { hasPermission } from '../lib/rbac';
import {
  MODALITY_LABELS,
  STATUS_LABELS,
  type CalculationRecord,
  type Client,
  type InspectionFinding,
  type InspectionRecord,
  type JobPhoto,
  type JobStatus,
  type MarketSample,
  type MemberRole,
  type Organization,
  type Professional,
  type Property,
  type ReportTemplate,
  type TechnicalJob,
  type TechnicalReport,
} from '../types/domain';
import { AssistantPanel } from './AssistantPanel';
import { InspectionWorkspace } from './InspectionWorkspace';
import { ReportWorkspace } from './ReportWorkspace';
import { ValuationWorkspace } from './ValuationWorkspace';

interface JobDetailViewProps {
  org: Organization;
  role: MemberRole;
  job: TechnicalJob;
  clients: Client[];
  properties: Property[];
  professionals: Professional[];
  templates: ReportTemplate[];
  onBack: () => void;
  onOpenPropertyDossier?: (property: Property) => void;
  onJobUpdated: () => Promise<void>;
  onQueueChanged: () => Promise<void>;
}

type JobTab = 'avaliacao' | 'vistoria' | 'laudo' | 'assistente';

export function JobDetailView({
  org,
  role,
  job,
  clients,
  properties,
  professionals,
  templates,
  onBack,
  onOpenPropertyDossier,
  onJobUpdated,
  onQueueChanged,
}: JobDetailViewProps) {
  const isValuation = job.modality === 'avaliacao_urbana' || job.modality === 'avaliacao_rural';
  const [tab, setTab] = useState<JobTab>(isValuation ? 'avaliacao' : 'vistoria');
  const [samples, setSamples] = useState<MarketSample[]>([]);
  const [calculations, setCalculations] = useState<CalculationRecord[]>([]);
  const [inspections, setInspections] = useState<InspectionRecord[]>([]);
  const [findings, setFindings] = useState<InspectionFinding[]>([]);
  const [photos, setPhotos] = useState<JobPhoto[]>([]);
  const [reports, setReports] = useState<TechnicalReport[]>([]);
  const [loading, setLoading] = useState(true);

  const client = clients.find((c) => c.id === job.clientId);
  const property = properties.find((p) => p.id === job.propertyId);
  const responsible = professionals.find((p) => p.id === job.responsibleProfId);
  const canWriteValuation = hasPermission(role, 'valuation.execute');
  const canApproveIssue = hasPermission(role, 'reports.approve_issue');
  const canDeleteInspectionItems = role !== 'colaborador' && hasPermission(role, 'reports.edit_draft');

  const loadJobData = useCallback(async () => {
    setLoading(true);
    try {
      const [smp, calc, insp, fnd, pho, rep] = await Promise.all([
        listSamples(org.id, job.id),
        listCalculations(org.id, job.id),
        listInspections(org.id, job.id),
        listFindings(org.id, job.id),
        listPhotos(org.id, job.id),
        listReports(org.id, job.id),
      ]);
      setSamples(smp);
      setCalculations(calc);
      setInspections(insp);
      setFindings(fnd);
      setPhotos(pho);
      setReports(rep);
    } catch (err) {
      console.error('Erro ao carregar dados do trabalho:', err);
    } finally {
      setLoading(false);
    }
  }, [org.id, job.id]);

  useEffect(() => {
    loadJobData();
  }, [loadJobData]);

  const handleStatusChange = async (status: JobStatus) => {
    await updateJobPatch(org.id, job.id, { status });
    await onJobUpdated();
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="border-b border-[var(--border-subtle)] pb-4 space-y-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar aos trabalhos
        </button>

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p className="text-[13px] font-medium text-[var(--text-muted)]">
              {job.code || job.id.slice(0, 8)} <span className="mx-1.5">·</span> {MODALITY_LABELS[job.modality]}
            </p>
            <h1 className="font-display text-[28px] font-semibold text-[var(--text-primary)] mt-0.5">{job.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[14px] text-[var(--text-secondary)]">
              <span><span className="text-[var(--text-muted)]">Contratante:</span> {client?.name || 'Não vinculado'}</span>
              <span>
                <span className="text-[var(--text-muted)]">Imóvel:</span>{' '}
                {property && onOpenPropertyDossier ? (
                  <button type="button" onClick={() => onOpenPropertyDossier(property)} className="font-medium text-[var(--accent-primary-fg)] hover:underline cursor-pointer">{property.title}</button>
                ) : property?.title || 'Não vinculado'}
              </span>
              {responsible && <span><span className="text-[var(--text-muted)]">Responsável:</span> {responsible.name}</span>}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <label className="text-[13px] font-medium text-[var(--text-muted)]">Status</label>
            <select
              value={job.status}
              onChange={(e) => handleStatusChange(e.target.value as JobStatus)}
              disabled={!hasPermission(role, 'reports.edit_draft')}
              className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-[14px] font-medium text-[var(--text-primary)]"
            >
              {(Object.keys(STATUS_LABELS) as JobStatus[]).map((st) => {
                const isRestricted = st === 'aprovado' || st === 'emitido' || st === 'retificado';
                return (
                  <option key={st} value={st} disabled={isRestricted && !canApproveIssue}>
                    {STATUS_LABELS[st]}
                  </option>
                );
              })}
            </select>
          </div>
        </div>
      </div>

      <div className="pt-1">
        <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Etapas do trabalho</p>
        <div className="flex overflow-x-auto gap-1 border-b border-[var(--border-subtle)]">
        {([
          ['avaliacao', 'Pesquisa e avaliação'],
          ['vistoria', 'Vistoria e perícia'],
          ['laudo', 'Laudo'],
          ['assistente', 'Assistente'],
        ] as Array<[JobTab, string]>).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-4 py-2.5 text-[14px] font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
              tab === id
                ? 'border-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {label}
          </button>
        ))}
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center text-[15px] text-[var(--text-muted)]">
          Carregando registros do trabalho...
        </div>
      ) : tab === 'avaliacao' ? (
        <ValuationWorkspace
          orgId={org.id}
          job={job}
          property={property}
          samples={samples}
          calculations={calculations}
          canWrite={canWriteValuation}
          onRefresh={loadJobData}
        />
      ) : tab === 'vistoria' ? (
        <InspectionWorkspace
          orgId={org.id}
          job={job}
          inspections={inspections}
          findings={findings}
          photos={photos}
          canDelete={canDeleteInspectionItems}
          onRefresh={loadJobData}
          onQueueChanged={onQueueChanged}
        />
      ) : tab === 'laudo' ? (
        <ReportWorkspace
          org={org}
          role={role}
          job={job}
          client={client}
          property={property}
          responsible={responsible}
          templates={templates}
          reports={reports}
          samples={samples}
          calculations={calculations}
          findings={findings}
          photos={photos}
          onRefresh={async () => {
            await loadJobData();
            await onJobUpdated();
          }}
        />
      ) : (
        <AssistantPanel
          orgId={org.id}
          job={job}
          property={property}
          samples={samples}
          calculations={calculations}
          findings={findings}
        />
      )}
    </div>
  );
}
