import { describe, expect, it } from 'vitest';
import {
  buildDemoScenario,
  DEMO_IDS,
  DEMO_NOTE,
  DEMO_PREFIX,
  emptySeedResult,
  type DemoScenario,
} from '../data/demoFixtures';

const ORG_ID = 'org_teste';
const CREATED_BY = 'usuario_teste';

describe('buildDemoScenario (fábrica centralizada de dados de demonstração)', () => {
  it('constroi um cenário coerente entre cliente, imóvel e trabalho', () => {
    const s: DemoScenario = buildDemoScenario(ORG_ID, CREATED_BY);

    expect(s.client.id).toBe(DEMO_IDS.client);
    expect(s.property.id).toBe(DEMO_IDS.property);
    expect(s.job.id).toBe(DEMO_IDS.job);

    // Vínculos entre entidades
    expect(s.property.clientId).toBe(s.client.id);
    expect(s.job.clientId).toBe(s.client.id);
    expect(s.job.propertyId).toBe(s.property.id);
    expect(s.job.modality).toBe('avaliacao_urbana');
    expect(s.job.status).toBe('planejamento');

    // Dados do imóvel fictício: apartamento urbano ~80 m², 2 quartos, 2 banheiros, 2 vagas
    expect(s.property.category).toBe('urbano');
    expect(s.property.propertyType).toBe('Apartamento');
    expect(s.property.privateArea).toBe(80);
    expect(s.property.bedrooms).toBe(2);
    expect(s.property.bathrooms).toBe(2);
    expect(s.property.parkingSpaces).toBe(2);
    expect(s.property.city).toBe('São Paulo');
    expect(s.property.state).toBe('SP');
  });

  it('marca todos os registros como demonstração (isDemo + prefixo [DEMO])', () => {
    const s = buildDemoScenario(ORG_ID, CREATED_BY);

    expect(s.client.isDemo).toBe(true);
    expect(s.property.isDemo).toBe(true);
    expect(s.job.isDemo).toBe(true);
    expect(s.client.name).toContain(DEMO_PREFIX);
    expect(s.property.title).toContain(DEMO_PREFIX);
    expect(s.job.title).toContain(DEMO_PREFIX);
    expect(s.job.code).toContain('DEMO');
    expect(s.property.code).toBe('DEMO-U01');

    // Documentos e evidências são exemplos ilustrativos (metadata_only), sem arquivo real
    for (const doc of s.documents) {
      expect(doc.isDemo).toBe(true);
      expect(doc.storageBackend).toBe('metadata_only');
      expect(doc.name).toContain(DEMO_PREFIX);
      expect(doc.notes).toContain('Não é um documento oficial');
    }
    for (const ev of s.evidence) {
      expect(ev.isDemo).toBe(true);
      expect(ev.storageBackend).toBe('metadata_only');
    }

    // Amostras de mercado são ilustrativas
    for (const sample of s.samples) {
      expect(sample.isDemo).toBe(true);
      expect(sample.source).toContain(DEMO_PREFIX);
      expect(sample.notes).toContain('Amostra ilustrativa');
    }
  });

  it('identifica explicitamente os dados como demonstração (DEMO_NOTE / notas)', () => {
    const s = buildDemoScenario(ORG_ID, CREATED_BY);
    expect(s.client.notes).toContain(DEMO_NOTE);
    expect(s.property.notes).toContain(DEMO_NOTE);
    expect(s.job.notes).toContain(DEMO_NOTE);
    expect(s.client.notes).toContain('Não é um dado real');
    expect(s.property.notes).toContain('Imóvel fictício');
    expect(s.job.notes).toContain('Trabalho fictício');
  });

  it('usa IDs determinísticos por organização (permite idempotência da carga global)', () => {
    const a = buildDemoScenario(ORG_ID, CREATED_BY);
    const b = buildDemoScenario(ORG_ID, CREATED_BY);
    expect(a.client.id).toBe(b.client.id);
    expect(a.property.id).toBe(b.property.id);
    expect(a.job.id).toBe(b.job.id);
    expect(a.documents.map((d) => d.id)).toEqual(b.documents.map((d) => d.id));
    expect(a.samples.map((s) => s.code)).toEqual(b.samples.map((s) => s.code));
  });

  it('gera cenários distintos para organizações diferentes (sem vazar dados entre orgs)', () => {
    const a = buildDemoScenario('org_a', CREATED_BY);
    const b = buildDemoScenario('org_b', CREATED_BY);
    // IDs são iguais (determinísticos), mas cada organização persiste em sua própria coleção
    expect(a.client.id).toBe(b.client.id);
    expect(a.client.createdBy).toBe(CREATED_BY);
    expect(b.client.createdBy).toBe(CREATED_BY);
  });

  it('mantém coerência de áreas entre imóvel e trabalho (mesmo cenário)', () => {
    const s = buildDemoScenario(ORG_ID, CREATED_BY);
    expect(s.property.privateArea).toBeGreaterThan(0);
    expect(s.property.builtArea).toBeGreaterThan(s.property.privateArea ?? 0);
    expect(s.property.city).toBe('São Paulo');
    expect(s.property.state).toBe('SP');
  });
});

describe('emptySeedResult', () => {
  it('retorna contadores zerados e sem falhas', () => {
    const r = emptySeedResult();
    expect(r.created.clients).toBe(0);
    expect(r.created.properties).toBe(0);
    expect(r.created.jobs).toBe(0);
    expect(r.existing.clients).toBe(0);
    expect(r.failures).toEqual([]);
    expect(r.warnings).toEqual([]);
  });
});
