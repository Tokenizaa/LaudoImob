import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AGENT_TALENT_CATALOG, PERMANENT_DEPARTMENTS } from '../agents/catalog';
import { AGENT_HUMAN_IDENTITIES, getAgentIdentity } from '../agents/identities';

function extractPortraitImports(): Array<{ agentId: string; relPath: string }> {
  const src = fs.readFileSync(path.join(process.cwd(), 'src/agents/portraits.ts'), 'utf-8');
  const importMap = new Map<string, string>();
  for (const m of src.matchAll(/import\s+(\w+)\s+from\s+['"]\.\.\/(assets\/images\/[^'"]+)['"]/g)) {
    importMap.set(m[1], `src/${m[2]}`);
  }
  const entries: Array<{ agentId: string; relPath: string }> = [];
  for (const m of src.matchAll(/^\s*([a-z0-9_]+):\s*([a-zA-Z0-9_]+Portrait),/gm)) {
    const relPath = importMap.get(m[2]);
    if (relPath) {
      entries.push({ agentId: m[1], relPath });
    }
  }
  return entries;
}

describe('Auditoria de retratos e identidades dos agentes', () => {
  it('mantém identidade humana completa para todos os 38 agentes do catálogo', () => {
    expect(AGENT_TALENT_CATALOG.length).toBe(38);
    for (const def of AGENT_TALENT_CATALOG) {
      const id = AGENT_HUMAN_IDENTITIES[def.id];
      expect(id, `Identidade ausente para ${def.id}`).toBeDefined();
      expect(id.name.trim().length).toBeGreaterThan(3);
      expect(id.roleTitle.trim().length).toBeGreaterThan(3);
      expect(id.initials.trim().length).toBeGreaterThanOrEqual(2);
    }
  });

  it('mapeia 18 retratos fotográficos únicos, existentes em disco e cobrindo 100% da liderança e líderes de departamento', () => {
    const entries = extractPortraitImports();
    expect(entries.length).toBe(18);

    const uniqueFiles = new Set<string>();
    const portraitAgentIds = new Set<string>();
    for (const { agentId, relPath } of entries) {
      expect(portraitAgentIds.has(agentId)).toBe(false);
      expect(uniqueFiles.has(relPath), `Imagem duplicada: ${relPath}`).toBe(false);
      portraitAgentIds.add(agentId);
      uniqueFiles.add(relPath);

      const absPath = path.join(process.cwd(), relPath);
      expect(fs.existsSync(absPath), `Arquivo ausente: ${relPath}`).toBe(true);
      const stat = fs.statSync(absPath);
      expect(stat.size).toBeGreaterThan(10_000);

      // Confirma assinatura JPEG real (0xFF 0xD8)
      const header = fs.readFileSync(absPath).subarray(0, 2);
      expect(header[0]).toBe(0xff);
      expect(header[1]).toBe(0xd8);
      expect(AGENT_HUMAN_IDENTITIES[agentId]).toBeDefined();
    }

    // 100% da direção/implantação e todos os 7 líderes de departamento precisam ter foto
    const requiredLeadIds = [
      'technical_director',
      'chief_of_staff',
      'onboarding_guide',
      'market_research_lead',
      'valuation_engineering_lead',
      'documentation_lead',
      'compliance_lead',
      'inspection_lead',
      'technical_reports_lead',
      'quality_audit_lead',
    ];
    for (const leadId of requiredLeadIds) {
      expect(portraitAgentIds.has(leadId), `Líder sem retrato: ${leadId}`).toBe(true);
    }
    expect(PERMANENT_DEPARTMENTS.length).toBeGreaterThanOrEqual(7);
    expect(getAgentIdentity('onboarding_guide').name).toBe('Clara Mendes');
  });

  it('usa fonte única de retratos e identidades na LandingPageView', () => {
    const landing = fs.readFileSync(
      path.join(process.cwd(), 'src/components/LandingPageView.tsx'),
      'utf-8',
    );
    expect(landing).toContain('getAgentPortrait');
    expect(landing).toContain('getAgentIdentity');
    expect(landing).not.toContain('/src/assets/images/agent_');
  });
});

describe('Reestruturação da Central de Inteligência e integração ao sidebar', () => {
  it('remove abas horizontais duplicadas e integra subitens ao sidebar principal', () => {
    const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf-8');
    const intelSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/IntelligenceCenterView.tsx'),
      'utf-8',
    );
    const chatSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/intelligence/ChatWorkspace.tsx'),
      'utf-8',
    );
    const sidebarSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/intelligence/ConversationSidebar.tsx'),
      'utf-8',
    );

    // Sidebar principal possui o grupo Central de Inteligência com os 5 subitens
    expect(appSrc).toContain("label: 'Conversas'");
    expect(appSrc).toContain("label: 'Equipe de especialistas'");
    expect(appSrc).toContain("label: 'Atividades'");
    expect(appSrc).toContain("label: 'Aprovações'");
    expect(appSrc).toContain("label: 'Histórico'");

    // Área principal libera largura total sem max-w-7xl na Central
    expect(appSrc).toContain('max-w-none p-0');

    // Central não possui mais menu horizontal antigo de abas
    expect(intelSrc).not.toContain('const tabs: Array<');
    expect(intelSrc).not.toContain('Secondary area tabs');

    // Painel contextual começa fechado por padrão e é alternável
    expect(chatSrc).toContain('useState(false)');
    expect(chatSrc).toContain('ConversationContextPanel');
    expect(chatSrc).toContain('setPendingAction(null)');

    // Sem borda grossa lateral esquerda na lista de conversas
    expect(sidebarSrc).not.toContain('border-l-2 border-l-brand');
  });
});
