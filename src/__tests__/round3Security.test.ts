import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateSafeOutboundHttpsUrl } from '../server/marketResearch';

describe('Round 3 security & SSRF checks (Supabase)', () => {
  const schemaSql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261223060635_20261222000001_initial_schema.sql'),
    'utf8',
  );
  const rlsSql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261223060642_20261222000002_rls_and_rbac.sql'),
    'utf8',
  );
  const storageSql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261223060646_20261222000003_storage.sql'),
    'utf8',
  );

  it('configures private Supabase Storage buckets with MIME allowlists and org isolation', () => {
    for (const bucket of ['documents', 'reports', 'property-images', 'avatars', 'attachments']) {
      expect(storageSql).toContain(`'${bucket}'`);
    }
    expect(storageSql).toContain('allowed_mime_types');
    expect(storageSql).toContain('file_size_limit');
    expect(storageSql).toContain('public.storage_org_id');
    expect(storageSql).toContain('is_active_org_member');
  });

  it('enforces normalized market research, reconciliation queue, and atomic RPC versioning in SQL', () => {
    expect(schemaSql).toContain('CREATE TABLE IF NOT EXISTS public.market_searches');
    expect(schemaSql).toContain('CREATE TABLE IF NOT EXISTS public.market_candidates');
    expect(schemaSql).toContain('CREATE TABLE IF NOT EXISTS public.reconciliation_queue');
    expect(schemaSql).toContain('CREATE TABLE IF NOT EXISTS public.dossier_snapshots');
    expect(schemaSql).toContain('CREATE TABLE IF NOT EXISTS public.report_versions');
    expect(rlsSql).toContain('issue_report_version_atomic');
    expect(rlsSql).toContain('create_dossier_snapshot_atomic');
    expect(rlsSql).toContain('create_organization_atomic');
  });

  it('blocks SSRF targets, non-HTTPS protocols, and hosts outside allowlist', () => {
    expect(validateSafeOutboundHttpsUrl('http://dadosabertos.poa.br/api')).toBeNull();
    expect(validateSafeOutboundHttpsUrl('https://localhost/api')).toBeNull();
    expect(validateSafeOutboundHttpsUrl('https://127.0.0.1/api')).toBeNull();
    expect(validateSafeOutboundHttpsUrl('https://169.254.169.254/latest/meta-data')).toBeNull();
    expect(validateSafeOutboundHttpsUrl('https://10.0.0.5/internal')).toBeNull();
    expect(validateSafeOutboundHttpsUrl('https://192.168.1.10/admin')).toBeNull();
    expect(validateSafeOutboundHttpsUrl('https://172.16.0.1/internal')).toBeNull();
    expect(validateSafeOutboundHttpsUrl('https://[::1]/loopback')).toBeNull();
    expect(validateSafeOutboundHttpsUrl('https://evil.example.com/api', ['dadosabertos.poa.br'])).toBeNull();

    const valid = validateSafeOutboundHttpsUrl(
      'https://dadosabertos.poa.br/api/3/action/datastore_search',
      ['dadosabertos.poa.br'],
    );
    expect(valid).not.toBeNull();
    expect(valid!.hostname).toBe('dadosabertos.poa.br');
  });
});
