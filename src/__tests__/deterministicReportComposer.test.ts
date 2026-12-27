import { describe, expect, it } from 'vitest';
import { buildDeterministicReportSections, buildReportProvenanceLedger } from '../engine/deterministicReportComposer';
import type { ReportSectionContent, TechnicalJob } from '../types/domain';

describe('deterministic report composer', () => {
  it('builds factual sections from persisted job data and preserves manually authored sections', () => {
    const job = {
      id: 'job-1',
      title: 'Avaliação de apartamento',
      modality: 'avaliacao_urbana',
      status: 'analise',
      objective: 'Estimar o valor de mercado',
      purpose: 'Garantia bancária',
      referenceDate: '2026-12-27',
      createdBy: 'user-1',
    } as TechnicalJob;
    const templateSections: ReportSectionContent[] = [
      { id: 's1', number: '1', title: 'Identificação', content: 'Identificação do solicitante e objetivo.', autoSource: 'job_client', required: true },
      { id: 's2', number: '2', title: 'Documentação', content: 'Relação de documentos examinados.', autoSource: 'property_docs', required: true },
      { id: 's3', number: '3', title: 'Diagnóstico de Mercado', content: 'Apresentar diagnóstico do mercado local.', autoSource: 'market_diagnosis', required: true },
      { id: 's4', number: '4', title: 'Análise Técnica', content: 'Apresentar análise técnica manual.', required: true },
      { id: 's5', number: '5', title: 'Pressupostos', content: 'Descrever premissas e limitações.', autoSource: 'assumptions', required: true },
      { id: 's6', number: '6', title: 'Metodologia', content: 'Indicar método e modelo.', autoSource: 'methodology', required: true },
      { id: 's7', number: '7', title: 'Anexos', content: 'Listar anexos.', autoSource: 'annexes', required: true },
    ];
    const params = {
      templateSections,
      currentSections: [
        ...templateSections.slice(0, 2),
        templateSections[2],
        { ...templateSections[3], content: 'O mercado local apresenta oferta observável no período de referência.' },
        ...templateSections.slice(4),
      ],
      job,
      documents: [],
      samples: [
        { id: 'm1', code: 'M1', source: 'Portal A', transactionType: 'oferta' as const, totalPrice: 500000, area: 100, unitPrice: 5000, neighborhood: 'Centro', city: 'Porto Alegre', state: 'RS', createdBy: 'user-1' },
        { id: 'm2', code: 'M2', source: 'Portal B', transactionType: 'oferta' as const, totalPrice: 520000, area: 100, unitPrice: 5200, neighborhood: 'Centro', city: 'Porto Alegre', state: 'RS', createdBy: 'user-1' },
        { id: 'm3', code: 'M3', source: 'Registro C', transactionType: 'transacao' as const, totalPrice: 510000, area: 100, unitPrice: 5100, neighborhood: 'Centro', city: 'Porto Alegre', state: 'RS', createdBy: 'user-1' },
        { id: 'm4', code: 'M4', source: 'Demonstração', transactionType: 'oferta' as const, totalPrice: 990000, area: 100, unitPrice: 9900, neighborhood: 'Centro', city: 'Porto Alegre', state: 'RS', isDemo: true, createdBy: 'user-1' },
      ],
      calculations: [],
      findings: [],
      photos: [],
      responsibleName: 'Engenheiro Responsável',
      responsibleCouncil: 'CREA 12345',
      artRrtNumber: 'ART-12345',
    };
    const first = buildDeterministicReportSections(params);
    const second = buildDeterministicReportSections(params);
    expect(first).toEqual(second);
    expect(first[0].content).toContain('Não informado');
    expect(first[0].content).toContain('27/12/2026');
    expect(first[1].content).toContain('Nenhum documento técnico');
    expect(first[2].content).toContain('3 referências válidas');
    expect(first[2].content).not.toContain('Demonstração');
    expect(first[2].content).toContain('1 transação(ões)');
    expect(first[3].content).toBe('O mercado local apresenta oferta observável no período de referência.');
    expect(first[4].content).toContain('Não há ressalvas específicas registradas');
    expect(first[5].content).toContain('Método de avaliação e memória de cálculo ainda não registrados');
    expect(first[6].content).toContain('Anexo I — memória de cálculo: pendente');
    const refreshed = buildDeterministicReportSections({
      ...params,
      currentSections: first,
      job: { ...job, objective: 'Estimar o valor de liquidação forçada' },
    });
    expect(refreshed[0].content).toContain('liquidação forçada');
    expect(refreshed[2].content).toBe(first[2].content);
    expect(refreshed[3].content).toBe('O mercado local apresenta oferta observável no período de referência.');
    const manuallyEdited = buildDeterministicReportSections({
      ...params,
      currentSections: [
        { ...first[0], content: 'Texto manual revisado pelo responsável técnico.', generatedBy: 'manual' },
        ...first.slice(1),
      ],
      job: { ...job, objective: 'Objetivo atualizado' },
    });
    expect(manuallyEdited[0].content).toBe('Texto manual revisado pelo responsável técnico.');
    const ledger = buildReportProvenanceLedger({
      sections: first,
      job,
      documents: [],
      samples: params.samples,
      calculations: [],
      findings: [],
      photos: [],
    });
    expect(ledger[0].sourceReferences.some((source) => source.type === 'technical_job' && source.id === job.id)).toBe(true);
    expect(ledger[2].sourceReferences).toHaveLength(3);
    expect(ledger[2].sourceReferences.some((source) => source.id === 'm4')).toBe(false);
    expect(ledger.every((entry) => entry.requiresHumanReview)).toBe(true);
    expect(manuallyEdited[3].content).toBe('O mercado local apresenta oferta observável no período de referência.');
  });
});
