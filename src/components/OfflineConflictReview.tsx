import { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';
import {
  listFindings,
  listInspections,
  saveFinding,
  saveInspection,
} from '../lib/dataService';
import {
  removeOfflineItem,
  resolveConflictPayload,
  type OfflineQueueItem,
} from '../lib/offlineSync';

interface OfflineConflictReviewProps {
  items: OfflineQueueItem[];
  onResolved: () => Promise<void>;
}

export function OfflineConflictReview({ items, onResolved }: OfflineConflictReviewProps) {
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const conflicts = items.filter((item) => item.status === 'conflito');
  if (conflicts.length === 0) return null;

  const resolve = async (
    item: OfflineQueueItem,
    strategy: 'use_local' | 'keep_server' | 'merge_notes',
  ) => {
    setBusyId(item.id);
    try {
      if (item.entityType === 'finding') {
        const serverItems = await listFindings(item.orgId, item.jobId);
        const server = serverItems.find((entry) => entry.id === item.entityId);
        if (strategy === 'keep_server') {
          await removeOfflineItem(item.id);
        } else if (server) {
          const merged = resolveConflictPayload(
            item.payload,
            server as unknown as Record<string, unknown>,
            strategy,
            server.syncVersion ?? 1,
          );
          await saveFinding(
            item.orgId,
            item.jobId,
            merged as Parameters<typeof saveFinding>[2],
            server.id,
          );
          await removeOfflineItem(item.id);
        }
      } else if (item.entityType === 'inspection') {
        const serverItems = await listInspections(item.orgId, item.jobId);
        const server = serverItems.find((entry) => entry.id === item.entityId);
        if (strategy === 'keep_server') {
          await removeOfflineItem(item.id);
        } else if (server) {
          const merged = resolveConflictPayload(
            item.payload,
            server as unknown as Record<string, unknown>,
            strategy,
            server.syncVersion ?? 1,
          );
          await saveInspection(
            item.orgId,
            item.jobId,
            merged as Parameters<typeof saveInspection>[2],
            server.id,
          );
          await removeOfflineItem(item.id);
        }
      }
      await onResolved();
    } catch (error) {
      console.error('Erro ao resolver divergência de sincronização:', error);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="mx-4 mt-2 rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs font-medium cursor-pointer"
      >
        <span className="inline-flex items-center gap-2">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {conflicts.length} alteração(ões) salva(s) offline precisam da sua revisão
        </span>
        {open ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
      </button>
      {open && (
        <div className="space-y-3 border-t border-[var(--status-warning-border)] px-3 py-3">
          <p className="text-xs leading-relaxed">
            Suas anotações feitas sem conexão foram preservadas. Escolha qual versão deseja manter — nada será apagado automaticamente.
          </p>
          {conflicts.map((item) => (
            <div key={item.id} className="rounded-lg border border-line bg-surface p-3 text-ink">
              <p className="text-xs font-semibold text-ink">
                {item.entityType === 'inspection' ? 'Vistoria' : 'Constatação'} ·{' '}
                {item.conflictMessage || 'Alteração encontrada em dois dispositivos'}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => void resolve(item, 'merge_notes')}
                  className="rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-hover disabled:opacity-50 cursor-pointer"
                >
                  Unir anotações
                </button>
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => void resolve(item, 'use_local')}
                  className="rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-50 cursor-pointer"
                >
                  Usar deste aparelho
                </button>
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => void resolve(item, 'keep_server')}
                  className="rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-50 cursor-pointer"
                >
                  Manter versão online
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
