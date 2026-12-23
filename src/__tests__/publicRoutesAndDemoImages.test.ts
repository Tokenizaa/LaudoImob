import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildDemoReportDraft, buildDemoScenario, DEMO_DOCUMENT_BANNER } from '../data/demoFixtures';
import {
  countDemoImagesByCategory,
  DEMO_IMAGE_BANNER,
  DEMO_IMAGE_CATALOG,
  DEMO_IMAGE_CATEGORIES,
  filterDemoImages,
  selectDemoImagesForScenario,
} from '../data/demoImageCatalog';
import { PUBLIC_GUIDES } from '../data/publicGuides';
import { TUTORIALS_CATALOG } from '../data/tutorialsCatalog';
import { generateTechnicalReportPdf } from '../engine/reportPdfEngine';
import { buildJobPhotosFromDemoCatalog, fitImageBoxMm, runIdempotentCatalogSync } from '../lib/demoImageService';
import {
  getGuidePublicPath,
  getTutorialPublicPath,
  isPublicContentRoute,
  parseAppRoute,
} from '../lib/publicRoutes';
import { resolveSeoMetadata } from '../lib/seoHead';

function readJpegDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buf[offset + 1];
    if (marker === 0xd8 || marker === 0xd9) {
      offset += 2;
      continue;
    }
    const segLen = buf.readUInt16BE(offset + 2);
    if (
      marker === 0xc0 ||
      marker === 0xc1 ||
      marker === 0xc2
    ) {
      const height = buf.readUInt16BE(offset + 5);
      const width = buf.readUInt16BE(offset + 7);
      return { width, height };
    }
    offset += 2 + segLen;
  }
  return null;
}

describe('Rotas públicas, SEO, sitemap e robots', () => {
  it('resolve corretamente rotas públicas, autenticação, /app e 404', () => {
    const landing = parseAppRoute('/');
    expect(landing.kind).toBe('landing');
    expect(isPublicContentRoute(landing)).toBe(true);

    const docs = parseAppRoute('/documentacao/');
    expect(docs.kind).toBe('docs_home');
    expect(isPublicContentRoute(docs)).toBe(true);

    const tutorials = parseAppRoute('/documentacao/tutoriais');
    expect(tutorials.kind).toBe('tutorials_index');
    expect(isPublicContentRoute(tutorials)).toBe(true);

    const tutorialSlug = TUTORIALS_CATALOG[0].id;
    const tutDetail = parseAppRoute(getTutorialPublicPath(tutorialSlug));
    expect(tutDetail).toMatchObject({ kind: 'tutorial_detail', slug: tutorialSlug });
    expect(isPublicContentRoute(tutDetail)).toBe(true);

    const guideSlug = PUBLIC_GUIDES[0].slug;
    const guideDetail = parseAppRoute(getGuidePublicPath(guideSlug));
    expect(guideDetail).toMatchObject({ kind: 'guide_detail', slug: guideSlug });
    expect(isPublicContentRoute(guideDetail)).toBe(true);

    const login = parseAppRoute('/entrar');
    expect(login.kind).toBe('auth_login');
    expect(isPublicContentRoute(login)).toBe(false);

    const register = parseAppRoute('/cadastro');
    expect(register.kind).toBe('auth_register');
    expect(isPublicContentRoute(register)).toBe(false);

    const app = parseAppRoute('/app');
    expect(app.kind).toBe('app');
    expect(isPublicContentRoute(app)).toBe(false);

    const notFound = parseAppRoute('/rota-inexistente-abc');
    expect(notFound.kind).toBe('not_found');
    expect(isPublicContentRoute(notFound)).toBe(true);
  });

  it('gera metadados SEO distintos e diretivas robots corretas', () => {
    const landingMeta = resolveSeoMetadata(parseAppRoute('/'), 'https://exemplo.test');
    const docsMeta = resolveSeoMetadata(parseAppRoute('/documentacao'), 'https://exemplo.test');
    const tutMeta = resolveSeoMetadata(
      parseAppRoute(getTutorialPublicPath(TUTORIALS_CATALOG[0].id)),
      'https://exemplo.test',
    );
    const guideMeta = resolveSeoMetadata(
      parseAppRoute(getGuidePublicPath(PUBLIC_GUIDES[0].slug)),
      'https://exemplo.test',
    );
    const appMeta = resolveSeoMetadata(parseAppRoute('/app'), 'https://exemplo.test');
    const loginMeta = resolveSeoMetadata(parseAppRoute('/entrar'), 'https://exemplo.test');
    const notFoundMeta = resolveSeoMetadata(parseAppRoute('/nao-existe'), 'https://exemplo.test');

    expect(landingMeta.robots).toBe('index, follow');
    expect(docsMeta.robots).toBe('index, follow');
    expect(tutMeta.robots).toBe('index, follow');
    expect(guideMeta.robots).toBe('index, follow');
    expect(appMeta.robots).toBe('noindex, nofollow');
    expect(loginMeta.robots).toBe('noindex, nofollow');
    expect(notFoundMeta.robots).toBe('noindex, nofollow');

    const titles = new Set([landingMeta.title, docsMeta.title, tutMeta.title, guideMeta.title]);
    expect(titles.size).toBe(4);
    expect(landingMeta.jsonLd?.['@type']).toBe('WebApplication');
    expect(tutMeta.jsonLd?.['@type']).toBe('HowTo');
    expect(guideMeta.jsonLd?.['@type']).toBe('TechArticle');
  });

  it('mantém public/robots.txt e public/sitemap.xml consistentes e sem expor rotas privadas', () => {
    const robots = fs.readFileSync(path.join(process.cwd(), 'public/robots.txt'), 'utf-8');
    const sitemap = fs.readFileSync(path.join(process.cwd(), 'public/sitemap.xml'), 'utf-8');

    expect(robots).toContain('Disallow: /app');
    expect(robots).toContain('Disallow: /api/');
    expect(robots).toContain('Sitemap:');

    expect(sitemap).toContain('/documentacao</loc>');
    expect(sitemap).toContain('/documentacao/tutoriais</loc>');
    for (const guide of PUBLIC_GUIDES) {
      expect(sitemap).toContain(getGuidePublicPath(guide.slug));
    }
    for (const tut of TUTORIALS_CATALOG) {
      expect(sitemap).toContain(getTutorialPublicPath(tut.id));
    }
    expect(sitemap).not.toContain('/app');
    expect(sitemap).not.toContain('/api/');
  });
});

