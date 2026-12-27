import { describe, expect, it } from 'vitest';
import { buildDeterministicReportSections } from '../engine/deterministicReportComposer';
import type { ReportSectionContent, TechnicalJob } from '../types/domain';

describe('deterministic report composer', () => {
  it('builds factual sections from persisted job data and preserves manually authored sections', () => {
    const job = {
      id: 'job-1',
      title: 'Avaliação de apartamento',
      modality: 'avaliacao_urbana',
      status: 'analise',
      requesterName: 'Cliente de Teste',
      objective: 'Estimar o valor de mercado',
      purpose: 'Garantia bancária',
      referenceDate: '2026-12-27',
      createdBy: 'user-1',
    } as TechnicalJob;
    const templateSections: ReportSectionContent[] = [
      { id: 's1', number: '1', title: 'Identificação', content: 'Identificação do solicitante e objetivo.', autoSource: 'job_client', required: true },
      { id: 's2', number: '2', title: 'Documentação', content: 'Relação de documentos examinados.', autoSource: 'property_docs', required: true },
      { id: 's3', number: '3', title: 'Diagnóstico de Mercado', content: 'Apresentar diagnóstico do mercado local.', required: true },
    ];
    const params = {
      templateSections,
      currentSections: [
        ...templateSections.slice(0, 2),
        { ...templateSections[2], content: 'O mercado local apresenta oferta observável no período de referência.' },
      ],
      job,
      documents: [],
      samples: [],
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
    expect(first[0].content).toContain('Cliente de Teste');
    expect(first[0].content).toContain('27/12/2026');
    expect(first[1].content).toContain('Nenhum documento técnico');
    expect(first[2].content).toBe('O mercado local apresenta oferta observável no período de referência.');
  });
});
