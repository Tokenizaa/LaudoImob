import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildDemoReportDraft,
  buildDemoScenario,
  DEMO_DATA_ORIGIN,
  DEMO_DOCUMENT_BANNER,
  DEMO_PREFIX,
  getFirstAccessOnboardingDemoData,
  isDemoMarked,
} from '../data/demoFixtures.ts';
import { generateConsolidatedDossierPdf } from '../engine/dossierExportEngine.ts';
import { generateTechnicalReportPdf } from '../engine/reportPdfEngine.ts';

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relativePath), 'utf8');
}

function pdfContainsText(pdfBuffer: Uint8Array, text: string): boolean {
  const raw = Buffer.from(pdfBuffer).toString('latin1');
  return raw.includes(text);
}

describe('Delegação — Preenchimento com dados fictícios realistas no onboarding (12 testes)', () => {
  it('1. Botão "Preencher com dados de teste" é renderizado nas 6 etapas visíveis do onboarding', () => {
    const code = readProjectFile('src/components/FirstAccessOnboarding.tsx');
    expect(code).toContain('Preencher com dados de teste');
    expect(code).toContain('data-testid={`fill-demo-step-${step}`}');
    // The former client step is intentionally absent from the visible onboarding.
    expect(code).toContain('if (step === 1)');
    expect(code).toContain('if (step === 2)');
    expect(code).toContain('{step === 3 && (');
    expect(code).toContain('if (step === 3)');
    expect(code).toContain('if (step === 4)');
    expect(code).toContain('if (step === 5)');
    expect(code).toContain('markDemoStep(6)');
    expect(code).toContain('setDemoReviewPreview(true)');
  });

  it('2. Cada botão preenche apenas os dados correspondentes à sua etapa atual', () => {
    const code = readProjectFile('src/components/FirstAccessOnboarding.tsx');
    const handlerStart = code.indexOf('const handleFillDemoForCurrentStep');
    const handlerEnd = code.indexOf('const handlePersistStagedDemoDocs');
    const handlerBody = code.slice(handlerStart, handlerEnd);

    expect(handlerBody).toContain('setOrgForm({');
    expect(handlerBody).toContain("documentType: 'CNPJ'");
    expect(code).toContain('onb-org-document-type');
    expect(code).toContain('CNPJ — Pessoa Jurídica');
    expect(code).toContain('CPF — Pessoa Física / profissional autônomo');
    expect(code).toContain("{orgForm.documentType && (");
    expect(code).toContain("label={orgForm.documentType === 'CNPJ' ? 'CNPJ da empresa' : 'CPF do profissional'}");
    expect(handlerBody).toContain('name: `${DEMO_PREFIX}');
    expect(handlerBody).toContain('@example.invalid');
    expect(handlerBody).toContain('setDemoResponsiblePreview(true)');
    expect(code).toContain('setClientForm({ ...EMPTY_CLIENT_FORM, type: clientPayload.type');
    expect(code).toContain('saveClient(organizationToSync.id, clientPayload, matchingClient?.id)');
    expect(handlerBody).toContain('fetchRandomRealDemoProperty');
    expect(handlerBody).toContain('buildRealDemoPropertyProvenance');
    expect(handlerBody).not.toContain('setPropertyForm(demoData.step4PropertyForm)');
    expect(handlerBody).toContain('setJobForm(nextJob)');
    expect(handlerBody).toContain('setStagedDemoDocs(demoData.step6DocumentForm.previewDocs)');
    expect(handlerBody).toContain('setDemoReviewPreview(true)');
  });

  it('3. Todos os campos obrigatórios das etapas ficam devidamente preenchidos', () => {
    const scenario = buildDemoScenario('org_demo_test', 'uid_demo_test');
    const data = getFirstAccessOnboardingDemoData(scenario);

    expect(data.step1OrgForm.name.length).toBeGreaterThanOrEqual(2);
    expect(data.step3ClientFormPF.name.length).toBeGreaterThanOrEqual(2);
    expect(data.step3ClientFormPJ.name.length).toBeGreaterThanOrEqual(2);
    expect(data.step4PropertyForm.title.length).toBeGreaterThanOrEqual(2);
    expect(data.step4PropertyForm.city.length).toBeGreaterThanOrEqual(2);
    expect(data.step4PropertyForm.state).toHaveLength(2);
    expect(data.step5JobFormValuation.title.length).toBeGreaterThanOrEqual(2);
    expect(data.step5JobFormInspection.title.length).toBeGreaterThanOrEqual(2);
    expect(data.step6DocumentForm.previewDocs.length).toBeGreaterThanOrEqual(1);
  });

  it('4. E-mails usam domínio reservado @example.invalid, telefones são zerados e identificadores respeitam formato sem expor dados reais', () => {
    const scenario = buildDemoScenario('org_demo_test', 'uid_demo_test');

    expect(scenario.organization.email).toMatch(/@example\.invalid$/);
    expect(scenario.technicalResponsible.email).toMatch(/@example\.invalid$/);
    expect(scenario.demoUser.email).toMatch(/@example\.invalid$/);
    expect(scenario.client.email).toMatch(/@example\.invalid$/);
    expect(scenario.clientPJ.email).toMatch(/@example\.invalid$/);

    expect(scenario.organization.phone).toMatch(/^\(00\)/);
    expect(scenario.client.phone).toMatch(/^\(00\)/);
    expect(scenario.clientPJ.phone).toMatch(/^\(00\)/);

    expect(scenario.organization.cnpj).toBe('00.000.000/0000-00');
    expect(scenario.client.document).toBe('000.000.000-00');
    expect(scenario.technicalResponsible.registrationNumber).toContain('DEMO-CREA');
    expect(scenario.property.matricula).toContain('Fictícia');
  });

  it('5. Cenário permanece coerente entre empresa, responsável, cliente, proprietário distinto, imóvel e trabalhos', () => {
    const scenario = buildDemoScenario('org_demo_test', 'uid_demo_test');
    const data = getFirstAccessOnboardingDemoData(scenario);

    expect(data.step1OrgForm.technicalResponsible).toBe(data.step2ResponsiblePreview.displayName);
    expect(scenario.property.clientId).toBe(scenario.client.id);
    expect(scenario.property.requesterName).toBe(scenario.client.name);
    // Proprietário registral é fictício e distinto do cliente contratante
    expect(scenario.property.ownerName).toBe(scenario.ownerName);
    expect(scenario.property.ownerName).not.toBe(scenario.client.name);

    expect(scenario.job.clientId).toBe(scenario.client.id);
    expect(scenario.job.propertyId).toBe(scenario.property.id);
    expect(scenario.inspectionJob.clientId).toBe(scenario.client.id);
    expect(scenario.inspectionJob.propertyId).toBe(scenario.property.id);

    // Imóvel comercial opcional vinculado ao cliente PJ
    expect(scenario.commercialProperty.clientId).toBe(scenario.clientPJ.id);
  });

  it('5b. A criação de novo trabalho busca imóvel real, não inventa características ausentes e grava a fonte do anúncio', () => {
    const code = readProjectFile('src/components/JobCreationOnboarding.tsx');
    expect(code).toContain('fetchRandomRealDemoProperty');
    expect(code).toContain('buildRealDemoPropertyProvenance(realDemoProperty)');
    expect(code).toContain('setNewPropUsefulArea(String(listing.area))');
    expect(code).toContain("setApparentAge('')");
    expect(code).toContain("setConstructiveStandard('')");
    expect(code).not.toContain('setNewPropTitle(scenario.property.title)');
  });

  it('6. Usuário continua podendo editar qualquer campo preenchido (sem manipular DOM nem bloquear inputs)', () => {
    const code = readProjectFile('src/components/FirstAccessOnboarding.tsx');
    expect(code).not.toContain('document.getElementById');
    expect(code).not.toContain('document.querySelector');
    expect(code).toContain('setOrgForm({');
    expect(code).toContain('name: `${DEMO_PREFIX}');
    expect(code).not.toContain('ClientFormFields value={clientForm} onChange={setClientForm}');
    expect(code).toContain('lookupOrganizationCep');
    expect(code).toContain('navigator.geolocation');
    const clientFields = readProjectFile('src/components/forms/ClientFormFields.tsx');
    expect(clientFields).toContain('readOnly = false');
    expect(clientFields).toContain('onChange({ ...value, [key]: next })');
    expect(clientFields).toContain('onChange={(event) => update(');
    expect(code).toContain('onChange={(e) => setPropertyForm');
    expect(code).toContain('onChange={(e) => setJobForm');
  });

  it('7. Preenchimento não salva automaticamente nem avança etapa sem ação do usuário', () => {
    const code = readProjectFile('src/components/FirstAccessOnboarding.tsx');
    const handlerStart = code.indexOf('const handleFillDemoForCurrentStep');
    const handlerEnd = code.indexOf('const handlePersistStagedDemoDocs');
    const handlerBody = code.slice(handlerStart, handlerEnd);

    expect(handlerBody).not.toContain('createOrganization(');
    expect(handlerBody).not.toContain('updateOrganization(');
    expect(handlerBody).not.toContain('saveClient(');
    expect(handlerBody).not.toContain('saveProperty(');
    expect(handlerBody).not.toContain('saveJob(');
    expect(handlerBody).not.toContain('createPropertyDocument(');
    expect(handlerBody).not.toContain('setStep(');
  });

  it('8 & 9. Gera Laudo Técnico PDF e Dossiê Consolidado PDF reais contendo a tarja permanente de demonstração', async () => {
    const scenario = buildDemoScenario('org_demo_test', 'uid_demo_test');
    const report = buildDemoReportDraft(scenario);

    const reportPdf = await generateTechnicalReportPdf({
      organization: scenario.organization,
      job: scenario.job,
      report,
      client: scenario.client,
      property: scenario.property,
      samples: scenario.samples,
      calculations: [scenario.calculation],
      findings: scenario.findings,
      photos: [],
    });

    const reportBytes = new Uint8Array(reportPdf.output('arraybuffer'));
    expect(reportBytes.byteLength).toBeGreaterThan(4000);
    expect(String.fromCharCode(...reportBytes.slice(0, 5))).toBe('%PDF-');
    expect(reportPdf.getNumberOfPages()).toBeGreaterThanOrEqual(2);
    expect(pdfContainsText(reportBytes, 'DEMONSTRA')).toBe(true);
    expect(pdfContainsText(reportBytes, 'SEM VALIDADE OFICIAL')).toBe(true);
    expect(pdfContainsText(reportBytes, 'Maria Almeida Campos')).toBe(true);
    expect(pdfContainsText(reportBytes, 'Apartamento Residencial')).toBe(true);

    const dossierPdf = await generateConsolidatedDossierPdf({
      organization: scenario.organization,
      property: scenario.property,
      documents: scenario.documents,
      evidence: scenario.evidence,
      jobs: [scenario.job, scenario.inspectionJob],
    });
    const dossierBytes = new Uint8Array(dossierPdf.output('arraybuffer'));
    expect(dossierBytes.byteLength).toBeGreaterThan(4000);
    expect(String.fromCharCode(...dossierBytes.slice(0, 5))).toBe('%PDF-');
    expect(pdfContainsText(dossierBytes, 'SEM VALIDADE OFICIAL')).toBe(true);
    expect(pdfContainsText(dossierBytes, 'DEMO-U01')).toBe(true);
  });

  it('10. Registros de demonstração são explicitamente distinguidos dos reais (isDemo + demo_seed + [DEMO])', () => {
    const scenario = buildDemoScenario('org_demo_test', 'uid_demo_test');

    expect(scenario.origin).toBe(DEMO_DATA_ORIGIN);
    expect(scenario.bannerText).toBe(DEMO_DOCUMENT_BANNER);
    expect(isDemoMarked(scenario.client)).toBe(true);
    expect(isDemoMarked(scenario.clientPJ)).toBe(true);
    expect(isDemoMarked(scenario.property)).toBe(true);
    expect(isDemoMarked(scenario.commercialProperty)).toBe(true);
    expect(isDemoMarked(scenario.job)).toBe(true);
    expect(isDemoMarked(scenario.inspectionJob)).toBe(true);

    expect(scenario.documents.every((d) => d.isDemo && d.sourceOrigin === DEMO_DATA_ORIGIN)).toBe(true);
    expect(scenario.evidence.every((e) => e.isDemo && e.origin === DEMO_DATA_ORIGIN)).toBe(true);

    // Registro real NÃO é confundido com demonstração
    expect(
      isDemoMarked({
        name: 'Construtora Horizonte Real Ltda.',
        isDemo: false,
        notes: 'Cliente real de contrato anual.',
      }),
    ).toBe(false);
    expect(scenario.client.name).toContain(DEMO_PREFIX);
  });

  it('11. Salvamento de registros demo nunca sobrescreve IDs de registros reais existentes', () => {
    const code = readProjectFile('src/components/FirstAccessOnboarding.tsx');
    expect(code).toContain('saveClient(organizationToSync.id, clientPayload, matchingClient?.id)');
    expect(code).toContain('(!isDemoProperty || Boolean(savedPropertyRecord.isDemo))');
    expect(code).toContain('(!isDemoJob || Boolean(savedJobRecord.isDemo))');
  });

  it('13. A continuidade preserva os campos de documento selecionados e o preenchimento demo é idempotente', () => {
    const onboarding = readProjectFile('src/components/FirstAccessOnboarding.tsx');
    const draft = readProjectFile('src/lib/onboarding.ts');
    expect(draft).toContain('documentForm?:');
    expect(draft).toContain("clientMode?: 'new' | 'existing'");
    expect(draft).toContain("propertyMode?: 'new' | 'existing'");
    expect(onboarding).toContain('clientMode,');
    expect(onboarding).toContain('propertyMode,');
    expect(onboarding).toContain('documentForm: { scope: docScope, category: docCategory, label: docLabel }');
    expect(onboarding).toContain('}, item.id);');
    expect(onboarding).toContain('stagedDemoDocs.filter((item) => !existingDemoDocIds.has(item.id))');
    expect(onboarding).toContain('const byId = new Map(prev.map((doc) => [doc.id, doc]))');
  });

  it('14. O fluxo de novo trabalho preenche campos condicionais e não mistura registros reais selecionados com dados demo', () => {
    const code = readProjectFile('src/components/JobCreationOnboarding.tsx');
    expect(code).toContain("setClientId('')");
    expect(code).toContain("setPropertyId('')");
    expect(code).toContain('setPurpose(scenario.job.purpose ||');
    expect(code).toContain("setConstructiveStandard('')");
    expect(code).toContain('fetchRandomRealDemoProperty');
    expect(code).toContain('setBedrooms(listing?.bedrooms == null ?');
    expect(code).not.toContain('setConstructiveStandard(scenario.property.constructiveStandard ||');
    expect(code).toContain('objective: jobDescription.trim() || objective.trim() || undefined');
    expect(code).toContain('valuationMethod,');
    expect(readProjectFile('src/types/domain.ts')).toContain('marketInfo?: string;');
  });

  it('18. Imagens demo usam URLs processadas pelo Vite e não caminhos internos de desenvolvimento', () => {
    const catalog = readProjectFile('src/data/demoImageCatalog.ts');
    expect(catalog).not.toContain("storagePath: '/src/assets/images/");
    expect(catalog).not.toContain("thumbnailPath: '/src/assets/images/");
    expect(catalog).toContain("storagePath: new URL('../assets/images/");
    expect(catalog).toContain("thumbnailPath: new URL('../assets/images/");
    expect(catalog.match(/storagePath: new URL/g)?.length).toBe(10);
    expect(catalog.match(/thumbnailPath: new URL/g)?.length).toBe(10);
  });

  it('16. Primeiro acesso permite criar empresa demo marcada, sem dispensar o convite nem alterar organizações reais', () => {
    const onboarding = readProjectFile('src/components/FirstAccessOnboarding.tsx');
    const domain = readProjectFile('src/types/domain.ts');
    const dataService = readProjectFile('src/lib/dataService.ts');
    const migration = readProjectFile('supabase/migrations/20261223160000_allow_demo_company_first_access.sql');
    expect(onboarding).toContain('Sua organização existente foi preservada sem alterações.');
    expect(onboarding).toContain('acceptPlatformInvitation({');
    expect(onboarding).toContain('isDemo: demoFilledSteps.has(1)');
    expect(onboarding).toContain("demoFilledSteps.has(1) ? 'Criar empresa de demonstração'");
    expect(onboarding).not.toContain('Os dados de demonstração não podem criar uma empresa real.');
    expect(onboarding).not.toContain('createOrganization(');
    expect(onboarding).toContain('!demoFilledSteps.has(1) && !propertyForm.city && orgForm.city');
    expect(domain).toContain('isDemo?: boolean;');
    expect(dataService).toContain('p_is_demo: Boolean(input.isDemo)');
    expect(migration).toContain('p_is_demo boolean DEFAULT false');
    expect(migration).toContain('COALESCE(p_is_demo,false)');
    expect(migration).toContain("AND (expires_at IS NULL OR expires_at > now())");
  });

  it('17. Trocar para novo cliente ou imóvel limpa o vínculo anterior para impedir atualização acidental', () => {
    const onboarding = readProjectFile('src/components/FirstAccessOnboarding.tsx');
    expect(onboarding).not.toContain('Cadastrar novo cliente');
    expect(onboarding).toContain('saveClient(organizationToSync.id, clientPayload, matchingClient?.id)');
    expect(onboarding).toContain("setPropertyMode('new');\n                      setSelectedPropertyId('');");
  });

  it('15. Prévia documental isolada não transforma cliente, imóvel e trabalho reais em registros demo', () => {
    const code = readProjectFile('src/components/JobCreationOnboarding.tsx');
    expect(code).toContain('stepNum !== 5 && fields.size > 0');
    expect(code).toContain("setClientId('');");
    expect(code).toContain("setPropertyId('');");
    expect(code).toContain('[demoFilled]');
    expect(code).toContain('onChange={(e) => setRequesterName(e.target.value)}');
  });


  it('19. Primeiro trabalho inicial oferece todas as modalidades suportadas pela plataforma', () => {
    const onboarding = readProjectFile('src/components/FirstAccessOnboarding.tsx');
    const draft = readProjectFile('src/lib/onboarding.ts');
    const domain = readProjectFile('src/types/domain.ts');
    expect(onboarding).toContain("handleSelectFamily('pericia')");
    expect(onboarding).toContain('Perícia e exame técnico');
    expect(onboarding).toContain('MODALITY_LABELS.pericia');
    expect(onboarding).toContain('MODALITY_LABELS.exame_tecnico');
    expect(draft).toContain("family: 'avaliacao' | 'vistoria' | 'pericia'");
    expect(domain).toContain("| 'exame_tecnico'");
    expect(domain).toContain("| 'pericia'");
  });

  it('20. Primeiro administrador usa o onboarding único e colaborador convidado entra na organização existente', () => {
    const app = readProjectFile('src/App.tsx');
    const onboarding = readProjectFile('src/components/FirstAccessOnboarding.tsx');
    expect(app).toContain('<FirstAccessOnboarding');
    expect(app).toContain('platformInvitationToken={platformInvitationToken}');
    expect(app).toContain('setAcceptedOrganizationInvitation(true)');
    expect(app).toContain('!acceptedOrganizationInvitation');
    expect(app).not.toContain('mode="onboarding"');
    expect(onboarding).toContain('acceptPlatformInvitation({');
  });


  it('21. O preenchimento do imóvel no onboarding usa anúncios públicos reais persistidos para testes', () => {
    const onboarding = readProjectFile('src/components/FirstAccessOnboarding.tsx');
    const client = readProjectFile('src/lib/demoPropertyClient.ts');
    const server = readProjectFile('server.ts');
    const migration = readProjectFile('supabase/migrations/20261226120000_demo_real_property_catalog.sql');

    expect(onboarding).toContain('fetchRandomRealDemoProperty');
    expect(onboarding).toContain('buildRealDemoPropertyProvenance');
    expect(onboarding).not.toContain('fetchRandomDemoCatalogProperty');
    expect(client).toContain("fetch('/api/demo/random-property'");
    expect(client).toContain('IMÓVEL REAL — DADO DE AFERIÇÃO DA PLATAFORMA');
    expect(server).toContain('loadDemoRealPropertyListings');
    expect(server).toContain(".from('demo_real_property_catalog')");
    expect(migration).toContain('alter table public.demo_real_property_catalog enable row level security');
    expect(migration).toContain('grant select on public.demo_real_property_catalog to authenticated');
    expect(migration).toContain("unique(provider_id, external_id)");
  });

  it('21b. Anúncio real recebe áreas complementares e matrícula DEMO coerentes, claramente identificadas como estimativas', () => {
    const client = readProjectFile('src/lib/demoPropertyClient.ts');
    const onboarding = readProjectFile('src/components/FirstAccessOnboarding.tsx');
    expect(client).toContain('buildRealDemoPropertyTestAreas');
    expect(client).toContain('DEMO-MAT-');
    expect(onboarding).toContain('landArea: String(testAreas.landArea)');
    expect(onboarding).toContain('builtArea: String(testAreas.builtArea)');
    expect(onboarding).toContain('matricula: testAreas.matricula');
    expect(onboarding).toContain('CARACTERIZAÇÃO COMPLEMENTAR FICTÍCIA PARA TESTES');
  });

  it('12. Botão global de carga demo (seedExplicitDemoData) continua compatível com a mesma fonte central', () => {
    const dataService = readProjectFile('src/lib/dataService.ts');
    expect(dataService).toContain('const scenarioTemplate = buildDemoScenario(orgId, user.id);');
    expect(dataService).toContain('fetchRandomRealDemoProperty');
    expect(dataService).toContain('buildRealDemoPropertyProvenance(realListing)');
    expect(dataService).not.toContain('const scenario = buildDemoScenario(orgId, user.id);');
    expect(dataService).toContain('DEMO_IDS.client');
    expect(dataService).toContain('DEMO_IDS.property');
    expect(dataService).toContain('DEMO_IDS.job');
  });
});
