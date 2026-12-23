import {
  listFindings,
  listInspections,
  listPhotos,
  saveFinding,
  saveInspection,
  savePhoto,
} from './dataService.ts';
import {
  detectSyncConflict,
  listOfflineItems,
  removeOfflineItem,
  updateOfflineItem,
  type OfflineQueueItem,
} from './offlineSync.ts';

const activeSyncs = new Set<string>();

/**
 * Drains the durable IndexedDB queue whenever connectivity is available.
 * Reuses entity IDs so retries are idempotent and never silently overwrite conflicts.
 */
export async function syncPendingOfflineItems(orgId: string): Promise<{ synced: number; conflicts: number; errors: number }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return { synced: 0, conflicts: 0, errors: 0 };
  if (activeSyncs.has(orgId)) return { synced: 0, conflicts: 0, errors: 0 };
  activeSyncs.add(orgId);
  let synced = 0;
  let conflicts = 0;
  let errors = 0;

  try {
    const queue = (await listOfflineItems(orgId)).filter((item) => item.status === 'pendente');
    for (const item of queue) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) break;
      try {
        if (item.entityType === 'inspection') {
          const serverItems = await listInspections(item.orgId, item.jobId);
          const existing = serverItems.find((entry) => entry.id === item.entityId);
          if (existing && item.baseSyncVersion === 0) {
            // A new local ID already present remotely means a previous retry succeeded.
            await removeOfflineItem(item.id);
            synced++;
            continue;
          }
          if (existing && detectSyncConflict(item.baseSyncVersion, existing.syncVersion ?? 0)) {
            await updateOfflineItem({
              ...item,
              status: 'conflito',
              conflictServerVersion: existing.syncVersion,
              conflictMessage: 'A vistoria foi alterada no servidor desde a última versão local. Os dados locais foram preservados.',
            });
            conflicts++;
            continue;
          }
          await saveInspection(
            item.orgId,
            item.jobId,
            item.payload as Parameters<typeof saveInspection>[2],
            existing ? item.entityId : undefined,
          );
        } else if (item.entityType === 'finding') {
          const serverItems = await listFindings(item.orgId, item.jobId);
          const existing = serverItems.find((entry) => entry.id === item.entityId);
          if (existing) {
            // A stable local ID means a previous attempt already reached Firestore.
            await removeOfflineItem(item.id);
            synced++;
            continue;
          }
          await saveFinding(
            item.orgId,
            item.jobId,
            item.payload as Parameters<typeof saveFinding>[2],
            item.entityId,
            { idempotentCreate: true },
          );
        } else if (item.entityType === 'photo') {
          const serverItems = await listPhotos(item.orgId, item.jobId);
          const existing = serverItems.find((entry) => entry.id === item.entityId);
          if (!existing) {
            await savePhoto(
              item.orgId,
              item.jobId,
              item.payload as unknown as Parameters<typeof savePhoto>[2],
              item.entityId,
            );
          }
        }
        await removeOfflineItem(item.id);
        synced++;
      } catch (error) {
        errors++;
        console.warn('Sincronização offline será tentada novamente:', item.id, error);
      }
    }
  } finally {
    activeSyncs.delete(orgId);
  }
  return { synced, conflicts, errors };
}
