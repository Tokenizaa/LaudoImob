export type SyncEntityType = 'inspection' | 'finding' | 'photo';

export interface OfflineQueueItem {
  id: string;
  orgId: string;
  jobId: string;
  entityType: SyncEntityType;
  entityId: string;
  payload: Record<string, unknown>;
  baseSyncVersion: number;
  createdAtIso: string;
  status: 'pendente' | 'conflito' | 'sincronizado';
  conflictServerVersion?: number;
  conflictMessage?: string;
}

const DB_NAME = 'basetecnica_offline_v1';
const STORE_NAME = 'sync_queue';

function openQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível neste ambiente.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function detectSyncConflict(baseSyncVersion: number, serverSyncVersion: number): boolean {
  return serverSyncVersion > baseSyncVersion;
}

export function resolveConflictPayload(
  localPayload: Record<string, unknown>,
  serverPayload: Record<string, unknown>,
  strategy: 'use_local' | 'keep_server' | 'merge_notes',
  nextServerVersion: number,
): Record<string, unknown> {
  if (strategy === 'keep_server') {
    return { ...serverPayload, syncVersion: nextServerVersion };
  }
  if (strategy === 'merge_notes') {
    const serverNotes = String(serverPayload.generalNotes || serverPayload.description || '').trim();
    const localNotes = String(localPayload.generalNotes || localPayload.description || '').trim();
    const mergedText =
      serverNotes && localNotes && serverNotes !== localNotes
        ? `${serverNotes}\n\n[Mesclado do modo offline]\n${localNotes}`
        : localNotes || serverNotes;
    const key = 'generalNotes' in localPayload || 'generalNotes' in serverPayload ? 'generalNotes' : 'description';
    return {
      ...serverPayload,
      ...localPayload,
      [key]: mergedText,
      syncVersion: nextServerVersion + 1,
    };
  }
  return {
    ...localPayload,
    syncVersion: nextServerVersion + 1,
  };
}

export async function enqueueOfflineItem(
  item: Omit<OfflineQueueItem, 'status' | 'createdAtIso'>,
): Promise<OfflineQueueItem> {
  const fullItem: OfflineQueueItem = {
    ...item,
    createdAtIso: new Date().toISOString(),
    status: 'pendente',
  };
  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(fullItem);
    tx.oncomplete = () => {
      window.dispatchEvent(new CustomEvent('basetecnica:offline-queue-updated'));
      resolve();
    };
    tx.onerror = () => reject(tx.error ?? new Error('Falha ao gravar item na fila offline (IndexedDB).'));
    tx.onabort = () => reject(tx.error ?? new Error('Transação IndexedDB abortada ao gravar fila offline.'));
  });
  return fullItem;
}

export async function listOfflineItems(orgId?: string): Promise<OfflineQueueItem[]> {
  try {
    const db = await openQueueDb();
    const all = await new Promise<OfflineQueueItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as OfflineQueueItem[]) || []);
      req.onerror = () => reject(req.error);
    });
    return orgId ? all.filter((i) => i.orgId === orgId) : all;
  } catch (err) {
    console.warn('Não foi possível listar a fila offline (IndexedDB):', err);
    return [];
  }
}

export async function updateOfflineItem(item: OfflineQueueItem): Promise<void> {
  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Falha ao atualizar item na fila offline.'));
    tx.onabort = () => reject(tx.error ?? new Error('Transação IndexedDB abortada ao atualizar item.'));
  });
}

export async function removeOfflineItem(id: string): Promise<void> {
  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Falha ao remover item da fila offline.'));
    tx.onabort = () => reject(tx.error ?? new Error('Transação IndexedDB abortada ao remover item.'));
  });
}

/** Compresses a captured camera image to JPEG dataURL <= ~180KB for Firestore & offline storage. */
export async function compressImageFile(file: File, maxDim = 960, quality = 0.68): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Não foi possível comprimir a imagem.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Arquivo de imagem inválido.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Erro ao ler imagem.'));
    reader.readAsDataURL(file);
  });
}
