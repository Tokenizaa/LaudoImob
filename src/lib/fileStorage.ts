import type { StorageBackend } from '../types/domain.ts';
import { getSupabaseClient, isSupabaseConfigured } from './supabase.ts';
import type { SupabaseClient } from '@supabase/supabase-js';

const IDB_NAME = 'basetecnica_files_v1';
const IDB_STORE = 'blobs';
const IDB_VERSION = 1;

export const MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB safety cap

export type StorageBucketName =
  | 'documents'
  | 'reports'
  | 'property-images'
  | 'avatars'
  | 'attachments';

export interface UploadFileDescriptor {
  name: string;
  type: string;
  size: number;
}

export interface BucketUploadPolicy {
  maxBytes: number;
  allowedMimeTypes: readonly string[];
}

const BUCKET_UPLOAD_POLICIES: Record<StorageBucketName, BucketUploadPolicy> = {
  documents: {
    maxBytes: 50 * 1024 * 1024,
    allowedMimeTypes: [
      'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/plain', 'text/csv', 'application/zip',
    ],
  },
  reports: {
    maxBytes: 50 * 1024 * 1024,
    allowedMimeTypes: [
      'application/pdf', 'application/zip', 'application/json',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
  },
  'property-images': {
    maxBytes: 15 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/svg+xml'],
  },
  avatars: {
    maxBytes: 5 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
  },
  attachments: {
    maxBytes: 25 * 1024 * 1024,
    allowedMimeTypes: [
      'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
      'text/plain', 'text/csv',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ],
  },
};

export function getBucketUploadPolicy(bucket: StorageBucketName): BucketUploadPolicy {
  return BUCKET_UPLOAD_POLICIES[bucket];
}

export function validateFileForBucket(
  file: UploadFileDescriptor,
  bucket: StorageBucketName,
): { mimeType: string; maxBytes: number } {
  const policy = getBucketUploadPolicy(bucket);
  const mimeType = file.type.trim().toLowerCase().split(';')[0];

  if (!mimeType || mimeType === 'application/octet-stream' || !policy.allowedMimeTypes.includes(mimeType)) {
    throw new Error(`O formato do arquivo não é aceito neste tipo de anexo (${mimeType || 'formato desconhecido'}).`);
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    throw new Error('O arquivo está vazio ou possui tamanho inválido.');
  }
  if (file.size > policy.maxBytes) {
    const maxMb = Math.floor(policy.maxBytes / (1024 * 1024));
    throw new Error(`O arquivo excede o limite de ${maxMb} MB para este tipo de anexo.`);
  }

  return { mimeType, maxBytes: policy.maxBytes };
}

export interface StoredFileMeta {
  storageBackend: StorageBackend;
  storageBucket?: StorageBucketName;
  storagePath: string;
  originalFileName: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256: string;
}

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 120);
  return cleaned || 'arquivo';
}

export function resolveBucketForKind(
  kind: 'documents' | 'evidence' | 'reports' | 'avatars' | 'attachments',
): StorageBucketName {
  switch (kind) {
    case 'documents':
      return 'documents';
    case 'evidence':
      return 'property-images';
    case 'reports':
      return 'reports';
    case 'avatars':
      return 'avatars';
    case 'attachments':
      return 'attachments';
  }
}

export function inferBucketFromStoragePath(storagePath: string, explicit?: string): StorageBucketName {
  if (
    explicit === 'documents' ||
    explicit === 'reports' ||
    explicit === 'property-images' ||
    explicit === 'avatars' ||
    explicit === 'attachments'
  ) {
    return explicit;
  }
  if (storagePath.includes('/evidence/')) return 'property-images';
  if (storagePath.includes('/reports/')) return 'reports';
  if (storagePath.includes('/avatars/')) return 'avatars';
  if (storagePath.includes('/attachments/')) return 'attachments';
  return 'documents';
}

