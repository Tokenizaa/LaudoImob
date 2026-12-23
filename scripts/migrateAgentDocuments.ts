import { createHash } from 'crypto';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';

import {
  AgentDocumentScope,
  AGENT_DOCUMENT_FILE_NAMES,
  SHARED_DOCUMENT_FILE_NAMES,
} from '../src/types/agents';
import {
  makeDocumentId,
  computeDocumentSha256,
} from '../src/lib/agentDocuments';
import {
  getAgentDocument,
  createDocumentVersion,
  isAdminSupabaseAvailable,
} from '../src/server/agentDocumentStore';
import { getSupabasePublicConfigSummary } from '../src/server/supabaseAdmin';

const __filename = fileURLToPath(import.meta.url);
const __dirname = join(__filename, '..');

const SUPABASE_SUMMARY = getSupabasePublicConfigSummary();
const DATABASE_ID: string = SUPABASE_SUMMARY.host || 'supabase-unconfigured';

const REPO_ROOT = join(__dirname, '..');
const WORKSPACES_DIR = join(REPO_ROOT, 'docs', 'agent-workspaces');
const LEGACY_DIR = join(REPO_ROOT, 'docs', 'agents');
const MANIFEST_PATH = join(WORKSPACES_DIR, 'manifest.json');
const OUTPUT_DIR = join(REPO_ROOT, 'scripts', 'migration-output');
const MIGRATION_VERSION = 'v1';
const MIGRATED_AT = new Date().toISOString();

interface SourceDocument {
  agentId: string | null;
  scope: AgentDocumentScope;
  fileName: string;
  originalPath: string;
  content: string;
  sha256: string;
  isLegacy: boolean;
}

interface MigrationReport {
  migrationVersion: string;
  databaseId: string;
  organizationId?: string;
  migratedAt: string;
  source: {
    agentsInCatalog: number;
    departments: number;
    individualDocumentsFound: number;
    sharedDocumentsFound: number;
    legacyDocumentsFound: number;
    totalDocumentsFound: number;
  };
  hashes: Array<{
    documentId: string;
    agentId: string | null;
    scope: string;
    fileName: string;
    originalPath: string;
    sha256: string;
    sizeBytes: number;
    isLegacy: boolean;
  }>;
  conflicts: Array<{
    documentId: string;
    fileName: string;
    existingSha256: string | null;
    incomingSha256: string;
    action: 'skipped_identical' | 'new_version_created' | 'would_create_new_version';
  }>;
  writes: {
    attempted: number;
    succeeded: number;
    skippedIdentical: number;
    failed: number;
  };
  errors: Array<{ documentId: string; error: string }>;
  missingSourceFiles: string[];
}

function readText(filePath: string): string {
  return readFileSync(filePath, 'utf8');
}

function sha256Of(content: string): string {
  return computeDocumentSha256(content);
}

function documentIdFor(orgId: string, doc: SourceDocument): string {
  return makeDocumentId({
    organizationId: orgId,
    scope: doc.scope,
    agentId: doc.agentId,
    fileName: doc.fileName,
  });
}

