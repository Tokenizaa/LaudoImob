/**
 * Serviços auxiliares do catálogo permanente de imagens técnicas de demonstração.
 *
 * - Carrega bytes reais via `fetch` (no navegador) para incorporação fiel em PDFs
 *   preservando proporção original, sem jamais gravar Base64 no Firestore.
 * - Fornece rotina idempotente de carga/verificação de manifesto local para
 *   contabilizar itens encontrados, adicionados, atualizados ou rejeitados.
 */

import {
  DEMO_IMAGE_BANNER,
  DEMO_IMAGE_CATALOG,
  type DemoImageCatalogItem,
} from '../data/demoImageCatalog.ts';
import type { JobPhoto } from '../types/domain.ts';

const CATALOG_MANIFEST_STORAGE_KEY = 'basetecnica_demo_image_manifest_v1';

export interface DemoImageSeedEntry {
  id: string;
  storagePath: string;
  fileSizeBytes: number;
  updatedAt: string;
}

export interface DemoImageSeedReport {
  found: number;
  added: number;
  updated: number;
  rejected: number;
  totalCatalog: number;
  reasons: string[];
  executedAtIso: string;
}

export function loadLocalCatalogManifest(): Record<string, DemoImageSeedEntry> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(CATALOG_MANIFEST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, DemoImageSeedEntry>) : {};
  } catch {
    return {};
  }
}

export function saveLocalCatalogManifest(manifest: Record<string, DemoImageSeedEntry>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(CATALOG_MANIFEST_STORAGE_KEY, JSON.stringify(manifest));
  } catch {
    // ignore storage quota failures
  }
}

/**
 * Carga/sincronização idempotente dos metadados do catálogo no manifesto local.
 * Executar repetidamente não duplica registros e reporta contagens exatas.
 */
export function runIdempotentCatalogSync(
  items: ReadonlyArray<DemoImageCatalogItem> = DEMO_IMAGE_CATALOG,
): DemoImageSeedReport {
  const existing = loadLocalCatalogManifest();
  const next: Record<string, DemoImageSeedEntry> = { ...existing };
  const reasons: string[] = [];
  let found = 0;
  let added = 0;
  let updated = 0;
  let rejected = 0;
  const now = new Date().toISOString();

  for (const item of items) {
    if (!item.id || !item.storagePath || !item.isDemo) {
      rejected += 1;
      reasons.push(`Item rejeitado por metadados inválidos: ${item.id || 'sem-id'}`);
      continue;
    }
    const prev = existing[item.id];
    if (!prev) {
      added += 1;
      next[item.id] = {
        id: item.id,
        storagePath: item.storagePath,
        fileSizeBytes: item.fileSizeBytes,
        updatedAt: now,
      };
    } else if (prev.storagePath !== item.storagePath || prev.fileSizeBytes !== item.fileSizeBytes) {
      updated += 1;
      next[item.id] = {
        id: item.id,
        storagePath: item.storagePath,
        fileSizeBytes: item.fileSizeBytes,
        updatedAt: now,
      };
    } else {
      found += 1;
    }
  }

  saveLocalCatalogManifest(next);
  return {
    found,
    added,
    updated,
    rejected,
    totalCatalog: items.length,
    reasons,
    executedAtIso: now,
  };
}

/** Converte um Blob em data URL (uso em memória exclusivamente para embutir no PDF). */
function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Falha ao ler imagem.'));
    reader.readAsDataURL(blob);
  });
}

/** Carrega a imagem real do catálogo como data URL para incorporação imediata no jsPDF. */
export async function loadDemoImageAsDataUrl(item: DemoImageCatalogItem): Promise<string | undefined> {
  if (typeof fetch === 'undefined') return undefined;
  try {
    const response = await fetch(item.storagePath);
    if (!response.ok) return undefined;
    const blob = await response.blob();
    return await readBlobAsDataUrl(blob);
  } catch {
    return undefined;
  }
}

/**
 * Converte uma seleção do catálogo permanente em registros `JobPhoto` prontos
 * para visualização e geração do caderno fotográfico em PDF, preservando
 * proporção (`width`/`height`) e identificação explícita de demonstração.
 */
export async function buildJobPhotosFromDemoCatalog(
  items: ReadonlyArray<DemoImageCatalogItem>,
  options: {
    takenDate?: string;
    includeDataUrls?: boolean;
  } = {},
): Promise<Array<JobPhoto & { naturalWidth?: number; naturalHeight?: number; isDemo?: boolean }>> {
  const takenDate = options.takenDate || new Date().toISOString().slice(0, 10);
  const results: Array<JobPhoto & { naturalWidth?: number; naturalHeight?: number; isDemo?: boolean }> = [];

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    // O catálogo é um asset versionado do próprio frontend, não um objeto já
    // enviado ao Supabase Storage. Para PDF, carregamos os bytes em memória.
    const dataUrl = options.includeDataUrls ? await loadDemoImageAsDataUrl(item) : undefined;
    if (options.includeDataUrls && !dataUrl) {
      throw new Error(`Não foi possível carregar a imagem demonstrativa "${item.title}" do catálogo.`);
    }
    results.push({
      id: item.id,
      number: i + 1,
      room: item.environment,
      caption: `${item.recommendedCaption} (${DEMO_IMAGE_BANNER})`,
      takenDate,
      // Nunca inventar um storagePath: esta foto só vira arquivo persistido
      // quando passar pelo fluxo de uploadOriginalFile.
      storageBackend: 'metadata_only',
      originalFileName: `${item.id}.${item.mimeType === 'image/png' ? 'png' : 'jpg'}`,
      mimeType: item.mimeType,
      fileSizeBytes: item.fileSizeBytes,
      sha256: '',
      ...(dataUrl ? { dataUrl } : {}),
      createdBy: 'demo_catalog',
      naturalWidth: item.width,
      naturalHeight: item.height,
      isDemo: true,
    });
  }

  return results;
}

/**
 * Calcula dimensões proporcionais em mm para inserção no PDF sem distorcer a imagem.
 */
export function fitImageBoxMm(params: {
  sourceWidth?: number;
  sourceHeight?: number;
  maxWidthMm: number;
  maxHeightMm: number;
}): { widthMm: number; heightMm: number; offsetX: number; offsetY: number } {
  const { sourceWidth, sourceHeight, maxWidthMm, maxHeightMm } = params;
  if (!sourceWidth || !sourceHeight || sourceWidth <= 0 || sourceHeight <= 0) {
    return { widthMm: maxWidthMm, heightMm: maxHeightMm, offsetX: 0, offsetY: 0 };
  }
  const srcRatio = sourceWidth / sourceHeight;
  const boxRatio = maxWidthMm / maxHeightMm;
  let widthMm = maxWidthMm;
  let heightMm = maxHeightMm;
  if (srcRatio > boxRatio) {
    heightMm = maxWidthMm / srcRatio;
  } else {
    widthMm = maxHeightMm * srcRatio;
  }
  return {
    widthMm,
    heightMm,
    offsetX: (maxWidthMm - widthMm) / 2,
    offsetY: (maxHeightMm - heightMm) / 2,
  };
}
