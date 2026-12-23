import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AGENT_TALENT_CATALOG, CHIEF_OF_STAFF_ID } from '../agents/catalog';
import { buildAgentSystemInstruction } from '../agents/agentConstitution';

describe('Agent constitutions and user communication', () => {
  it('keeps one individual operational document for every catalog agent', () => {
    expect(AGENT_TALENT_CATALOG).toHaveLength(38);
    for (const agent of AGENT_TALENT_CATALOG) {
      const path = join(process.cwd(), 'docs', 'agents', agent.departmentId, agent.id + '.md');
      expect(existsSync(path), 'Documento ausente para ' + agent.id).toBe(true);
      const content = readFileSync(path, 'utf8');
      expect(content).toContain(agent.name);
      expect(content).toContain(agent.mission);
      expect(content).toContain('Protocolo de conversa com o usuário');
    }
  });
  it('builds a role-specific prompt with accessible language and useful continuity', () => {
    const coordinator = AGENT_TALENT_CATALOG.find((agent) => agent.id === CHIEF_OF_STAFF_ID)!;
    const prompt = buildAgentSystemInstruction(coordinator);
    expect(prompt).toContain('português brasileiro natural');
    expect(prompt).toContain('Faça uma pergunta por vez');
    expect(prompt).toContain('sugestão concreta ou pergunta contextual');
    expect(prompt).toContain(coordinator.mission);
    expect(prompt).toContain('Não finja ser uma pessoa');
  });
  it('keeps tool and delegation boundaries explicit in each prompt', () => {
    for (const agent of AGENT_TALENT_CATALOG) {
      const prompt = buildAgentSystemInstruction(agent);
      expect(prompt).toContain(agent.name);
      expect(prompt).toContain('Ferramentas autorizadas pelo catálogo');
      expect(prompt).toContain('superior');
      if (agent.canDelegateTo?.length) expect(prompt).toContain('Pode delegar diretamente para');
    }
  });
});