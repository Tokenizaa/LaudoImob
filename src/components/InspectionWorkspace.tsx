import { Camera, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  deleteFinding,
  deletePhoto,
  saveFinding,
  saveInspection,
  savePhoto,
} from '../lib/dataService';
import { enqueueOfflineItem } from '../lib/offlineSync';
import {
  SEVERITY_LABELS,
  type ChecklistItem,
  type InspectionFinding,
  type InspectionRecord,
  type JobPhoto,
  type SeverityLevel,
  type StatementType,
  type TechnicalJob,
} from '../types/domain';
import { useOnlineStatus } from './PWAInstallButton';

interface InspectionWorkspaceProps {
  orgId: string;
  job: TechnicalJob;
  inspections: InspectionRecord[];
  findings: InspectionFinding[];
  photos: JobPhoto[];
  canDelete?: boolean;
  onRefresh: () => Promise<void>;
  onQueueChanged: () => Promise<void>;
}

const DEFAULT_CHECKLIST: ChecklistItem[] = [
  { id: 'ck1', category: 'Estrutura', label: 'Pilares, vigas e lajes aparentes', checked: false },
  { id: 'ck2', category: 'Vedação', label: 'Alvenarias, juntas e revestimentos internos/externos', checked: false },
  { id: 'ck3', category: 'Impermeabilização', label: 'Coberturas, rufos, áreas molhadas e subsolo', checked: false },
  { id: 'ck4', category: 'Esquadrias', label: 'Caixilhos, vidros, vedações e funcionamento', checked: false },
  { id: 'ck5', category: 'Instalações', label: 'Sinais aparentes em elétrica e hidrossanitária', checked: false },
];