function collectSourceDocuments(orgId: string, missingSourceFiles: string[]): SourceDocument[] {
  const docs: SourceDocument[] = [];

  // Manifesto: 37 agentes, 7 documentos individuais cada + 5 compartilhados
  let manifest: any = null;
  try {
    manifest = JSON.parse(readText(MANIFEST_PATH));
  } catch {
    // sem manifesto: nao e possivel rastrear workspaces do repositorio
  }

  const agentEntries = manifest?.agents ?? [];

  for (const agent of agentEntries) {
    const agentId: string = agent.id;
    const workspaceDir: string | undefined = agent.workspace;
    const files: ReadonlyArray<string> = agent.documents ?? AGENT_DOCUMENT_FILE_NAMES;

    for (const fileName of files) {
      let resolvedPath = '';
      if (workspaceDir) {
        const candidate = join(REPO_ROOT, workspaceDir, fileName);
        try {
          statSync(candidate);
          resolvedPath = candidate;
        } catch {
          // tenta caminho padrao
        }
      }
      if (!resolvedPath) {
        resolvedPath = join(WORKSPACES_DIR, agentId, fileName);
      }
      let content = '';
      try {
        content = readText(resolvedPath);
      } catch {
        missingSourceFiles.push(workspaceDir ? `${workspaceDir}/${fileName}` : `docs/agent-workspaces/${agentId}/${fileName}`);
        continue;
      }
      docs.push({
        agentId,
        scope: 'individual',
        fileName,
        originalPath: workspaceDir ? `${workspaceDir}/${fileName}` : resolvedPath,
        content,
        sha256: sha256Of(content),
        isLegacy: false,
      });
    }
  }

  // Documentos compartilhados
  for (const fileName of SHARED_DOCUMENT_FILE_NAMES) {
    const resolvedPath = join(WORKSPACES_DIR, 'SHARED', fileName);
    let content = '';
    try {
      content = readText(resolvedPath);
    } catch {
      missingSourceFiles.push(`docs/agent-workspaces/SHARED/${fileName}`);
      continue;
    }
    docs.push({
      agentId: null,
      scope: 'shared',
      fileName,
      originalPath: `docs/agent-workspaces/SHARED/${fileName}`,
      content,
      sha256: sha256Of(content),
      isLegacy: false,
    });
  }

  // Documentos legacy preservados (docs/agents/{departamento}/{id}.md + padrao)
  const legacyFiles = collectLegacyFiles();
  for (const filePath of legacyFiles) {
    const relative = filePath.replace(REPO_ROOT + '/', '');
    let content = '';
    try {
      content = readText(filePath);
    } catch {
      missingSourceFiles.push(filePath.replace(REPO_ROOT + '/', ''));
      continue;
    }
    const fileName = filePath.split('/').pop() || 'legacy.md';
    // ID legado deterministico: nao colide com documentos operacionais
    docs.push({
      agentId: null,
      scope: 'legacy',
      fileName,
      originalPath: relative,
      content,
      sha256: sha256Of(content),
      isLegacy: true,
    });
  }

  return docs;
}

function collectLegacyFiles(): string[] {
  const result: string[] = [];
  function walk(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.md')) result.push(full);
    }
  }
  try {
    statSync(LEGACY_DIR);
    walk(LEGACY_DIR);
  } catch {
    // pasta legacy nao existe
  }
  return result.sort();
}

