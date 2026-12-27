import { describe, expect, it } from 'vitest';
import { jsPDF } from 'jspdf';
import { extractPropertyDocument } from '../server/documentExtraction';

describe('property document extraction', () => {
  it('parses a generated PDF in the Node runtime before structured extraction', async () => {
    const pdf = new jsPDF();
    pdf.text('Area privativa: 82,50 m2', 12, 20);
    const buffer = Buffer.from(pdf.output('arraybuffer'));
    const result = await extractPropertyDocument({
      buffer,
      mimeType: 'application/pdf',
      fileName: 'matricula.pdf',
      modelExecutor: async () => ({
        status: 'success',
        text: '{}',
        parsedJson: {
          documentType: 'matricula',
          fields: [{
            key: 'area_privativa',
            label: 'Área privativa',
            value: '82,50 m2',
            page: 1,
            quote: 'Area privativa: 82,50 m2',
            confidence: 0.99,
          }],
          warnings: [],
        },
        model: 'test-model',
        usedFastFallback: false,
        elapsedMs: 1,
      }),
    });

    expect(result.pageCount).toBe(1);
    expect(result.extractedText).toContain('Area privativa: 82,50 m2');
    expect(result.fieldEvidence[0].evidenceVerified).toBe(true);
  });

  it('extracts deterministic text and validates quoted fields against the source text', async () => {
    const sourceText = 'MATRÍCULA Nº 12345. Área privativa: 82,50 m². Município: Porto Alegre.';
    const result = await extractPropertyDocument({
      buffer: Buffer.from(sourceText, 'utf8'),
      mimeType: 'text/plain',
      fileName: 'matricula.txt',
      modelExecutor: async () => ({
        status: 'success',
        text: '{}',
        parsedJson: {
          documentType: 'matricula',
          documentNumber: '12345',
          fields: [
            {
              key: 'area_privativa',
              label: 'Área privativa',
              value: '82,50 m²',
              page: 1,
              quote: 'Área privativa: 82,50 m²',
              confidence: 0.98,
            },
          ],
          warnings: [],
        },
        model: 'test-model',
        usedFastFallback: false,
        elapsedMs: 1,
      }),
    });

    expect(result.status).toBe('concluido');
    expect(result.extractedText).toContain(sourceText);
    expect(result.structuredData.documentType).toBe('matricula');
    expect(result.fieldEvidence[0].evidenceVerified).toBe(true);
    expect(result.modelName).toBe('test-model');
  });

  it('keeps image-only field citations unverified until a human checks the original', async () => {
    const result = await extractPropertyDocument({
      buffer: Buffer.from('fake-png-bytes'),
      mimeType: 'image/png',
      fileName: 'iptu.png',
      modelExecutor: async (params) => ({
        status: 'success',
        text: '{}',
        parsedJson: {
          documentType: 'iptu',
          transcription: 'Inscrição imobiliária 123.',
          fields: [
            {
              key: 'inscricao',
              label: 'Inscrição imobiliária',
              value: '123',
              page: 1,
              quote: 'Inscrição imobiliária 123',
              confidence: 0.8,
            },
          ],
          warnings: [],
        },
        model: params.images?.length ? 'vision-test-model' : 'text-test-model',
        usedFastFallback: false,
        elapsedMs: 1,
      }),
    });

    expect(result.status).toBe('revisao_necessaria');
    expect(result.modelName).toBe('vision-test-model');
    expect(result.fieldEvidence[0].evidenceVerified).toBe(false);
  });

  it('does not fabricate structured fields when the model returns no evidence', async () => {
    const result = await extractPropertyDocument({
      buffer: Buffer.from('Documento sem campos reconhecíveis.', 'utf8'),
      mimeType: 'text/plain',
      fileName: 'anotacao.txt',
      modelExecutor: async () => ({
        status: 'success',
        text: '{}',
        parsedJson: { documentType: 'indeterminado', fields: [], warnings: [] },
        model: 'test-model',
        usedFastFallback: false,
        elapsedMs: 1,
      }),
    });

    expect(result.status).toBe('revisao_necessaria');
    expect(result.fieldEvidence).toHaveLength(0);
    expect(result.warnings.some((warning) => warning.includes('Nenhum campo estruturado'))).toBe(true);
  });

  it('preserves unsupported originals without attempting AI extraction', async () => {
    const result = await extractPropertyDocument({
      buffer: Buffer.from('binary'),
      mimeType: 'application/zip',
      fileName: 'anexos.zip',
    });

    expect(result.status).toBe('nao_suportado');
    expect(result.fieldEvidence).toHaveLength(0);
    expect(result.warnings[0]).toContain('Formato não suportado');
  });
});
