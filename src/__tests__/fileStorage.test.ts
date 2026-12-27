import { describe, expect, it } from 'vitest';
import {
  getBucketUploadPolicy,
  validateFileForBucket,
  type UploadFileDescriptor,
} from '../lib/fileStorage';

const file = (overrides: Partial<UploadFileDescriptor> = {}): UploadFileDescriptor => ({
  name: 'documento.pdf',
  type: 'application/pdf',
  size: 1024,
  ...overrides,
});

describe('fileStorage bucket upload policies', () => {
  it('accepts a PDF within the documents bucket limit', () => {
    expect(validateFileForBucket(file(), 'documents')).toEqual({
      mimeType: 'application/pdf',
      maxBytes: 50 * 1024 * 1024,
    });
  });

  it('enforces the smaller property image limit before contacting Storage', () => {
    const maxBytes = getBucketUploadPolicy('property-images').maxBytes;
    expect(() => validateFileForBucket(file({ type: 'image/jpeg', size: maxBytes + 1 }), 'property-images'))
      .toThrow(/excede o limite de 15 MB/);
  });

  it('enforces the attachments bucket limit', () => {
    const maxBytes = getBucketUploadPolicy('attachments').maxBytes;
    expect(() => validateFileForBucket(file({ size: maxBytes + 1 }), 'attachments'))
      .toThrow(/excede o limite de 25 MB/);
  });

  it('rejects MIME types that the selected private bucket does not allow', () => {
    expect(() => validateFileForBucket(file({ type: 'application/pdf' }), 'property-images'))
      .toThrow(/formato do arquivo não é aceito/);
  });

  it('rejects unknown MIME types instead of relying on a Storage failure', () => {
    expect(() => validateFileForBucket(file({ type: 'application/octet-stream' }), 'documents'))
      .toThrow(/formato do arquivo não é aceito/);
  });

  it('rejects empty files', () => {
    expect(() => validateFileForBucket(file({ size: 0 }), 'documents'))
      .toThrow(/arquivo está vazio/);
  });

  it('accepts common office formats only in buckets configured for them', () => {
    expect(() => validateFileForBucket(file({
      name: 'planilha.xlsx',
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }), 'documents')).not.toThrow();
    expect(() => validateFileForBucket(file({
      name: 'planilha.xlsx',
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }), 'reports')).toThrow(/formato do arquivo não é aceito/);
  });
});