export async function runMigration(orgId?: string, apply = false, actorUid?: string): Promise<MigrationReport> {
  const report: MigrationReport = {
    migrationVersion: MIGRATION_VERSION,
    databaseId: DATABASE_ID,
    organizationId: orgId,
    migratedAt: MIGRATED_AT,
    source: {
      agentsInCatalog: 0,
      departments: 0,
      individualDocumentsFound: 0,
      sharedDocumentsFound: 0,
      legacyDocumentsFound: 0,
      totalDocumentsFound: 0,
    },
    hashes: [],
    conflicts: [],
    writes: { attempted: 0, skippedIdentical: 0, succeeded: 0, failed: 0 },
    errors: [],
    missingSourceFiles: [],
  };

  // Contagem de origem (repositorio)
  try {
    const manifest = JSON.parse(readText(MANIFEST_PATH));
    report.source.agentsInCatalog = Array.isArray(manifest.agents) ? manifest.agents.length : 0;
  } catch {
    report.source.agentsInCatalog = 0;
  }
  report.source.departments = 8; // PERMANENT_DEPARTMENTS

  const docs = collectSourceDocuments(orgId ?? 'ORG_PLACEHOLDER', report.missingSourceFiles);
  for (const missingPath of report.missingSourceFiles) {
    report.errors.push({ documentId: '__missing_source__', error: `Arquivo de origem ausente: ${missingPath}` });
  }

  for (const doc of docs) {
    if (doc.scope === 'individual') report.source.individualDocumentsFound++;
    else if (doc.scope === 'shared') report.source.sharedDocumentsFound++;
    else if (doc.scope === 'legacy') report.source.legacyDocumentsFound++;
    report.source.totalDocumentsFound++;

    report.hashes.push({
      documentId: documentIdFor(orgId ?? 'ORG_PLACEHOLDER', doc),
      agentId: doc.agentId,
      scope: doc.scope,
      fileName: doc.fileName,
      originalPath: doc.originalPath,
      sha256: doc.sha256,
      sizeBytes: Buffer.byteLength(doc.content, 'utf8'),
      isLegacy: doc.isLegacy,
    });
  }

  const validActorUid = Boolean(actorUid && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(actorUid));
  if (apply && !validActorUid) {
    report.errors.push({
      documentId: '__actor__',
      error: 'Informe --actor-uid com o UUID de um usuário autenticado da organização. Não use identificadores artificiais como migration-system.',
    });
  }

  // Backup/export do estado existente (quando o Supabase estiver acessível)
  const adminAvailable = isAdminSupabaseAvailable();
  if (!adminAvailable) {
    report.errors.push({
      documentId: '__admin__',
      error: 'Supabase Admin nao configurado (SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY ausentes). Gravacao ao vivo pulada — modo export/backup apenas.',
    });
  }

  if (apply && adminAvailable && orgId && validActorUid && report.missingSourceFiles.length === 0) {
    for (const doc of docs) {
      const documentId = documentIdFor(orgId, doc);
      report.writes.attempted++;
      try {
        const existing = await getAgentDocument(orgId, documentId);
        if (existing && existing.sha256 === doc.sha256) {
          // Idempotente: conteudo igual, nada a gravar.
          report.writes.skippedIdentical++;
          report.conflicts.push({
            documentId,
            fileName: doc.fileName,
            existingSha256: existing.sha256,
            incomingSha256: doc.sha256,
            action: 'skipped_identical',
          });
          continue;
        }
        const input = {
          documentId,
          content: doc.content,
          updatedBy: actorUid!,
          changeNote: `Migracao ${MIGRATION_VERSION} (${MIGRATED_AT}) do caminho ${doc.originalPath}`,
        };
        await createDocumentVersion(orgId, input, actorUid!);
        report.writes.succeeded++;
        report.conflicts.push({
          documentId,
          fileName: doc.fileName,
          existingSha256: existing?.sha256 ?? null,
          incomingSha256: doc.sha256,
          action: existing ? 'new_version_created' : 'would_create_new_version',
        });
      } catch (err) {
        report.writes.failed++;
        report.errors.push({
          documentId,
          error: err instanceof Error ? err.message.slice(0, 300) : String(err),
        });
      }
    }
  }

  // Grava relatorio local (auditavel)
  try {
    mkdirSync(OUTPUT_DIR, { recursive: true });
    const reportPath = join(OUTPUT_DIR, `migration-${MIGRATION_VERSION}-${orgId ?? 'dry-run'}.json`);
    writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
    report.errors.push({
      documentId: '__report__',
      error: `Relatorio de migracao gravado em ${reportPath}`,
    });
  } catch (err) {
    report.errors.push({
      documentId: '__report__',
      error: 'Falha ao gravar relatorio de migracao: ' + (err instanceof Error ? err.message : String(err)),
    });
  }

  return report;
}

if (process.argv[1]?.includes('migrateAgentDocuments')) {
  const orgId = process.argv.find((a) => a.startsWith('--org-id='))?.split('=')[1];
  const apply = process.argv.includes('--apply');
  const actorUid = process.argv.find((a) => a.startsWith('--actor-uid='))?.split('=')[1];
  runMigration(orgId, apply, actorUid).then((r) => {
    console.log(JSON.stringify({
      migrationVersion: r.migrationVersion,
      databaseId: r.databaseId,
      source: r.source,
      writes: r.writes,
      missingSourceFiles: r.missingSourceFiles,
      adminAvailable: r.errors.some((e) => e.documentId === '__admin__') ? false : true,
      reportFile: `scripts/migration-output/migration-${r.migrationVersion}-${r.organizationId ?? 'dry-run'}.json`,
    }, null, 2));
    process.exit(r.writes.failed > 0 || r.errors.length > 0 ? 1 : 0);
  }).catch((err) => {
    console.error('Falha na migracao:', err);
    process.exit(1);
  });
}