export async function computeSha256Hex(blob: Blob): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return '';
  }
  const buffer = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function formatFileSize(bytes?: number): string {
  if (bytes === undefined || bytes === null || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function openFileDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function putLocalBlob(key: string, blob: Blob): Promise<void> {
  const db = await openFileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getLocalBlob(key: string): Promise<Blob | null> {
  const db = await openFileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(key);
    req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function deleteLocalBlob(key: string): Promise<void> {
  const db = await openFileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function uploadOriginalFile(params: {
  orgId: string;
  propertyId: string;
  kind: 'documents' | 'evidence' | 'reports' | 'attachments';
  itemId: string;
  file: File;
}): Promise<StoredFileMeta> {
  const safeName = sanitizeFileName(params.file.name);
  const bucket = resolveBucketForKind(params.kind);
  const { mimeType } = validateFileForBucket(params.file, bucket);
  // Path starts with organizations/{orgId}/... to match public.storage_org_id() RLS policy
  const storagePath = `organizations/${params.orgId}/properties/${params.propertyId}/${params.kind}/${params.itemId}_${safeName}`;
  const sha256 = await computeSha256Hex(params.file);
  if (!/^[a-f0-9]{64}$/.test(sha256)) {
    throw new Error('Não foi possível calcular o SHA-256 do arquivo. O upload foi interrompido para preservar a integridade documental.');
  }

  // A cloud upload failure must never be disguised as a successful platform upload.
  if (isSupabaseConfigured()) {
    const client = getSupabaseClient();
    const { error } = await client.storage.from(bucket).upload(storagePath, params.file, {
      contentType: mimeType,
      upsert: false,
    });
    if (error) {
      throw new Error(`Não foi possível enviar o arquivo ao armazenamento seguro da plataforma: ${error.message}`);
    }
    return {
      storageBackend: 'supabase_storage',
      storageBucket: bucket,
      storagePath,
      originalFileName: params.file.name,
      mimeType,
      fileSizeBytes: params.file.size,
      sha256,
    };
  }

  // Local-only mode is reserved for environments without Supabase configuration.
  if (typeof indexedDB === 'undefined') {
    throw new Error('Armazenamento da plataforma não configurado e cofre local indisponível neste navegador.');
  }
  await putLocalBlob(storagePath, params.file);
  return {
    storageBackend: 'indexeddb_local',
    storageBucket: bucket,
    storagePath,
    originalFileName: params.file.name,
    mimeType,
    fileSizeBytes: params.file.size,
    sha256,
  };
}

export async function createSignedFileUrl(params: {
  storageBackend: StorageBackend;
  storageBucket?: string;
  storagePath?: string;
  expiresInSeconds?: number;
}): Promise<string | null> {
  if (!params.storagePath || params.storageBackend !== 'supabase_storage' || !isSupabaseConfigured()) {
    return null;
  }
  const bucket = inferBucketFromStoragePath(params.storagePath, params.storageBucket);
  const client = getSupabaseClient();
  const { data, error } = await client.storage
    .from(bucket)
    .createSignedUrl(params.storagePath, params.expiresInSeconds ?? 300);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export async function loadOriginalFileBlob(params: {
  storageBackend: StorageBackend;
  storageBucket?: string;
  storagePath?: string;
}, clientOverride?: SupabaseClient): Promise<Blob> {
  if (!params.storagePath || params.storageBackend === 'metadata_only') {
    throw new Error('Este registro não possui arquivo binário anexado.');
  }

  if (params.storageBackend === 'supabase_storage') {
    const client = clientOverride ?? getSupabaseClient();
    const bucket = inferBucketFromStoragePath(params.storagePath, params.storageBucket);
    const { data, error } = await client.storage.from(bucket).download(params.storagePath);
    if (error || !data) {
      throw new Error(error?.message || 'Não foi possível baixar o arquivo do Supabase Storage.');
    }
    return data;
  }

  if (typeof indexedDB === 'undefined') {
    throw new Error('Cofre local indisponível neste navegador.');
  }
  const local = await getLocalBlob(params.storagePath);
  if (!local) {
    throw new Error(
      'Arquivo original salvo apenas no cofre local do dispositivo de origem. Configure o Supabase Storage para acesso compartilhado entre dispositivos.',
    );
  }
  return local;
}

export async function removeOriginalFile(params: {
  storageBackend: StorageBackend;
  storageBucket?: string;
  storagePath?: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!params.storagePath || params.storageBackend === 'metadata_only') {
    return { ok: true };
  }
  try {
    if (params.storageBackend === 'supabase_storage' && isSupabaseConfigured()) {
      const client = getSupabaseClient();
      const bucket = inferBucketFromStoragePath(params.storagePath, params.storageBucket);
      const { error } = await client.storage.from(bucket).remove([params.storagePath]);
      if (error) throw error;
    } else if (typeof indexedDB !== 'undefined') {
      await deleteLocalBlob(params.storagePath);
    }
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Falha desconhecida ao remover binário.';
    console.warn('Não foi possível remover o binário associado:', err);
    return { ok: false, error: message };
  }
}

export function triggerBrowserDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