describe('Biblioteca permanente de imagens técnicas de demonstração', () => {
  beforeEach(() => {
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
  });

  it('valida integridade física, headers JPEG, dimensões e metadados sem Base64', () => {
    expect(DEMO_IMAGE_CATALOG.length).toBeGreaterThanOrEqual(10);
    const ids = new Set<string>();
    const paths = new Set<string>();

    for (const item of DEMO_IMAGE_CATALOG) {
      expect(ids.has(item.id)).toBe(false);
      expect(paths.has(item.repoFilePath)).toBe(false);
      ids.add(item.id);
      paths.add(item.repoFilePath);

      expect(item.isDemo).toBe(true);
      expect(item.mimeType).toBe('image/jpeg');
      expect(item.storagePath.startsWith('data:')).toBe(false);
      expect(item.license.length).toBeGreaterThan(10);
      expect(DEMO_IMAGE_CATEGORIES.some((c) => c.id === item.category)).toBe(true);

      const absPath = path.join(process.cwd(), item.repoFilePath);
      expect(fs.existsSync(absPath)).toBe(true);
      const buf = fs.readFileSync(absPath);
      expect(buf.byteLength).toBe(item.fileSizeBytes);

      const dims = readJpegDimensions(buf);
      expect(dims).not.toBeNull();
      expect(dims?.width).toBe(item.width);
      expect(dims?.height).toBe(item.height);
    }

    const counts = countDemoImagesByCategory();
    const totalCounted = Object.values(counts).reduce((a, b) => a + b, 0);
    expect(totalCounted).toBe(DEMO_IMAGE_CATALOG.length);
  });

  it('respeita filtros e nunca mistura patologias em avaliação residencial de bom estado', () => {
    const residentialValuation = selectDemoImagesForScenario({
      propertyType: 'apartamento',
      purpose: 'avaliacao',
      includeIllustrativePathologies: true,
    });
    expect(residentialValuation.length).toBeGreaterThanOrEqual(4);
    expect(residentialValuation.every((img) => img.condition !== 'manifestacao_patologica')).toBe(true);
    expect(residentialValuation.every((img) => img.suitableForValuation)).toBe(true);

    const residentialInspection = selectDemoImagesForScenario({
      propertyType: 'apartamento',
      purpose: 'vistoria',
      includeIllustrativePathologies: true,
    });
    expect(residentialInspection.some((img) => img.condition === 'manifestacao_patologica')).toBe(true);

    const pathologiesOnly = filterDemoImages({ category: 'patologias_manifestacoes' });
    expect(pathologiesOnly.length).toBeGreaterThanOrEqual(2);
    expect(pathologiesOnly.every((img) => !img.suitableForValuation)).toBe(true);
  });

  it('não inventa caminhos do Supabase para assets locais do catálogo', async () => {
    const item = DEMO_IMAGE_CATALOG.find((image) => image.id === 'demo_img_sala_estar_01')!;
    const photos = await buildJobPhotosFromDemoCatalog([item], { includeDataUrls: false });
    expect(photos).toHaveLength(1);
    expect(photos[0].storagePath).toBeUndefined();
    expect(photos[0].storageBackend).toBe('metadata_only');
    expect(photos[0].fileSizeBytes).toBe(item.fileSizeBytes);
    expect(photos[0].mimeType).toBe(item.mimeType);
  });

  it('calcula encaixe proporcional no PDF sem distorcer imagem paisagem ou retrato', () => {
    const landscape = fitImageBoxMm({
      sourceWidth: 1200,
      sourceHeight: 896,
      maxWidthMm: 72,
      maxHeightMm: 54,
    });
    expect(Math.abs(landscape.widthMm / landscape.heightMm - 1200 / 896)).toBeLessThan(0.01);
    expect(landscape.widthMm).toBeLessThanOrEqual(72.01);
    expect(landscape.heightMm).toBeLessThanOrEqual(54.01);

    const portrait = fitImageBoxMm({
      sourceWidth: 600,
      sourceHeight: 1200,
      maxWidthMm: 72,
      maxHeightMm: 54,
    });
    expect(Math.abs(portrait.widthMm / portrait.heightMm - 0.5)).toBeLessThan(0.01);
    expect(portrait.widthMm).toBeLessThan(72);
    expect(portrait.offsetX).toBeGreaterThan(0);
  });

  it('executa sincronização idempotente sem duplicar registros na segunda execução', () => {
    const memory = new Map<string, string>();
    const prevStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => memory.get(k) ?? null,
        setItem: (k: string, v: string) => void memory.set(k, v),
        removeItem: (k: string) => void memory.delete(k),
        clear: () => void memory.clear(),
      },
    });
    try {
      const first = runIdempotentCatalogSync();
      expect(first.added).toBe(DEMO_IMAGE_CATALOG.length);
      expect(first.found).toBe(0);
      expect(first.rejected).toBe(0);

      const second = runIdempotentCatalogSync();
      expect(second.added).toBe(0);
      expect(second.updated).toBe(0);
      expect(second.found).toBe(DEMO_IMAGE_CATALOG.length);
      expect(second.rejected).toBe(0);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevStorage,
      });
    }
  });

  it('incorpora JPEG real do catálogo no PDF de demonstração com legendas e tarjas', async () => {
    const scenario = buildDemoScenario('org_demo_test', 'uid_demo_test');
    const report = buildDemoReportDraft(scenario);
    expect(report.sections?.some((sec) => sec.autoSource === 'photos')).toBe(true);

    const sampleItem = DEMO_IMAGE_CATALOG.find((i) => i.id === 'demo_img_sala_estar_01')!;
    const rawJpeg = fs.readFileSync(path.join(process.cwd(), sampleItem.repoFilePath));
    const dataUrl = `data:image/jpeg;base64,${rawJpeg.toString('base64')}`;

    const pdfWithoutPhotos = await generateTechnicalReportPdf({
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

    const pdfWithPhoto = await generateTechnicalReportPdf({
      organization: scenario.organization,
      job: scenario.job,
      report,
      client: scenario.client,
      property: scenario.property,
      samples: scenario.samples,
      calculations: [scenario.calculation],
      findings: scenario.findings,
      photos: [
        {
          id: sampleItem.id,
          number: 1,
          room: sampleItem.environment,
          caption: `${sampleItem.recommendedCaption} (${DEMO_IMAGE_BANNER})`,
          takenDate: '2026-12-22',
          dataUrl,
          fileName: 'sala.jpg',
          naturalWidth: sampleItem.width,
          naturalHeight: sampleItem.height,
          isDemo: true,
        } as unknown as Parameters<typeof generateTechnicalReportPdf>[0]['photos'][number],
      ],
    });

    const emptyOutput = pdfWithoutPhotos.output();
    const withPhotoOutput = pdfWithPhoto.output();

    expect(withPhotoOutput.startsWith('%PDF-')).toBe(true);
    expect(withPhotoOutput.length).toBeGreaterThan(emptyOutput.length + 100_000);
    expect(withPhotoOutput).toContain('Foto 01');
    expect(withPhotoOutput).toContain('IMAGEM ILUSTRATIVA');
    expect(withPhotoOutput).toContain(DEMO_DOCUMENT_BANNER.slice(0, 20));
  });
});
