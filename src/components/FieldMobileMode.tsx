import { AlertTriangle, ArrowLeft, Camera, CheckSquare, RefreshCw, Save } from 'lucide-react';
import { useState } from 'react';
import {
  listFindings,
  listInspections,
  listPhotos,
  saveFinding,
  saveInspection,
  savePhoto,
} from '../lib/dataService';
import {
  detectSyncConflict,
  enqueueOfflineItem,
  removeOfflineItem,
  resolveConflictPayload,
  updateOfflineItem,
  type OfflineQueueItem,
} from '../lib/offlineSync';
import { toUserFriendlyError } from '../lib/userMessages';
import {
  MODALITY_LABELS,
  type CreateJobPhotoInput,
  type Property,
  type TechnicalJob,
} from '../types/domain';
import { useOnlineStatus } from './PWAInstallButton';

interface FieldMobileModeProps {
  orgId: string;
  jobs: TechnicalJob[];
  properties: Property[];
  queue: OfflineQueueItem[];
  initialJobId?: string;
  onBack?: () => void;
  onRefreshQueue: () => Promise<void>;
  onRefreshJobs: () => Promise<void>;
}

export function FieldMobileMode({
  orgId,
  jobs,
  properties,
  queue,
  initialJobId,
  onBack,
  onRefreshQueue,
  onRefreshJobs,
}: FieldMobileModeProps) {
  const isOnline = useOnlineStatus();
  const [selectedJobId, setSelectedJobId] = useState(initialJobId || jobs[0]?.id || '');
  const [room, setRoom] = useState('');
  const [note, setNote] = useState('');
  const [measurement, setMeasurement] = useState('');
  const [checkedItems, setCheckedItems] = useState<string[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const selectedJob = jobs.find((j) => j.id === selectedJobId);
  const selectedProp = properties.find((p) => p.id === selectedJob?.propertyId);

  const quickChecklist = [
    'Acesso e segurança verificados',
    'Medições básicas conferidas',
    'Fachadas fotografadas',
    'Ambientes internos inspecionados',
    'Ocorrências identificadas e numeradas',
  ];

  const makeLocalId = (prefix: string) => {
    const rand =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
        : Math.random().toString(36).slice(2, 14);
    return `${prefix}_${rand}`;
  };

  const handleQuickSaveNote = async () => {
    if (!selectedJobId || (!note.trim() && !measurement.trim() && checkedItems.length === 0)) return;
    const localEntityId = makeLocalId('fnd');
    const payload = {
      number: Date.now() % 1000,
      room: room.trim() || 'Registro de campo',
      element: 'Inspeção de campo',
      category: 'Constatação de campo',
      severity: 'media',
      statementType: 'constatacao',
      description: [
        note.trim(),
        checkedItems.length ? `Checklist: ${checkedItems.join('; ')}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      measurements: measurement.trim() || undefined,
      syncVersion: 1,
    };

    const persistOffline = async (prefixMsg: string) => {
      try {
        await enqueueOfflineItem({
          id: `field_${localEntityId}`,
          orgId,
          jobId: selectedJobId,
          entityType: 'finding',
          entityId: localEntityId,
          payload,
          baseSyncVersion: 0,
        });
        await onRefreshQueue();
        setFeedback(prefixMsg);
        setRoom('');
        setNote('');
        setMeasurement('');
        setCheckedItems([]);
      } catch (err) {
        console.error('Erro ao salvar anotação offline:', err);
        setFeedback(
          'Não foi possível guardar sua anotação neste aparelho. Mantenha esta tela aberta e tente novamente.',
        );
      }
    };

    if (!isOnline) {
      await persistOffline('Sem internet: anotação guardada neste aparelho e será enviada quando a rede voltar.');
      return;
    }

    try {
      await saveFinding(
        orgId,
        selectedJobId,
        payload as Parameters<typeof saveFinding>[2],
        localEntityId,
        { idempotentCreate: true },
      );
      setFeedback('Registro salvo com sucesso.');
      setRoom('');
      setNote('');
      setMeasurement('');
      setCheckedItems([]);
      await onRefreshJobs();
    } catch {
      await persistOffline('Oscilação de rede: registro guardado neste aparelho para envio automático.');
    }
  };

  const handleQuickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedJobId) return;
    const localPhotoId = makeLocalId('pho');
    try {
      const payload: CreateJobPhotoInput = {
        number: Date.now() % 1000,
        room: room.trim() || 'Campo',
        caption: note.trim() || `Foto de campo — ${new Date().toLocaleTimeString('pt-BR')}`,
        takenDate: new Date().toISOString().slice(0, 10),
        file,
        propertyId: selectedJobId,
      };
      if (isOnline) {
        try {
          await savePhoto(orgId, selectedJobId, payload, localPhotoId);
          setFeedback('Foto enviada e anexada ao trabalho.');
        } catch {
          await enqueueOfflineItem({
            id: `field_${localPhotoId}`,
            orgId,
            jobId: selectedJobId,
            entityType: 'photo',
            entityId: localPhotoId,
            payload: { ...payload } as Record<string, unknown>,
            baseSyncVersion: 0,
          });
          await onRefreshQueue();
          setFeedback('Oscilação de rede: foto guardada neste aparelho para envio posterior.');
        }
      } else {
        await enqueueOfflineItem({
          id: `field_${localPhotoId}`,
          orgId,
          jobId: selectedJobId,
          entityType: 'photo',
          entityId: localPhotoId,
          payload: { ...payload } as Record<string, unknown>,
          baseSyncVersion: 0,
        });
        await onRefreshQueue();
        setFeedback('Sem internet: foto guardada neste aparelho com segurança.');
      }
      e.target.value = '';
    } catch (err) {
      console.error('Erro ao salvar foto:', err);
      setFeedback(toUserFriendlyError(err, 'Não foi possível salvar esta fotografia.'));
    }
  };

  const handleSyncQueue = async () => {
    if (!isOnline || queue.length === 0) return;
    setSyncing(true);
    setFeedback(null);
    let synced = 0;
    let conflicts = 0;
    let errors = 0;

    for (const item of queue) {
      if (item.status === 'conflito') {
        conflicts++;
        continue;
      }
      try {
        if (item.entityType === 'inspection') {
          const serverList = await listInspections(item.orgId, item.jobId);
          const serverMatch = serverList.find((s) => s.id === item.entityId);
          if (serverMatch && detectSyncConflict(item.baseSyncVersion, serverMatch.syncVersion)) {
            await updateOfflineItem({
              ...item,
              status: 'conflito',
              conflictServerVersion: serverMatch.syncVersion,
              conflictMessage: 'Esta vistoria também foi alterada em outro aparelho.',
            });
            conflicts++;
            continue;
          }
          await saveInspection(
            item.orgId,
            item.jobId,
            item.payload as Parameters<typeof saveInspection>[2],
            serverMatch ? item.entityId : undefined,
          );
        } else if (item.entityType === 'finding') {
          const serverList = await listFindings(item.orgId, item.jobId);
          const serverMatch = serverList.find((s) => s.id === item.entityId);
          const serverVer = serverMatch?.syncVersion ?? 1;
          if (serverMatch && detectSyncConflict(item.baseSyncVersion, serverVer)) {
            await updateOfflineItem({
              ...item,
              status: 'conflito',
              conflictServerVersion: serverVer,
              conflictMessage: 'Esta constatação também foi atualizada online. Escolha como manter os dados.',
            });
            conflicts++;
            continue;
          }
          await saveFinding(
            item.orgId,
            item.jobId,
            item.payload as Parameters<typeof saveFinding>[2],
            item.entityId,
            { idempotentCreate: !serverMatch },
          );
        } else if (item.entityType === 'photo') {
          const serverList = await listPhotos(item.orgId, item.jobId);
          const serverMatch = serverList.find((s) => s.id === item.entityId);
          if (serverMatch) {
            await removeOfflineItem(item.id);
            synced++;
            continue;
          }
          await savePhoto(
            item.orgId,
            item.jobId,
            item.payload as unknown as Parameters<typeof savePhoto>[2],
            item.entityId,
          );
        }
        await removeOfflineItem(item.id);
        synced++;
      } catch (err) {
        errors++;
        console.error('Erro ao sincronizar item:', err);
      }
    }

    await onRefreshQueue();
    await onRefreshJobs();
    setSyncing(false);
    setFeedback(
      `${synced} item(ns) enviado(s)` +
        (conflicts ? ` · ${conflicts} aguardando sua escolha` : '') +
        (errors ? ` · ${errors} mantido(s) neste aparelho` : '') +
        '.',
    );
  };

  const handleResolveConflict = async (
    item: OfflineQueueItem,
    strategy: 'use_local' | 'keep_server' | 'merge_notes',
  ) => {
    try {
      if (item.entityType === 'finding') {
        const serverList = await listFindings(item.orgId, item.jobId);
        const serverMatch = serverList.find((s) => s.id === item.entityId);
        if (strategy === 'keep_server' || !serverMatch) {
          await removeOfflineItem(item.id);
        } else {
          const merged = resolveConflictPayload(
            item.payload,
            serverMatch as unknown as Record<string, unknown>,
            strategy,
            serverMatch.syncVersion ?? 1,
          );
          await saveFinding(
            item.orgId,
            item.jobId,
            merged as Parameters<typeof saveFinding>[2],
            serverMatch.id,
          );
          await removeOfflineItem(item.id);
        }
      } else {
        const serverList = await listInspections(item.orgId, item.jobId);
        const serverMatch = serverList.find((s) => s.id === item.entityId);
        if (strategy === 'keep_server' || !serverMatch) {
          await removeOfflineItem(item.id);
        } else {
          const merged = resolveConflictPayload(
            item.payload,
            serverMatch as unknown as Record<string, unknown>,
            strategy,
            serverMatch.syncVersion,
          );
          await saveInspection(
            item.orgId,
            item.jobId,
            merged as Parameters<typeof saveInspection>[2],
            serverMatch.id,
          );
          await removeOfflineItem(item.id);
        }
      }
      await onRefreshQueue();
      setFeedback('Divergência resolvida mantendo suas anotações seguras.');
    } catch (err) {
      console.error('Erro ao resolver conflito:', err);
      setFeedback(toUserFriendlyError(err, 'Não foi possível concluir a revisão agora.'));
    }
  };

  return (
    <div className="space-y-5 max-w-2xl mx-auto">
      <div className="border-b border-line pb-4 flex items-center justify-between gap-4">
        <div>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Voltar ao trabalho
            </button>
          )}
          <h1 className="font-display text-2xl font-semibold text-ink">Captura de campo</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Registre fotos, medições e observações no local. Mesmo sem internet, tudo fica salvo com segurança.
          </p>
        </div>
        <button
          type="button"
          disabled={!isOnline || syncing || queue.length === 0}
          onClick={() => void handleSyncQueue()}
          className="bt-btn bt-btn-secondary text-xs shrink-0"
        >
          <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
          Enviar ({queue.length})
        </button>
      </div>

      {feedback && (
        <div className="rounded-lg border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-4 py-3 text-xs font-medium text-[var(--status-info-fg)]">
          {feedback}
        </div>
      )}

      {/* Conflict Resolution Panel */}
      {queue.filter((i) => i.status === 'conflito').length > 0 && (
        <div className="rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-4 space-y-3">
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--status-warning-fg)]">
            <AlertTriangle className="h-4 w-4" />
            Registros que precisam da sua revisão
          </p>
          {queue
            .filter((i) => i.status === 'conflito')
            .map((item) => (
              <div key={item.id} className="rounded-lg bg-surface border border-line p-3 space-y-2 text-xs">
                <p className="font-medium text-ink">{item.conflictMessage}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleResolveConflict(item, 'merge_notes')}
                    className="rounded-lg bg-brand px-3 py-2 text-white font-medium min-h-[40px] cursor-pointer"
                  >
                    Unir anotações
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleResolveConflict(item, 'use_local')}
                    className="rounded-lg border border-line-strong bg-surface px-3 py-2 text-ink font-medium min-h-[40px] cursor-pointer"
                  >
                    Usar deste aparelho
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleResolveConflict(item, 'keep_server')}
                    className="rounded-lg border border-line-strong bg-surface px-3 py-2 text-ink font-medium min-h-[40px] cursor-pointer"
                  >
                    Manter versão online
                  </button>
                </div>
              </div>
            ))}
        </div>
      )}

      {/* Field Capture Card */}
      <div className="rounded-xl border border-line bg-surface p-5 space-y-4">
        <div>
          <label className="block text-xs font-medium text-ink-secondary mb-1.5">
            Trabalho ativo
          </label>
          <select
            value={selectedJobId}
            onChange={(e) => setSelectedJobId(e.target.value)}
            className="bt-input min-h-[46px]"
          >
            <option value="">Selecione um trabalho</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.code || 'TRB'} — {j.title}
              </option>
            ))}
          </select>
          {selectedJob && (
            <p className="mt-2 text-xs text-ink-muted">
              {MODALITY_LABELS[selectedJob.modality]}
              {selectedProp ? ` · ${selectedProp.address || selectedProp.city}` : ''}
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-ink-secondary mb-1.5">
            Ambiente ou setor
          </label>
          <input
            value={room}
            onChange={(e) => setRoom(e.target.value)}
            placeholder="Ex.: Sala, Fachada Sul, Cobertura..."
            className="bt-input min-h-[46px]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-ink-secondary mb-1.5">
            Anotação técnica
          </label>
          <textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Descreva objetivamente o que foi observado no local..."
            className="bt-input"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-ink-secondary mb-1.5">
            Medições
          </label>
          <input
            value={measurement}
            onChange={(e) => setMeasurement(e.target.value)}
            placeholder="Ex.: Abertura 0,3 mm · Comprimento 1,2 m"
            className="bt-input min-h-[46px] font-mono"
          />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-ink-secondary inline-flex items-center gap-1.5">
            <CheckSquare className="h-3.5 w-3.5" /> Checklist rápido
          </p>
          {quickChecklist.map((label) => {
            const active = checkedItems.includes(label);
            return (
              <label
                key={label}
                className={`flex items-center gap-3 rounded-lg border px-3.5 min-h-[46px] text-sm cursor-pointer transition-colors ${
                  active
                    ? 'border-brand bg-brand-soft text-ink'
                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-hover'
                }`}
              >
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() =>
                    setCheckedItems((prev) =>
                      prev.includes(label) ? prev.filter((i) => i !== label) : [...prev, label],
                    )
                  }
                  className="h-4 w-4 accent-[var(--accent-primary)]"
                />
                {label}
              </label>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-3 pt-2">
          <label className="bt-btn bt-btn-secondary min-h-[48px] text-sm cursor-pointer">
            <Camera className="h-4 w-4" />
            Fotografar
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handleQuickPhoto(e)}
              className="hidden"
            />
          </label>
          <button
            type="button"
            disabled={!selectedJobId}
            onClick={() => void handleQuickSaveNote()}
            className="bt-btn bt-btn-primary min-h-[48px] text-sm"
          >
            <Save className="h-4 w-4" />
            {isOnline ? 'Salvar' : 'Salvar offline'}
          </button>
        </div>
      </div>

      {/* Local Queue */}
      {queue.length > 0 && (
        <div className="rounded-xl border border-line bg-surface p-4 space-y-2">
          <p className="text-xs font-semibold text-ink">
            Aguardando envio ({queue.length})
          </p>
          {queue.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between text-xs py-2 border-t border-line text-ink-secondary"
            >
              <span>
                {item.entityType === 'photo'
                  ? 'Fotografia'
                  : item.entityType === 'inspection'
                    ? 'Vistoria'
                    : 'Anotação'}{' '}
                · {item.status === 'conflito' ? 'Precisa de revisão' : 'Aguardando rede'}
              </span>
              <span className="font-mono text-ink-muted tabular-nums">
                {item.createdAtIso.slice(11, 19)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
