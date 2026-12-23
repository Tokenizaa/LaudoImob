import type { Request, Response } from 'express';
import type { AiAuthContext } from './aiSecurity.ts';
import { getSupabasePublicConfigSummary } from './supabaseAdmin.ts';
import type {
  AgentDocumentEditInput,
  AgentWorkspaceDocument,
} from '../types/agents.ts';
import {
  createDocumentVersion,
  getAgentDocument,
  isAdminSupabaseAvailable,
  listAgentDocuments,
  listDocumentVersions,
  restoreDocumentVersion,
} from './agentDocumentStore.ts';

function requireAdmin(
  authCtx: { role?: string } | undefined,
): { ok: true } | { ok: false; status: number; error: string } {
  if (!authCtx) {
    return { ok: false, status: 401, error: 'Contexto de autenticacao ausente.' };
  }
  if (authCtx.role !== 'owner' && authCtx.role !== 'admin') {
    return {
      ok: false,
      status: 403,
      error: 'Somente administradores da organizacao podem editar documentos operacionais dos agentes.',
    };
  }
  return { ok: true };
}

function getOrgId(req: Request, res: Response): string | undefined {
  const authCtx = res.locals.aiAuth as AiAuthContext | undefined;
  if (authCtx?.orgId) return authCtx.orgId;
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  if (typeof body.orgId === 'string') return body.orgId;
  const header = req.headers['x-org-id'];
  if (typeof header === 'string') return header;
  const query = req.query && typeof req.query === 'object' ? (req.query as Record<string, unknown>) : {};
  if (typeof query.orgId === 'string') return query.orgId;
  return undefined;
}

export async function handleListAgentDocuments(req: Request, res: Response): Promise<void> {
  try {
    const orgId = getOrgId(req, res);
    if (!orgId) {
      res.status(400).json({ error: 'Organizacao invalida ou nao informada.' });
      return;
    }
    const scope = req.query.scope as string | undefined;
    const agentId = typeof req.query.agentId === 'string' ? req.query.agentId : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const docs = await listAgentDocuments(orgId, {
      scope: scope === 'individual' || scope === 'shared' || scope === 'legacy' ? scope : undefined,
      agentId,
      limit,
    });
    res.json({ organizationId: orgId, count: docs.length, documents: docs });
  } catch (error: unknown) {
    if ((error as Error).name === 'AdminSupabaseUnavailable') {
      res.status(503).json({ error: 'Cadastro operacional indisponível neste ambiente.' });
      return;
    }
    console.error('Erro ao listar documentos de agente:', error);
    res.status(500).json({ error: 'Falha ao listar documentos de agente.' });
  }
}

export async function handleGetAgentDocument(req: Request, res: Response): Promise<void> {
  try {
    const orgId = getOrgId(req, res);
    if (!orgId) {
      res.status(400).json({ error: 'Organizacao invalida ou nao informada.' });
      return;
    }
    const { documentId } = req.params;
    if (!documentId || typeof documentId !== 'string') {
      res.status(400).json({ error: 'documentId e obrigatorio.' });
      return;
    }
    const doc = await getAgentDocument(orgId, documentId);
    if (!doc) {
      res.status(404).json({ error: 'Documento nao encontrado.' });
      return;
    }
    res.json({ organizationId: orgId, document: doc });
  } catch (error: unknown) {
    if ((error as Error).name === 'AdminSupabaseUnavailable') {
      res.status(503).json({ error: 'Cadastro operacional indisponível neste ambiente.' });
      return;
    }
    console.error('Erro ao obter documento de agente:', error);
    res.status(500).json({ error: 'Falha ao obter documento de agente.' });
  }
}

export async function handleListDocumentVersions(req: Request, res: Response): Promise<void> {
  try {
    const orgId = getOrgId(req, res);
    if (!orgId) {
      res.status(400).json({ error: 'Organizacao invalida ou nao informada.' });
      return;
    }
    const { documentId } = req.params;
    const versions = await listDocumentVersions(orgId, documentId);
    res.json({ organizationId: orgId, documentId, count: versions.length, versions });
  } catch (error: unknown) {
    if ((error as Error).name === 'AdminSupabaseUnavailable') {
      res.status(503).json({ error: 'Cadastro operacional indisponível neste ambiente.' });
      return;
    }
    console.error('Erro ao listar versoes do documento:', error);
    res.status(500).json({ error: 'Falha ao listar versoes do documento.' });
  }
}

