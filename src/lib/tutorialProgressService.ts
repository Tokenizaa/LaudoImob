import { getSupabaseClient, isSupabaseConfigured } from './supabase';

export interface TutorialProgressRecord {
  completedIds: string[];
  lastTutorialId?: string;
  updatedAtIso?: string;
}

export const EMPTY_TUTORIAL_PROGRESS: TutorialProgressRecord = {
  completedIds: [],
};

function getStorageKey(userId: string, orgId: string): string {
  return `basetecnica:tutorial_progress:${userId}:${orgId}`;
}

export function readLocalTutorialProgress(
  userId: string,
  orgId: string,
): TutorialProgressRecord {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...EMPTY_TUTORIAL_PROGRESS };
  }
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId, orgId));
    if (!raw) return { ...EMPTY_TUTORIAL_PROGRESS };
    const parsed = JSON.parse(raw) as Partial<TutorialProgressRecord>;
    return {
      completedIds: Array.isArray(parsed.completedIds)
        ? Array.from(
            new Set(parsed.completedIds.filter((x): x is string => typeof x === 'string')),
          ).slice(0, 50)
        : [],
      lastTutorialId:
        typeof parsed.lastTutorialId === 'string' ? parsed.lastTutorialId : undefined,
      updatedAtIso: typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : undefined,
    };
  } catch {
    return { ...EMPTY_TUTORIAL_PROGRESS };
  }
}

export function writeLocalTutorialProgress(
  userId: string,
  orgId: string,
  progress: TutorialProgressRecord,
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const payload: TutorialProgressRecord = {
      completedIds: Array.from(new Set(progress.completedIds)).slice(0, 50),
      lastTutorialId: progress.lastTutorialId,
      updatedAtIso: progress.updatedAtIso || new Date().toISOString(),
    };
    window.localStorage.setItem(getStorageKey(userId, orgId), JSON.stringify(payload));
  } catch {
    // Storage quota or privacy mode — ignore gracefully
  }
}

export async function loadTutorialProgress(
  userId: string,
  orgId: string,
): Promise<TutorialProgressRecord> {
  const local = readLocalTutorialProgress(userId, orgId);
  if (!isSupabaseConfigured()) return local;
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('tutorial_progress')
      .select('completed_ids, last_tutorial_id')
      .eq('user_id', userId)
      .eq('organization_id', orgId)
      .maybeSingle();
    if (error || !data) return local;
    const remoteIds = Array.isArray(data.completed_ids)
      ? data.completed_ids.filter((x): x is string => typeof x === 'string')
      : [];
    const merged: TutorialProgressRecord = {
      completedIds: Array.from(new Set([...local.completedIds, ...remoteIds])).slice(0, 50),
      lastTutorialId:
        typeof data.last_tutorial_id === 'string' ? data.last_tutorial_id : local.lastTutorialId,
      updatedAtIso: new Date().toISOString(),
    };
    writeLocalTutorialProgress(userId, orgId, merged);
    return merged;
  } catch {
    return local;
  }
}

export async function saveTutorialProgress(
  userId: string,
  orgId: string,
  progress: TutorialProgressRecord,
): Promise<TutorialProgressRecord> {
  const normalized: TutorialProgressRecord = {
    completedIds: Array.from(new Set(progress.completedIds)).slice(0, 50),
    ...(progress.lastTutorialId ? { lastTutorialId: progress.lastTutorialId.slice(0, 100) } : {}),
    updatedAtIso: new Date().toISOString(),
  };

  writeLocalTutorialProgress(userId, orgId, normalized);

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      await client.from('tutorial_progress').upsert(
        {
          user_id: userId,
          organization_id: orgId,
          completed_ids: normalized.completedIds,
          last_tutorial_id: normalized.lastTutorialId ?? null,
        },
        { onConflict: 'user_id,organization_id' },
      );
    } catch {
      // Local copy is already safely stored
    }
  }

  return normalized;
}

export function applyToggleCompleted(
  current: TutorialProgressRecord,
  tutorialId: string,
): TutorialProgressRecord {
  const exists = current.completedIds.includes(tutorialId);
  const completedIds = exists
    ? current.completedIds.filter((id) => id !== tutorialId)
    : [...current.completedIds, tutorialId];
  return {
    ...current,
    completedIds,
    lastTutorialId: tutorialId,
    updatedAtIso: new Date().toISOString(),
  };
}
