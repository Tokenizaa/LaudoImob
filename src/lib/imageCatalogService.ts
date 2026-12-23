/**
 * Serviço de catálogo de imagens técnicas do Laudo Fácil V2.
 *
 * Arquitetura de armazenamento:
 *  - Supabase Storage (bucket privado `property-images`): arquivos binários
 *  - PostgreSQL (`image_catalog`): metadados, categorias, tags e caminhos
 *  - Não armazena imagens em Base64 dentro do banco de dados.
 */

import { IMAGE_CATALOG, IMAGE_CATALOG_COUNT } from '../data/imageCatalog.ts';
import type { ImageCatalogItem } from '../types/domain.ts';
import { rowToCamel } from './dbMappers.ts';
import { getSupabaseClient, isSupabaseConfigured } from './supabase.ts';

const TABLE = 'image_catalog';
const BUCKET = 'property-images';
const STORAGE_PREFIX = 'demo/catalogo_imagens';

export interface CatalogLoadResult {
  total: number;
  created: number;
  existing: number;
  updated: number;
  failures: Array<{ id: string; title: string; error: string }>;
  warnings: string[];
}

export function emptyCatalogResult(): CatalogLoadResult {
  return {
    total: IMAGE_CATALOG_COUNT,
    created: 0,
    existing: 0,
    updated: 0,
    failures: [],
    warnings: [],
  };
}

export function storagePathFor(item: ImageCatalogItem): string {
  return item.storagePath || `${STORAGE_PREFIX}/${item.category}/${item.id}.svg`;
}

export function thumbnailPathFor(item: ImageCatalogItem): string {
  return item.thumbnailPath || `${STORAGE_PREFIX}/thumbs/${item.id}_thumb.svg`;
}

export function localAssetUrl(item: ImageCatalogItem): string {
  return `/src/assets/images/categorias/${item.id.replace('img_', '')}.svg`;
}

export async function loadCatalogImages(): Promise<CatalogLoadResult> {
  const result = emptyCatalogResult();
  if (!isSupabaseConfigured()) {
    result.warnings.push('Supabase não configurado neste ambiente; catálogo local em uso.');
    return result;
  }

  const client = getSupabaseClient();
  const existingIds = new Set<string>();
  try {
    const { data } = await client.from(TABLE).select('id');
    for (const row of data ?? []) existingIds.add(String(row.id));
  } catch {
    // Table may not be migrated yet
  }

  for (const item of IMAGE_CATALOG) {
    try {
      const storageFullPath = storagePathFor(item);
      const alreadyExists = existingIds.has(item.id);
      const payload = {
        id: item.id,
        title: item.title,
        category: item.category,
        subcategory: item.subcategory,
        description: item.description,
        property_type: item.propertyType,
        environment: item.environment,
        construction_element: item.constructionElement,
        condition: item.condition,
        tags: item.tags,
        storage_path: storageFullPath,
        thumbnail_path: thumbnailPathFor(item),
        mime_type: item.mimeType,
        width: item.width,
        height: item.height,
        source: item.source,
        license: item.license,
        is_demo: item.isDemo,
        storage_ok: false,
      };

      const { error } = await client.from(TABLE).upsert(payload, { onConflict: 'id' });
      if (error) throw error;
      if (alreadyExists) {
        result.existing++;
        result.updated++;
      } else {
        result.created++;
      }
    } catch (err) {
      result.failures.push({
        id: item.id,
        title: item.title,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return result;
}

export async function listCatalogImages(): Promise<ImageCatalogItem[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from(TABLE)
      .select('*')
      .order('title', { ascending: true });
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<ImageCatalogItem>(row as Record<string, unknown>));
  } catch (err) {
    console.error('Erro ao listar catálogo de imagens:', err);
    return [];
  }
}

export async function getCatalogImage(id: string): Promise<ImageCatalogItem | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.from(TABLE).select('*').eq('id', id).maybeSingle();
    if (error || !data) return null;
    return rowToCamel<ImageCatalogItem>(data as Record<string, unknown>);
  } catch (err) {
    console.error('Erro ao buscar imagem do catálogo:', err);
    return null;
  }
}

export async function getCatalogImageUrl(item: ImageCatalogItem): Promise<string> {
  if (!isSupabaseConfigured()) return localAssetUrl(item);
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.storage
      .from(BUCKET)
      .createSignedUrl(storagePathFor(item), 300);
    if (error || !data?.signedUrl) return localAssetUrl(item);
    return data.signedUrl;
  } catch {
    return localAssetUrl(item);
  }
}

export async function isCatalogLoaded(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const client = getSupabaseClient();
    const { count, error } = await client
      .from(TABLE)
      .select('id', { count: 'exact', head: true });
    return !error && (count ?? 0) > 0;
  } catch {
    return false;
  }
}