export async function handleSaveDocumentVersion(req: Request, res: Response): Promise<void> {
  try {
    const authCtx = res.locals.aiAuth as AiAuthContext | undefined;
    const adminCheck = requireAdmin(authCtx);
    if (!adminCheck.ok) {
      res.status(adminCheck.status).json({ error: adminCheck.error });
      return;
    }

    const orgId = authCtx!.orgId;
    const updatedBy = authCtx!.uid;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const documentId = typeof body.documentId === 'string' ? body.documentId : undefined;
    const content = typeof body.content === 'string' ? body.content : undefined;
    const changeNote =
      typeof body.changeNote === 'string' ? body.changeNote.slice(0, 300) : undefined;

    if (!documentId || !content) {
      res.status(400).json({ error: 'documentId e conteudo sao obrigatorios.' });
      return;
    }
    if (content.length > 200_000) {
      res.status(413).json({ error: 'Conteudo excede o limite permitido.' });
      return;
    }

    const input: AgentDocumentEditInput = { documentId, content, updatedBy, changeNote };
    const result = await createDocumentVersion(orgId, input, updatedBy);

    const document: AgentWorkspaceDocument = {
      documentId: result.document.documentId,
      organizationId: orgId,
      agentId: result.document.agentId,
      scope: result.document.scope,
      fileName: result.document.fileName,
      content: result.document.content,
      originalPath: result.document.originalPath,
      version: result.document.version,
      sha256: result.document.sha256,
      isLegacy: result.document.isLegacy,
      updatedAt: result.document.updatedAt,
      updatedBy: result.document.updatedBy,
      changeNote: result.document.changeNote,
      migratedAt: result.document.migratedAt,
    };

    res.status(200).json({
      ok: true,
      organizationId: orgId,
      document,
      version: {
        versionId: result.version.versionId,
        version: result.version.version,
        sha256: result.version.sha256,
        updatedBy: result.version.updatedBy,
        changeNote: result.version.changeNote,
      },
    });
  } catch (error: unknown) {
    if ((error as Error).name === 'AdminSupabaseUnavailable') {
      res.status(503).json({ error: 'Cadastro operacional indisponível neste ambiente.' });
      return;
    }
    console.error('Erro ao salvar versao do documento:', error);
    res.status(500).json({ error: 'Falha ao salvar versao do documento.' });
  }
}

export async function handleRestoreDocumentVersion(req: Request, res: Response): Promise<void> {
  try {
    const authCtx = res.locals.aiAuth as AiAuthContext | undefined;
    const adminCheck = requireAdmin(authCtx);
    if (!adminCheck.ok) {
      res.status(adminCheck.status).json({ error: adminCheck.error });
      return;
    }

    const orgId = authCtx!.orgId;
    const updatedBy = authCtx!.uid;
    const { documentId } = req.params;
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const versionRaw = body.version;
    const version =
      typeof versionRaw === 'number'
        ? versionRaw
        : typeof versionRaw === 'string'
          ? Number(versionRaw)
          : Number(String(versionRaw ?? ''));

    if (!documentId || typeof documentId !== 'string') {
      res.status(400).json({ error: 'documentId e obrigatorio.' });
      return;
    }
    if (!Number.isFinite(version) || version < 1) {
      res.status(400).json({ error: 'versao invalida.' });
      return;
    }

    const restored = await restoreDocumentVersion(orgId, documentId, version, updatedBy);
    res.json({
      ok: true,
      organizationId: orgId,
      document: {
        documentId: restored.documentId,
        version: restored.version,
        sha256: restored.sha256,
        updatedBy: restored.updatedBy,
        updatedAt: restored.updatedAt,
        changeNote: restored.changeNote,
      },
    });
  } catch (error: unknown) {
    if ((error as Error).name === 'AdminSupabaseUnavailable') {
      res.status(503).json({ error: 'Cadastro operacional indisponível neste ambiente.' });
      return;
    }
    if ((error as Error).message?.includes('nao encontrado')) {
      res.status(404).json({ error: (error as Error).message });
      return;
    }
    console.error('Erro ao restaurar versao do documento:', error);
    res.status(500).json({ error: 'Falha ao restaurar versao do documento.' });
  }
}

export async function handleDocumentAdminStatus(_req: Request, res: Response): Promise<void> {
  const summary = getSupabasePublicConfigSummary();
  res.json({
    adminSupabaseAvailable: isAdminSupabaseAvailable(),
    configured: summary.configured,
    ...(summary.host ? { host: summary.host } : {}),
  });
}
