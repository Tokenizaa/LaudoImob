import { describe, expect, it } from 'vitest';
import { NATIVE_TEMPLATES } from '../data/nativeTemplates';

describe('modelo rural de avaliação', () => {
  const template = NATIVE_TEMPLATES.find((item) => item.code === 'MOD-AV-RUR');

  it('publica estrutura rural ampliada e versionada', () => {
    expect(template).toBeDefined();
    expect(template?.version).toBe('1.1.0');
    expect(template?.normativeCodes).toEqual(expect.arrayContaining(['ABNT NBR 14653-1', 'ABNT NBR 14653-3']));
    expect(template?.sections).toHaveLength(16);
    expect(new Set(template?.sections.map((section) => section.id)).size).toBe(16);
    expect(template?.sections.every((section) => section.required)).toBe(true);
  });

  it('separa tópicos que exigem análise profissional da composição automática', () => {
    const manualSections = template?.sections.filter((section) =>
      ['Uso e Ocupação do Solo', 'Acesso, Infraestrutura e Logística', 'Recursos Naturais e Restrições de Uso',
        'Benfeitorias Reprodutivas e Não Reprodutivas', 'Culturas, Pastagens e Exploração Econômica'].some((title) => section.title.includes(title)),
    );
    expect(manualSections).toHaveLength(5);
    expect(manualSections?.every((section) => !section.autoSource)).toBe(true);
    expect(template?.sections.some((section) => section.autoSource === 'market_diagnosis')).toBe(true);
    expect(template?.sections.some((section) => section.autoSource === 'samples_and_calc')).toBe(true);
    expect(template?.sections.some((section) => section.autoSource === 'annexes')).toBe(true);
  });
});
