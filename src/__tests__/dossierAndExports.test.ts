import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { generateTechnicalReportPdf } from '../engine/reportPdfEngine';
import {
  buildDossierZip,
  generateConsolidatedDossierPdf,
  mapDocumentCategoryToFolder,
  type StandaloneDocType,
} from '../engine/dossierExportEngine';
import {
  computeSha256Hex,
  formatFileSize,
  sanitizeFileName,
} from '../lib/fileStorage';
import type {
  Organization,
  Property,
  PropertyDocument,
  PropertyDocumentCategory,
  PropertyEvidence,
  TechnicalJob,
  TechnicalReport,
  ReportVersion,
  MarketSample,
  MarketListingCandidate,
} from '../types/domain';

const sampleOrg: Organization = {
  id: 'org_test',
  name: 'BaseTécnica Engenharia Teste',
  cnpj: '00.000.000/0001-00',
  city: 'São Paulo',
  state: 'SP',
  ownerUid: 'uid_owner',
};

const sampleProperty: Property = {
  id: 'prop_01',
  code: 'IMV-101',
  title: 'Edifício Paulista — Apto 82',
  category: 'urbano',
  propertyType: 'Apartamento',
  address: 'Alameda Exemplo, 420',
  city: 'São Paulo',
  state: 'SP',
  matricula: '123.456',
  landArea: 0,
  builtArea: 142,
  privateArea: 118,
  constructiveStandard: 'Alto',
  structuralSystem: 'Concreto armado',
  roofType: 'Laje impermeabilizada',
  conservationState: 'Bom (C)',
  fieldVerification: {
    matricula: 'confirmado_documentalmente',
    address: 'confirmado_documentalmente',
    ownerName: 'declarado',
  },
  createdBy: 'uid_owner',
};

const sampleJobs: TechnicalJob[] = [
  {
    id: 'job_01',
    code: 'AV-01',
    title: 'Avaliação de Mercado',
    modality: 'avaliacao_urbana',
    status: 'analise',
    propertyId: 'prop_01',
    referenceDate: '2026-11-01',
    valuationMethod: 'comparativo_direto',
    estimatedValue: 1380000,
    createdBy: 'uid_owner',
  },
];