export function InspectionWorkspace({
  orgId,
  job,
  inspections,
  findings,
  photos,
  canDelete = true,
  onRefresh,
  onQueueChanged,
}: InspectionWorkspaceProps) {
  const isOnline = useOnlineStatus();
  const currentInsp = inspections[0];

  const [title, setTitle] = useState(currentInsp?.title ?? `Vistoria — ${job.title}`);
  const [inspectionDate, setInspectionDate] = useState(
    currentInsp?.inspectionDate ?? new Date().toISOString().slice(0, 10),
  );
  const [weather, setWeather] = useState(currentInsp?.weather ?? 'Tempo firme / boa visibilidade');
  const [participants, setParticipants] = useState(currentInsp?.participants ?? '');
  const [measurements, setMeasurements] = useState(currentInsp?.measurements ?? '');
  const [generalNotes, setGeneralNotes] = useState(currentInsp?.generalNotes ?? '');
  const [checklist, setChecklist] = useState<ChecklistItem[]>(
    currentInsp?.checklist ?? DEFAULT_CHECKLIST,
  );

  // Finding form
  const [fnd, setFnd] = useState({
    room: '',
    element: '',
    category: 'Fissura / Trinca',
    severity: 'media' as SeverityLevel,
    statementType: 'constatacao' as StatementType,
    description: '',
    technicalNote: '',
    recommendation: '',
    measurements: '',
  });

  // Photo form
  const [photoRoom, setPhotoRoom] = useState('');
  const [photoCaption, setPhotoCaption] = useState('');
  const [linkedFindingId, setLinkedFindingId] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSaveInspection = async () => {
    setSaving(true);
    setFeedback(null);
    const nextVersion = (currentInsp?.syncVersion ?? 0) + 1;
    const payload = {
      title: title.trim() || `Vistoria — ${job.title}`,
      inspectionDate,
      weather,
      participants,
      measurements,
      generalNotes,
      checklist,
      syncVersion: nextVersion,
    };

    try {
      if (!isOnline) {
        await enqueueOfflineItem({
          id: `off_insp_${Date.now()}`,
          orgId,
          jobId: job.id,
          entityType: 'inspection',
          entityId: currentInsp?.id || `insp_${Date.now()}`,
          payload,
          baseSyncVersion: currentInsp?.syncVersion ?? 0,
        });
        await onQueueChanged();
        setFeedback('Offline: registro de vistoria salvo na fila local para sincronização.');
      } else {
        await saveInspection(orgId, job.id, payload, currentInsp?.id);
        setFeedback('Dados da vistoria salvos.');
        await onRefresh();
      }
    } catch (err) {
      console.error(err);
      setFeedback('Erro ao salvar dados da vistoria.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddFinding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fnd.room.trim() || !fnd.description.trim()) return;
    setSaving(true);
    setFeedback(null);
    const payload = {
      number: findings.length + 1,
      room: fnd.room.trim(),
      element: fnd.element.trim() || 'Elemento geral',
      category: fnd.category,
      severity: fnd.severity,
      statementType: fnd.statementType,
      description: fnd.description.trim(),
      technicalNote: fnd.technicalNote.trim() || undefined,
      recommendation: fnd.recommendation.trim() || undefined,
      measurements: fnd.measurements.trim() || undefined,
      syncVersion: 1,
    };
    try {
      if (!isOnline) {
        await enqueueOfflineItem({
          id: `off_fnd_${Date.now()}`,
          orgId,
          jobId: job.id,
          entityType: 'finding',
          entityId: `fnd_${Date.now()}`,
          payload,
          baseSyncVersion: 0,
        });
        await onQueueChanged();
        setFeedback('Offline: ocorrência adicionada à fila local.');
      } else {
        await saveFinding(orgId, job.id, payload);
        setFeedback('Ocorrência registrada com sucesso.');
        await onRefresh();
      }
      setFnd({
        ...fnd,
        room: '',
        element: '',
        description: '',
        technicalNote: '',
        recommendation: '',
        measurements: '',
      });
    } catch (err) {
      console.error(err);
      setFeedback('Erro ao salvar ocorrência.');
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaving(true);
    setFeedback(null);
    try {
      const payload = {
        number: photos.length + 1,
        room: photoRoom.trim() || 'Ambiente não especificado',
        caption: photoCaption.trim() || file.name,
        takenDate: new Date().toISOString().slice(0, 10),
        findingId: linkedFindingId || undefined,
        file,
        propertyId: job.propertyId || job.id,
      };
      if (!isOnline) {
        await enqueueOfflineItem({
          id: `off_pho_${Date.now()}`,
          orgId,
          jobId: job.id,
          entityType: 'photo',
          entityId: `pho_${Date.now()}`,
          payload,
          baseSyncVersion: 0,
        });
        await onQueueChanged();
        setFeedback('Offline: foto salva na fila local para upload.');
      } else {
        await savePhoto(orgId, job.id, payload);
        setFeedback('Fotografia enviada para o Storage e vinculada ao trabalho.');
        await onRefresh();
      }
      setPhotoRoom('');
      setPhotoCaption('');
      e.target.value = '';
    } catch (err) {
      console.error(err);
      setFeedback('Não foi possível processar a fotografia.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="rounded-lg border border-[var(--status-info-border)] bg-[var(--accent-primary-soft)] px-4 py-2.5 text-[14px] font-medium text-[var(--accent-primary-soft-fg)]">
          {feedback}
        </div>
      )}

      {/* Inspection Metadata & Checklist */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">Registro de diligência / vistoria</h3>
            <p className="text-[14px] text-[var(--text-muted)]">ABNT NBR 13752 · Versão de sincronização v{currentInsp?.syncVersion ?? 0}</p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveInspection}
            className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Salvando...' : isOnline ? 'Salvar vistoria' : 'Salvar offline'}
          </button>
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[14px] text-[var(--text-muted)] mb-1">Título da vistoria</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]" />
          </div>
          <div>
            <label className="block text-[14px] text-[var(--text-muted)] mb-1">Data</label>
            <input type="date" value={inspectionDate} onChange={(e) => setInspectionDate(e.target.value)} className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono" />
          </div>
          <div>
            <label className="block text-[14px] text-[var(--text-muted)] mb-1">Condições climáticas</label>
            <input value={weather} onChange={(e) => setWeather(e.target.value)} className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[14px] text-[var(--text-muted)] mb-1">Participantes</label>
            <input value={participants} onChange={(e) => setParticipants(e.target.value)} placeholder="Nomes e vínculos presentes" className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]" />
          </div>
        </div>

        <div>
          <p className="text-[14px] font-medium text-[var(--text-secondary)] mb-2">Checklist de verificação</p>
          <div className="grid sm:grid-cols-2 gap-2">
            {checklist.map((item, idx) => (
              <label key={item.id} className="flex items-start gap-2.5 rounded-lg border border-[var(--border-subtle)] px-3 py-2.5 text-[14px] cursor-pointer hover:bg-[var(--bg-surface-hover)]">
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={() => {
                    const copy = [...checklist];
                    copy[idx] = { ...item, checked: !item.checked };
                    setChecklist(copy);
                  }}
                  className="mt-0.5 accent-blue-700"
                />
                <span>
                  <span className="font-medium text-[var(--text-primary)]">{item.category}</span>
                  <span className="block text-[var(--text-muted)]">{item.label}</span>
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[14px] text-[var(--text-muted)] mb-1">Medições de campo</label>
            <textarea rows={2} value={measurements} onChange={(e) => setMeasurements(e.target.value)} placeholder="Aberturas de fissuras, cotas, umidade relativa..." className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]" />
          </div>
          <div>
            <label className="block text-[14px] text-[var(--text-muted)] mb-1">Observações gerais e limitações de acesso</label>
            <textarea rows={2} value={generalNotes} onChange={(e) => setGeneralNotes(e.target.value)} className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]" />
          </div>
        </div>
      </div>

      {/* Findings Form & List */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-5">
        <div>
          <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">Constatações e manifestações patológicas</h3>
          <p className="text-[14px] text-[var(--text-muted)]">
            Separe rigorosamente fatos observados (constatação) de hipóteses técnicas a investigar.
          </p>
        </div>

        <form onSubmit={handleAddFinding} className="grid sm:grid-cols-3 gap-3 border-b border-[var(--border-subtle)] pb-5">
          <input required value={fnd.room} onChange={(e) => setFnd({ ...fnd, room: e.target.value })} placeholder="Ambiente / Fachada *" className="rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]" />
          <input value={fnd.element} onChange={(e) => setFnd({ ...fnd, element: e.target.value })} placeholder="Elemento construtivo" className="rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]" />
          <select value={fnd.category} onChange={(e) => setFnd({ ...fnd, category: e.target.value })} className="rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]">
            <option>Fissura / Trinca</option>
            <option>Infiltração / Umidade</option>
            <option>Deformação</option>
            <option>Dano estrutural</option>
            <option>Acabamento / Revestimento</option>
            <option>Não conformidade</option>
          </select>
          <select value={fnd.severity} onChange={(e) => setFnd({ ...fnd, severity: e.target.value as SeverityLevel })} className="rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]">
            <option value="baixa">Severidade: Baixa</option>
            <option value="media">Severidade: Média</option>
            <option value="alta">Severidade: Alta</option>
            <option value="critica">Severidade: Crítica</option>
          </select>
          <select value={fnd.statementType} onChange={(e) => setFnd({ ...fnd, statementType: e.target.value as StatementType })} className="rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]">
            <option value="constatacao">Natureza: Constatação (fato observado)</option>
            <option value="hipotese">Natureza: Hipótese (a verificar)</option>
          </select>
          <input value={fnd.measurements} onChange={(e) => setFnd({ ...fnd, measurements: e.target.value })} placeholder="Medição / abertura" className="rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px] font-mono" />
          <textarea required rows={2} value={fnd.description} onChange={(e) => setFnd({ ...fnd, description: e.target.value })} placeholder="Descrição técnica objetiva da ocorrência *" className="sm:col-span-3 rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]" />
          <input value={fnd.technicalNote} onChange={(e) => setFnd({ ...fnd, technicalNote: e.target.value })} placeholder="Nota técnica / hipótese causal (opcional)" className="sm:col-span-2 rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]" />
          <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer">
            <Plus className="h-3.5 w-3.5" />
            Registrar item
          </button>
        </form>

        <div className="divide-y divide-[var(--border-subtle)]">
          {findings.length === 0 ? (
            <p className="py-4 text-[14px] text-[var(--text-muted)]">Nenhuma ocorrência registrada.</p>
          ) : (
            findings.map((item, idx) => (
              <div key={item.id} className="py-3 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-[14px] text-[var(--text-muted)]">
                    Item {item.number ?? idx + 1} · {item.category} · {item.statementType === 'hipotese' ? 'Hipótese' : 'Constatação'} · Severidade {SEVERITY_LABELS[item.severity]}
                  </p>
                  <p className="text-[15px] font-medium text-[var(--text-primary)]">
                    {item.room} — {item.element}
                  </p>
                  <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed">{item.description}</p>
                  {item.technicalNote && <p className="text-[14px] text-[var(--text-muted)]">Nota: {item.technicalNote}</p>}
                  {item.measurements && <p className="text-[14px] font-mono text-[var(--text-muted)]">Medição: {item.measurements}</p>}
                </div>
                {canDelete && (
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteFinding(orgId, job.id, item.id);
                      await onRefresh();
                    }}
                    aria-label="Excluir ocorrência"
                    className="text-[var(--text-muted)] hover:text-[var(--status-error-fg)] p-1 cursor-pointer shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Photographic Annex */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div>
          <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">Registro fotográfico numerado</h3>
          <p className="text-[14px] text-[var(--text-muted)]">
            Capture diretamente pela câmera do celular ou anexe imagens. Compressão automática aplicada para uso offline.
          </p>
        </div>

        <div className="grid sm:grid-cols-4 gap-3 items-end">
          <input value={photoRoom} onChange={(e) => setPhotoRoom(e.target.value)} placeholder="Ambiente / Local" className="rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]" />
          <input value={photoCaption} onChange={(e) => setPhotoCaption(e.target.value)} placeholder="Legenda técnica" className="rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]" />
          <select value={linkedFindingId} onChange={(e) => setLinkedFindingId(e.target.value)} className="rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[14px]">
            <option value="">Sem item vinculado</option>
            {findings.map((f, i) => (
              <option key={f.id} value={f.id}>Item #{f.number ?? i + 1} — {f.room}</option>
            ))}
          </select>
          <label className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer min-h-[38px]">
            <Camera className="h-4 w-4" />
            Fotografar / Anexar
            <input type="file" accept="image/*" capture="environment" onChange={handlePhotoUpload} className="hidden" />
          </label>
        </div>

        {photos.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--border-subtle)] p-6 flex flex-col sm:flex-row items-center gap-4 bg-[var(--bg-surface-subtle)]">
            <img
              src="/src/assets/images/inspection_facade_demo_1797737137078.jpg"
              alt="Referência visual ilustrativa de documentação de fissura"
              referrerPolicy="no-referrer"
              className="h-24 w-32 object-cover rounded-lg border border-[var(--border-subtle)] shrink-0"
            />
            <div className="text-[14px] text-[var(--text-muted)]">
              <p className="font-medium text-[var(--text-primary)]">Nenhuma fotografia anexada a este trabalho ainda.</p>
              <p className="mt-1">Exemplo ilustrativo ao lado. Utilize o botão acima para registrar fotos reais numeradas automaticamente.</p>
            </div>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {photos.map((p, idx) => (
              <div key={p.id} className="rounded-lg border border-[var(--border-subtle)] overflow-hidden bg-[var(--bg-surface)]">
                <img src={p.dataUrl} alt={p.caption} className="aspect-[4/3] w-full object-cover bg-[var(--bg-surface-subtle)]" />
                <div className="p-3 flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                      Foto {String(p.number ?? idx + 1).padStart(2, '0')} · {p.room}
                    </p>
                    <p className="text-[14px] text-[var(--text-muted)] mt-0.5">{p.caption}</p>
                    <p className="text-[13px] font-mono text-[var(--text-muted)] mt-1">{p.takenDate}</p>
                  </div>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deletePhoto(orgId, job.id, p.id);
                        await onRefresh();
                      }}
                      className="text-[var(--text-muted)] hover:text-[var(--status-error-fg)] p-1 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
