-- ============================================================================
-- Laudo Fácil V2 (BaseTécnica) — Initial RBAC, Settings & Agent Dept Seeds
-- Migration: 20261222000004_seeds.sql
-- Idempotent. No hardcoded passwords or superadmin accounts.
-- ============================================================================

INSERT INTO public.permissions (code, category, description) VALUES
  ('org.manage', 'organizacao', 'Editar dados e configurações da organização'),
  ('settings.manage', 'configuracoes', 'Gerenciar preferências operacionais da organização'),
  ('members.manage', 'usuarios', 'Convidar, alterar papéis e suspender membros'),
  ('professionals.manage', 'usuarios', 'Gerenciar cadastro de profissionais CREA/CAU'),
  ('templates.manage', 'relatorios', 'Criar e editar modelos de laudo'),
  ('clients.read', 'clientes', 'Visualizar clientes'),
  ('clients.write', 'clientes', 'Criar e editar clientes'),
  ('properties.read', 'imoveis', 'Visualizar imóveis e dossiês'),
  ('properties.write', 'imoveis', 'Criar e editar imóveis'),
  ('jobs.read', 'trabalhos', 'Visualizar trabalhos técnicos'),
  ('jobs.create', 'trabalhos', 'Criar trabalhos técnicos'),
  ('jobs.write', 'trabalhos', 'Atualizar trabalhos técnicos e executar fluxos'),
  ('jobs.assign', 'atribuicoes', 'Atribuir responsáveis e agentes a trabalhos'),
  ('jobs.delete', 'trabalhos', 'Excluir trabalhos técnicos'),
  ('valuation.execute', 'avaliacoes', 'Executar pesquisas de mercado e cálculos'),
  ('inspection.record', 'vistorias', 'Registrar vistorias, ocorrências e fotos'),
  ('documents.read', 'documentos', 'Visualizar documentos e evidências'),
  ('documents.write', 'documentos', 'Enviar e editar metadados de documentos'),
  ('documents.delete', 'documentos', 'Excluir documentos e evidências'),
  ('reports.read', 'relatorios', 'Visualizar laudos e versões'),
  ('reports.edit_draft', 'relatorios', 'Editar rascunhos de laudos'),
  ('reports.approve_issue', 'relatorios', 'Aprovar e emitir laudos técnicos'),
  ('reports.rectify', 'relatorios', 'Retificar laudos emitidos'),
  ('exports.create', 'exportacoes', 'Gerar PDFs, pacotes ZIP e snapshots de dossiê'),
  ('audit.view', 'auditoria', 'Consultar logs de auditoria e execução de IA'),
  ('integrations.manage', 'integracoes', 'Gerenciar integrações organizacionais'),
  ('platform.admin', 'administracao', 'Administração global da plataforma (Superadmin)')
ON CONFLICT (code) DO UPDATE SET
  category = EXCLUDED.category,
  description = EXCLUDED.description;

-- Clear and rebuild deterministic role_permissions mapping
DELETE FROM public.role_permissions;

-- owner: full organizational control
INSERT INTO public.role_permissions (role, permission_code)
SELECT 'owner', code FROM public.permissions WHERE code <> 'platform.admin';

-- admin: full organizational control except ownership transfer / platform admin
INSERT INTO public.role_permissions (role, permission_code)
SELECT 'admin', code FROM public.permissions WHERE code <> 'platform.admin';

-- gestor: operational management (no org/members/integrations admin)
INSERT INTO public.role_permissions (role, permission_code) VALUES
  ('gestor', 'clients.read'), ('gestor', 'clients.write'),
  ('gestor', 'properties.read'), ('gestor', 'properties.write'),
  ('gestor', 'jobs.read'), ('gestor', 'jobs.create'), ('gestor', 'jobs.write'), ('gestor', 'jobs.assign'),
  ('gestor', 'valuation.execute'), ('gestor', 'inspection.record'),
  ('gestor', 'documents.read'), ('gestor', 'documents.write'),
  ('gestor', 'reports.read'), ('gestor', 'reports.edit_draft'),
  ('gestor', 'exports.create'), ('gestor', 'audit.view');

-- revisor: review, approve, issue, rectify, audit
INSERT INTO public.role_permissions (role, permission_code) VALUES
  ('revisor', 'clients.read'), ('revisor', 'clients.write'),
  ('revisor', 'properties.read'), ('revisor', 'properties.write'),
  ('revisor', 'jobs.read'), ('revisor', 'jobs.create'), ('revisor', 'jobs.write'),
  ('revisor', 'valuation.execute'), ('revisor', 'inspection.record'),
  ('revisor', 'documents.read'), ('revisor', 'documents.write'),
  ('revisor', 'reports.read'), ('revisor', 'reports.edit_draft'),
  ('revisor', 'reports.approve_issue'), ('revisor', 'reports.rectify'),
  ('revisor', 'exports.create'), ('revisor', 'audit.view');

