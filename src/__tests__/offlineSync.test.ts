import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  detectSyncConflict,
  enqueueOfflineItem,
  removeOfflineItem,
  resolveConflictPayload,
  updateOfflineItem,
} from '../lib/offlineSync';

describe('offlineSync conflict prevention', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('detects conflict when server version exceeds local base version', () => {
    expect(detectSyncConflict(1, 2)).toBe(true);
    expect(detectSyncConflict(2, 2)).toBe(false);
    expect(detectSyncConflict(3, 2)).toBe(false);
  });

  it('merges inspection notes without silent loss of offline field entries', () => {
    const merged = resolveConflictPayload(
      { generalNotes: 'Anotação feita no celular offline.' },
      { generalNotes: 'Registro salvo no escritório.', syncVersion: 3 },
      'merge_notes',
      3,
    );
    expect(String(merged.generalNotes)).toContain('Registro salvo no escritório.');
    expect(String(merged.generalNotes)).toContain('Anotação feita no celular offline.');
    expect(merged.syncVersion).toBe(4);
  });

  it('merges finding descriptions cleanly when resolving finding conflicts', () => {
    const merged = resolveConflictPayload(
      { description: 'Fissura ampliada em 0,3 mm na vistoria complementar.' },
      { description: 'Fissura vertical de 0,5 mm na fachada sul.', syncVersion: 2 },
      'merge_notes',
      2,
    );
    expect(String(merged.description)).toContain('Fissura vertical de 0,5 mm na fachada sul.');
    expect(String(merged.description)).toContain('Fissura ampliada em 0,3 mm');
    expect(merged.syncVersion).toBe(3);
  });

  it('keeps server version cleanly when requested', () => {
    const kept = resolveConflictPayload(
      { generalNotes: 'Local' },
      { generalNotes: 'Servidor', syncVersion: 5 },
      'keep_server',
      5,
    );
    expect(kept.generalNotes).toBe('Servidor');
    expect(kept.syncVersion).toBe(5);
  });

  it('rejects enqueue/update/remove explicitly when IndexedDB is unavailable or fails (no silent swallowing)', async () => {
    vi.stubGlobal('indexedDB', undefined);

    await expect(
      enqueueOfflineItem({
        id: 'off_1',
        orgId: 'org_1',
        jobId: 'job_1',
        entityType: 'finding',
        entityId: 'fnd_1',
        payload: { description: 'Trinca teste' },
        baseSyncVersion: 0,
      }),
    ).rejects.toThrow(/IndexedDB indisponível/i);

    await expect(
      updateOfflineItem({
        id: 'off_1',
        orgId: 'org_1',
        jobId: 'job_1',
        entityType: 'finding',
        entityId: 'fnd_1',
        payload: { description: 'Trinca teste' },
        baseSyncVersion: 0,
        createdAtIso: new Date().toISOString(),
        status: 'pendente',
      }),
    ).rejects.toThrow(/IndexedDB indisponível/i);

    await expect(removeOfflineItem('off_1')).rejects.toThrow(/IndexedDB indisponível/i);
  });
});