describe('fileStorage helpers', () => {
  it('sanitizes accented and special characters in filenames', () => {
    expect(sanitizeFileName('Matrícula nº 123/456 (cópia).pdf')).toBe(
      'Matricula_n_123_456_copia_.pdf',
    );
    expect(sanitizeFileName('')).toBe('arquivo');
  });

  it('formats file sizes cleanly', () => {
    expect(formatFileSize(undefined)).toBe('—');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2.0 KB');
    expect(formatFileSize(3 * 1024 * 1024)).toBe('3.00 MB');
  });

  it('computes SHA-256 hex digest deterministically', async () => {
    const blob = new Blob(['BaseTecnica'], { type: 'text/plain' });
    const hash = await computeSha256Hex(blob);
    expect(hash).toHaveLength(64);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('mapDocumentCategoryToFolder', () => {
  it('maps every PropertyDocumentCategory to the structured dossier folder', () => {
    const expected: Record<PropertyDocumentCategory, string> = {
      matricula_registro: '02_DOCUMENTACAO',
      certidao: '02_DOCUMENTACAO',
      escritura: '02_DOCUMENTACAO',
      alvara_licenca: '02_DOCUMENTACAO',
      habite_se: '02_DOCUMENTACAO',
      documento_municipal: '02_DOCUMENTACAO',
      documento_ambiental: '02_DOCUMENTACAO',
      planta: '03_PLANTAS_E_PROJETOS',
      projeto_arquitetonico: '03_PLANTAS_E_PROJETOS',
      projeto_complementar: '03_PLANTAS_E_PROJETOS',
      vistoria: '05_VISTORIAS',
      avaliacao: '06_AVALIACOES',
      pericia: '07_PERICIAS',
      laudo_parecer: '08_LAUDOS_E_PARECERES',
      memoria_calculo: '09_MEMORIAS_DE_CALCULO',
      outro: '02_DOCUMENTACAO',
    };
    (Object.keys(expected) as PropertyDocumentCategory[]).forEach((cat) => {
      expect(mapDocumentCategoryToFolder(cat)).toBe(expected[cat]);
    });
  });
});

describe('buildDossierZip', () => {
  it('creates a valid ZIP containing only non-empty folders and INDICE_DOSSIE.txt', async () => {
    const metadataOnlyDoc: PropertyDocument = {
      id: 'd_meta',
      propertyId: 'prop_01',
      name: 'Certidão sem anexo',
      category: 'certidao',
      conferenceStatus: 'pendente',
      storageBackend: 'metadata_only',
      createdBy: 'uid_owner',
    };

    const res = await buildDossierZip({
      property: sampleProperty,
      documents: [metadataOnlyDoc],
      evidence: [],
      includeIdentificationSummary: true,
    });

    expect(res.packedCount).toBe(1);
    expect(res.foldersCreated).toEqual(['01_IDENTIFICACAO']);
    expect(res.skippedItems).toHaveLength(1);
    expect(res.skippedItems[0].name).toBe('Certidão sem anexo');

    const loaded = await JSZip.loadAsync(await res.blob.arrayBuffer());
    const files = Object.keys(loaded.files);
    expect(files).toContain('DOSSIE_IMOVEL/01_IDENTIFICACAO/FICHA_IDENTIFICACAO.txt');
    expect(files).toContain('DOSSIE_IMOVEL/INDICE_DOSSIE.txt');
    // Must NOT create empty folders for absent categories
    expect(files.some((f) => f.includes('03_PLANTAS_E_PROJETOS'))).toBe(false);
    expect(files.some((f) => f.includes('04_EVIDENCIAS'))).toBe(false);
    expect(files.some((f) => f.includes('06_AVALIACOES'))).toBe(false);

    const manifest = await loaded.file('DOSSIE_IMOVEL/INDICE_DOSSIE.txt')!.async('string');
    expect(manifest).toContain('IMV-101');
    expect(manifest).toContain('[IGNORADO] Certidão sem anexo');
  });

  it('includes the extraction record and text bound to the original document hash', async () => {
    const sourceHash = 'a'.repeat(64);
    const document: PropertyDocument = {
      id: 'd_extracted',
      propertyId: 'prop_01',
      name: 'Matrícula 123',
      category: 'matricula_registro',
      conferenceStatus: 'conferido',
      storageBackend: 'metadata_only',
      sha256: sourceHash,
      createdBy: 'uid_owner',
      extraction: {
        id: 'pdx_01',
        organizationId: 'org_test',
        propertyId: 'prop_01',
        documentId: 'd_extracted',
        sourceSha256: sourceHash,
        status: 'concluido',
        reviewStatus: 'pendente',
        extractedText: 'Matrícula nº 12345. Área privativa: 82,50 m².',
        structuredData: { documentType: 'matricula' },
        fieldEvidence: [{
          key: 'area_privativa',
          label: 'Área privativa',
          value: '82,50 m²',
          page: 1,
          quote: 'Área privativa: 82,50 m²',
          confidence: 0.98,
          evidenceVerified: true,
        }],
        warnings: [],
        pageCount: 1,
        extractorVersion: '1.0.0',
        modelName: 'test-model',
        createdAt: '2026-12-27T00:00:00.000Z',
      },
    };

    const result = await buildDossierZip({
      property: sampleProperty,
      documents: [document],
      evidence: [],
    });
    const loaded = await JSZip.loadAsync(await result.blob.arrayBuffer());
    const files = Object.keys(loaded.files);
    const extractionJsonPath = files.find((file) => file.includes('10_EXTRACOES_DOCUMENTAIS/') && file.endsWith('_EXTRACAO.json'));
    const extractedTextPath = files.find((file) => file.includes('10_EXTRACOES_DOCUMENTAIS/') && file.endsWith('_TEXTO_EXTRAIDO.txt'));

    expect(result.packedCount).toBe(2);
    expect(result.skippedItems).toHaveLength(1);
    expect(extractionJsonPath).toBeTruthy();
    expect(extractedTextPath).toBeTruthy();
    const extractionJson = JSON.parse(await loaded.file(extractionJsonPath!)!.async('string'));
    expect(extractionJson.originalSha256).toBe(sourceHash);
    expect(extractionJson.reviewStatus).toBe('pendente');
    expect(await loaded.file(extractedTextPath!)!.async('string')).toContain('Área privativa');
  });

  it('includes captured candidates, incorporated samples, source snapshots and image URLs in the dossier ZIP', async () => {
    const image = {
      url: 'https://cdn.exemplo.com/fachada.jpg',
      position: 0,
      isMain: true,
      portal: 'Portal de teste',
      listingUrl: 'https://exemplo.com.br/imovel/42',
      collectedAtIso: '2026-12-27T12:00:00.000Z',
    };
    const candidate: MarketListingCandidate = {
      id: 'candidate_42',
      searchId: 'run_42',
      providerId: 'portal_teste',
      sourceName: 'Portal de teste',
      listingUrl: 'https://exemplo.com.br/imovel/42',
      title: 'Apartamento anunciado',
      transactionType: 'oferta',
      dataNature: 'anuncio',
      totalPrice: 500000,
      area: 100,
      city: 'São Paulo',
      state: 'SP',
      images: [image],
      reviewStatus: 'incorporado',
      incorporatedSampleId: 'sample_42',
    };
    const sample: MarketSample = {
      id: 'sample_42',
      code: 'AM-01',
      source: 'Portal de teste',
      transactionType: 'oferta',
      totalPrice: 475000,
      area: 100,
      unitPrice: 4750,
      factorOffer: 0.95,
      factorOfferJustification: 'Ajuste de 5% fundamentado em evidência documentada.',
      sourceCandidateId: 'candidate_42',
      sourceSnapshot: { candidateId: 'candidate_42', dataNature: 'anuncio' },
      images: [image],
      listingUrl: 'https://exemplo.com.br/imovel/42',
      snapshotSha256: 'a'.repeat(64),
      createdBy: 'uid_owner',
    };

    const result = await buildDossierZip({
      property: sampleProperty,
      documents: [],
      evidence: [],
      marketCandidates: [candidate],
      technicalArtifacts: [{
        job: sampleJobs[0],
        inspections: [],
        findings: [],
        photos: [],
        calculations: [],
        reports: [],
        reportVersions: [],
        samples: [sample],
      }],
      includeIdentificationSummary: true,
    });

    const loaded = await JSZip.loadAsync(await result.blob.arrayBuffer());
    const files = Object.keys(loaded.files);
    expect(files).toContain('DOSSIE_IMOVEL/11_PESQUISA_DE_MERCADO/CANDIDATOS_COLETADOS.json');
    expect(files).toContain('DOSSIE_IMOVEL/11_PESQUISA_DE_MERCADO/AV-01_AMOSTRAS_DE_MERCADO.json');
    expect(files).toContain('DOSSIE_IMOVEL/11_PESQUISA_DE_MERCADO/AV-01_AMOSTRAS_DE_MERCADO.csv');
    const candidatesJson = JSON.parse(await loaded.file('DOSSIE_IMOVEL/11_PESQUISA_DE_MERCADO/CANDIDATOS_COLETADOS.json')!.async('string'));
    expect(candidatesJson.candidates[0].images[0].url).toBe(image.url);
    const samplesJson = JSON.parse(await loaded.file('DOSSIE_IMOVEL/11_PESQUISA_DE_MERCADO/AV-01_AMOSTRAS_DE_MERCADO.json')!.async('string'));
    expect(samplesJson.samples[0].sourceSnapshot.dataNature).toBe('anuncio');
    expect(samplesJson.samples[0].images[0].url).toBe(image.url);
    const samplesCsv = await loaded.file('DOSSIE_IMOVEL/11_PESQUISA_DE_MERCADO/AV-01_AMOSTRAS_DE_MERCADO.csv')!.async('string');
    expect(samplesCsv).toContain('candidate_42');
    expect(samplesCsv).toContain('fachada.jpg');
  });

  it('refuses to label a dossier complete when an issued report has no catalogued original PDF', async () => {
    const report = { id: 'rep_issued', status: 'emitido', activeVersion: 1 } as TechnicalReport;
    const version = {
      id: 'rep_issued_v1',
      versionNumber: 1,
      status: 'emitido',
      issuedBy: 'uid_owner',
    } as ReportVersion;
    await expect(buildDossierZip({
      property: sampleProperty,
      documents: [],
      evidence: [],
      technicalArtifacts: [{
        job: sampleJobs[0],
        inspections: [],
        findings: [],
        photos: [],
        calculations: [],
        reports: [report],
        reportVersions: [version],
        issuedReportFiles: [],
      }],
      includeIdentificationSummary: true,
    })).rejects.toThrow(/PDF original catalogado/);
  });

  it('requires original PDFs for every historical version, not only the active version', async () => {
    const report = { id: 'rep_history', status: 'retificado', activeVersion: 2 } as TechnicalReport;
    const versions = [
      { id: 'rep_history_v1', versionNumber: 1, status: 'emitido', issuedBy: 'uid_owner' },
      { id: 'rep_history_v2', versionNumber: 2, status: 'retificado', issuedBy: 'uid_owner' },
    ] as ReportVersion[];
    await expect(buildDossierZip({
      property: sampleProperty,
      documents: [],
      evidence: [],
      technicalArtifacts: [{
        job: sampleJobs[0],
        inspections: [],
        findings: [],
        photos: [],
        calculations: [],
        reports: [report],
        reportVersions: versions,
        issuedReportFiles: [{
          id: 'pdf-v2',
          reportId: 'rep_history',
          versionNumber: 2,
          fileName: 'laudo-v2.pdf',
          storageBucket: 'reports',
          storagePath: 'org/rep/v2.pdf',
          sha256: 'a'.repeat(64),
        }],
      }],
      includeIdentificationSummary: true,
    })).rejects.toThrow(/versão histórica rep_history_v1 não possui seu PDF original/);
  });

  it('rejects an issued report when its immutable version record is missing', async () => {
    const report = {
      id: 'rep_without_version',
      status: 'emitido',
      activeVersion: 1,
    } as TechnicalReport;
    await expect(buildDossierZip({
      property: sampleProperty,
      documents: [],
      evidence: [],
      technicalArtifacts: [{
        job: sampleJobs[0],
        inspections: [],
        findings: [],
        photos: [],
        calculations: [],
        reports: [report],
        reportVersions: [],
        issuedReportFiles: [],
      }],
      includeIdentificationSummary: true,
    })).rejects.toThrow(/versão imutável correspondente/);
  });

  it('throws honestly when nothing has an attached binary or summary', async () => {
    const metadataOnlyEv: PropertyEvidence = {
      id: 'e_meta',
      propertyId: 'prop_01',
      title: 'Anotação de campo',
      kind: 'registro_vistoria',
      statementNature: 'observacao_direta',
      storageBackend: 'metadata_only',
      createdBy: 'uid_owner',
    };

    await expect(
      buildDossierZip({
        property: sampleProperty,
        documents: [],
        evidence: [metadataOnlyEv],
        includeIdentificationSummary: false,
      }),
    ).rejects.toThrow(/Nenhum arquivo binário/);
  });
});

describe('deterministic technical report PDF', () => {
  it('produces identical PDF bytes for the same report snapshot and reference date', async () => {
    const payload = {
      organization: sampleOrg,
      job: sampleJobs[0],
      report: {
        id: 'rep_deterministic',
        title: 'Laudo de Avaliação',
        templateId: 'tpl-avaliacao-urbana',
        templateVersion: '1.0.0',
        normativeEdition: 'ABNT NBR 14653-1:2019',
        status: 'emitido',
        activeVersion: 1,
        locked: true,
        sections: [
          { id: 's1', number: '1', title: 'Identificação', content: 'Solicitante e objetivo registrados.' },
          { id: 's2', number: '2', title: 'Amostras', content: '', autoSource: 'samples' },
        ],
        responsibleName: 'Engenheiro Responsável',
        responsibleCouncil: 'CREA 12345',
        artRrtNumber: 'ART-12345',
        createdBy: 'uid_owner',
      } as TechnicalReport,
      property: sampleProperty,
      samples: [
        { id: 'real-sample', code: 'AM-01', source: 'Fonte pública real', transactionType: 'oferta' as const, totalPrice: 500000, area: 100, unitPrice: 5000, createdBy: 'uid_owner' },
        { id: 'demo-sample', code: 'DEMO-01', source: 'Registro demonstrativo', transactionType: 'oferta' as const, totalPrice: 990000, area: 100, unitPrice: 9900, isDemo: true, createdBy: 'uid_owner' },
      ],
      calculations: [],
      findings: [],
      photos: [],
      documents: [],
    };
    const first = await generateTechnicalReportPdf(payload);
    const second = await generateTechnicalReportPdf(payload);
    const firstBytes = new Uint8Array(first.output('arraybuffer'));
    const secondBytes = new Uint8Array(second.output('arraybuffer'));
    expect(firstBytes).toEqual(secondBytes);
    const pdfPageContent = JSON.stringify((first as unknown as { internal: { pages: unknown[] } }).internal.pages);
    expect(pdfPageContent).toContain('Fonte pública real');
    expect(pdfPageContent).not.toContain('Registro demonstrativo');
  });
});

describe('generateConsolidatedDossierPdf', () => {
  const docTypes: StandaloneDocType[] = [
    'dossie_completo',
    'ficha_cadastral',
    'relatorio_fotografico',
    'resumo_executivo',
    'anexos_tecnicos',
  ];

  it.each(docTypes)('generates a non-empty valid PDF for docType=%s', async (docType) => {
    const docs: PropertyDocument[] = [
      {
        id: 'd1',
        propertyId: 'prop_01',
        name: 'Matrícula Atualizada',
        category: 'matricula_registro',
        conferenceStatus: 'conferido',
        storageBackend: 'metadata_only',
        createdBy: 'uid_owner',
      },
    ];
    const evs: PropertyEvidence[] = [
      {
        id: 'e1',
        propertyId: 'prop_01',
        title: 'Fachada Leste',
        kind: 'fotografia',
        statementNature: 'observacao_direta',
        recordedDate: '2026-11-02',
        description: 'Registro geral da fachada.',
        storageBackend: 'metadata_only',
        createdBy: 'uid_owner',
      },
    ];

    const pdf = await generateConsolidatedDossierPdf({
      organization: sampleOrg,
      property: sampleProperty,
      docType,
      documents: docs,
      evidence: evs,
      jobs: sampleJobs,
    });

    expect(pdf.getNumberOfPages()).toBeGreaterThanOrEqual(1);
    const bytes = pdf.output('arraybuffer');
    expect(bytes.byteLength).toBeGreaterThan(2000);
    const header = new TextDecoder().decode(bytes.slice(0, 5));
    expect(header).toBe('%PDF-');
  });
});

describe('Supabase schema & RLS static checks for dossier tables', () => {
  const schemaText = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261223060635_20261222000001_initial_schema.sql'),
    'utf8',
  );
  const rlsText = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261223060642_20261222000002_rls_and_rbac.sql'),
    'utf8',
  );
  const storageSqlText = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261223060646_20261222000003_storage.sql'),
    'utf8',
  );

  it('defines all 4 dossier tables linked to properties', () => {
    expect(schemaText).toContain('CREATE TABLE IF NOT EXISTS public.documents');
    expect(schemaText).toContain('CREATE TABLE IF NOT EXISTS public.property_evidence');
    expect(schemaText).toContain('CREATE TABLE IF NOT EXISTS public.property_history_events');
    expect(schemaText).toContain('CREATE TABLE IF NOT EXISTS public.dossier_snapshots');
  });

  it('requires immutable report versions to have a stored PDF with input and output provenance', () => {
    const migration = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/20261227170000_require_pdf_before_report_issue.sql'),
      'utf8',
    );
    expect(migration).toContain('report_files');
    expect(migration).toContain('NEW.input_sha256 := v_file.input_sha256');
    expect(migration).toContain('NEW.output_sha256 := v_file.sha256');
    expect(migration).toContain('NEW.generated_at := now()');
  });

  it('guards emitido/retificado statuses and enforces atomic snapshot creation', () => {
    expect(schemaText).toContain("'emitido'");
    expect(schemaText).toContain("'retificado'");
    expect(rlsText).toContain('create_dossier_snapshot_atomic');
    expect(rlsText).toContain('issue_report_version_atomic');
  });

  it('keeps history, snapshots, and evidence RLS-protected and append-only', () => {
    expect(rlsText).toContain('ALTER TABLE public.property_history_events ENABLE ROW LEVEL SECURITY');
    expect(rlsText).toContain('ALTER TABLE public.dossier_snapshots ENABLE ROW LEVEL SECURITY');
    expect(rlsText).toContain('ALTER TABLE public.property_evidence ENABLE ROW LEVEL SECURITY');
    expect(rlsText).toContain('property_history_insert');
    expect(rlsText).toContain('dossier_snapshots_insert');
    expect(rlsText).not.toContain('ON public.property_history_events\n  FOR UPDATE');
    expect(rlsText).not.toContain('ON public.dossier_snapshots\n  FOR UPDATE');
  });

  it('enforces private Supabase Storage buckets with 50 MB size limit', () => {
    expect(storageSqlText).toContain("'documents'");
    expect(storageSqlText).toContain("'reports'");
    expect(storageSqlText).toContain('52428800');
    expect(storageSqlText).toContain('public.storage_org_id');
  });
});
