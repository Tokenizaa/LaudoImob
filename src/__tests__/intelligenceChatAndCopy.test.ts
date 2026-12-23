import { describe, expect, it } from 'vitest';
import { AGENT_TALENT_CATALOG, getAgentDefinition } from '../agents/catalog';
import { AGENT_HUMAN_IDENTITIES, getAgentIdentity } from '../agents/identities';
import { CORE_PORTRAIT_AGENT_IDS, getAgentPortrait } from '../agents/portraits';
import { extractMentionedAgentIds, extractMentionToken } from '../components/intelligence/MentionPicker';
import { toUserFriendlyError } from '../lib/userMessages';

describe('Comunicação clara (toUserFriendlyError)', () => {
  it('traduz erros de permissão, rede, chave e JSON técnico para português natural', () => {
    const cases: Array<[unknown, RegExp]> = [
      [
        new Error('{"error":"Missing or insufficient permissions.","operationType":"get","path":"users/123"}'),
        /permissão/i,
      ],
      [new Error('NVIDIA_API_KEY ausente no servidor'), /assistente avançado/i],
      [new Error('Invalid payload schema received'), /revisadas/i],
      [new Error('Request timed out after 30000ms'), /demorou mais/i],
      [new Error('IndexedDB quota exceeded'), /dispositivo/i],
      [new Error('HTTP 500 Internal Server Error'), /Tente novamente/i],
    ];

    for (const [input, expected] of cases) {
      const msg = toUserFriendlyError(input);
      expect(msg).toMatch(expected);
      expect(msg).not.toMatch(/\b(firestore|payload|indexeddb|nvidia_api_key|http 500|mutation|workflow)\b/i);
    }
  });

  it('preserva mensagens curtas e já amigáveis em português', () => {
    const friendly = 'Informe o endereço completo do imóvel antes de salvar.';
    expect(toUserFriendlyError(new Error(friendly))).toBe(friendly);
  });
});

describe('Identidade humana dos especialistas', () => {
  it('atribui nome completo único, cargo e bio para todos os agentes do catálogo', () => {
    const names = new Set<string>();
    for (const entry of AGENT_TALENT_CATALOG) {
      const identity = AGENT_HUMAN_IDENTITIES[entry.id];
      expect(identity, `Identidade ausente para ${entry.id}`).toBeDefined();
      expect(identity.name.split(' ').length).toBeGreaterThanOrEqual(2);
      expect(identity.roleTitle.trim().length).toBeGreaterThan(3);
      expect(identity.shortBio.trim().length).toBeGreaterThan(15);
      expect(names.has(identity.name), `Nome duplicado: ${identity.name}`).toBe(false);
      names.add(identity.name);

      const hydrated = getAgentDefinition(entry.id);
      expect(hydrated?.id).toBe(entry.id);
      expect(hydrated?.name).toBe(identity.name);
      expect(hydrated?.shortBio).toBe(identity.shortBio);
    }
  });

  it('mantém 18 retratos fotográficos locais distintos para a liderança, líderes de departamento e especialistas prioritários', () => {
    expect(CORE_PORTRAIT_AGENT_IDS).toHaveLength(18);
    const urls = CORE_PORTRAIT_AGENT_IDS.map((id) => getAgentPortrait(id));
    for (const url of urls) {
      expect(typeof url).toBe('string');
      expect((url ?? '').length).toBeGreaterThan(0);
    }
    expect(new Set(urls).size).toBe(18);
  });
});

describe('Menções (@) no chat colaborativo', () => {
  const sampleAgents = AGENT_TALENT_CATALOG.map((a) => ({
    id: a.id,
    name: getAgentIdentity(a.id).name,
  }));

  it('extrai token de menção ativa inclusive com acentuação', () => {
    expect(extractMentionToken('Olá @')).toBe('');
    expect(extractMentionToken('Peça para @Patríc')).toBe('Patríc');
    expect(extractMentionToken('email@dominio.com')).toBeNull();
  });

  it('reconhece agentes mencionados por nome completo ou primeiro nome', () => {
    const mentioned = extractMentionedAgentIds(
      '@Helena Costa pode envolver @Eduardo e @Fernanda Ribeiro?',
      sampleAgents,
    );
    expect(mentioned).toContain('chief_of_staff');
    expect(mentioned).toContain('quality_audit_lead');
    expect(mentioned).toContain('valuation_engineering_lead');
  });
});