-- profissional
INSERT INTO public.role_permissions (role, permission_code) VALUES
  ('profissional', 'clients.read'), ('profissional', 'clients.write'),
  ('profissional', 'properties.read'), ('profissional', 'properties.write'),
  ('profissional', 'jobs.read'), ('profissional', 'jobs.create'), ('profissional', 'jobs.write'),
  ('profissional', 'valuation.execute'), ('profissional', 'inspection.record'),
  ('profissional', 'documents.read'), ('profissional', 'documents.write'),
  ('profissional', 'reports.read'), ('profissional', 'reports.edit_draft'),
  ('profissional', 'exports.create');

-- avaliador
INSERT INTO public.role_permissions (role, permission_code) VALUES
  ('avaliador', 'clients.read'), ('avaliador', 'clients.write'),
  ('avaliador', 'properties.read'), ('avaliador', 'properties.write'),
  ('avaliador', 'jobs.read'), ('avaliador', 'jobs.create'), ('avaliador', 'jobs.write'),
  ('avaliador', 'valuation.execute'), ('avaliador', 'inspection.record'),
  ('avaliador', 'documents.read'), ('avaliador', 'documents.write'),
  ('avaliador', 'reports.read'), ('avaliador', 'reports.edit_draft'),
  ('avaliador', 'exports.create');

-- perito
INSERT INTO public.role_permissions (role, permission_code) VALUES
  ('perito', 'clients.read'), ('perito', 'clients.write'),
  ('perito', 'properties.read'), ('perito', 'properties.write'),
  ('perito', 'jobs.read'), ('perito', 'jobs.create'), ('perito', 'jobs.write'),
  ('perito', 'inspection.record'),
  ('perito', 'documents.read'), ('perito', 'documents.write'),
  ('perito', 'reports.read'), ('perito', 'reports.edit_draft'),
  ('perito', 'exports.create');

-- colaborador: limited field execution
INSERT INTO public.role_permissions (role, permission_code) VALUES
  ('colaborador', 'clients.read'),
  ('colaborador', 'properties.read'),
  ('colaborador', 'jobs.read'),
  ('colaborador', 'inspection.record'),
  ('colaborador', 'documents.read'),
  ('colaborador', 'reports.read');

-- consulta: strictly read-only
INSERT INTO public.role_permissions (role, permission_code) VALUES
  ('consulta', 'clients.read'),
  ('consulta', 'properties.read'),
  ('consulta', 'jobs.read'),
  ('consulta', 'documents.read'),
  ('consulta', 'reports.read');

-- Default system settings (modifiable only by superadmin)
INSERT INTO public.system_settings (key, value, description) VALUES
  ('platform.registration_enabled', 'true'::jsonb, 'Permite criação de novas contas via Supabase Auth'),
  ('platform.storage_max_upload_mb', '50'::jsonb, 'Limite padrão de upload por arquivo (MB)'),
  ('platform.ai_provider', '"nvidia_nim"'::jsonb, 'Provedor principal de inteligência artificial'),
  ('platform.normative_editions', '{"nbr_14653": "vigente", "nbr_13752": "vigente"}'::jsonb, 'Referência de edições normativas')
ON CONFLICT (key) DO NOTHING;

-- Default agent departments (mirroring src/agents/catalog.ts)
INSERT INTO public.agent_departments (id, code, name, lead_agent_id, description, mission, sort_order) VALUES
  ('executive', 'EXEC', 'Diretoria Executiva', 'chief_of_staff', 'Coordenação geral e governança', 'Organizar demandas e garantir rastreabilidade.', 1),
  ('market_research', 'MERC', 'Pesquisa de Mercado', 'market_research_lead', 'Coleta e validação de comparáveis', 'Levantar referências públicas e privadas rastreáveis.', 2),
  ('valuation_engineering', 'AVAL', 'Engenharia de Avaliações', 'valuation_engineering_lead', 'Métodos ABNT NBR 14653', 'Executar cálculos e revisões estatísticas reproduzíveis.', 3),
  ('documentation', 'DOC', 'Documentação Técnica', 'documentation_lead', 'Dossiês e evidências', 'Consolidar documentos, matrículas e histórico.', 4),
  ('compliance', 'COMP', 'Conformidade Normativa', 'compliance_lead', 'Requisitos técnicos e normativos', 'Checar requisitos e lacunas antes da emissão.', 5),
  ('inspection', 'VIST', 'Vistorias e Patologias', 'inspection_lead', 'Inspeções em campo e NBR 13752', 'Registrar constatações, hipóteses e evidências.', 6),
  ('technical_reports', 'LAUD', 'Redação de Laudos', 'technical_reports_lead', 'Estruturação e revisão editorial', 'Preparar minutas rastreáveis e anexos.', 7),
  ('quality_audit', 'AUD', 'Auditoria de Qualidade', 'quality_audit_lead', 'Auditoria independente', 'Validar consistência, fontes e cálculos.', 8)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  lead_agent_id = EXCLUDED.lead_agent_id,
  sort_order = EXCLUDED.sort_order;
