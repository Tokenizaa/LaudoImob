import { createHash } from 'node:crypto';
import type { MarketListingCandidate, MarketProviderStatus, MarketSearchCriteria } from '../types/domain.ts';
import {
  deduplicateCandidates,
  normalizeAndScoreCandidate,
  summarizeCandidatesCounts,
  type RawMarketListing,
} from '../engine/marketResearchEngine.ts';
import { executeMarketSearch, listMarketProviderStatuses } from './marketResearch.ts';
import { collectNationalMarketEvidence } from './nationalMarketCollectors.ts';

function canonicalSnapshotValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalSnapshotValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, entry]) => entry !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, entry]) => [key, canonicalSnapshotValue(entry)]),
    );
  }
  return value;
}

function attachNormalizedSnapshotHash(candidate: MarketListingCandidate): MarketListingCandidate {
  const snapshot = { ...candidate };
  delete snapshot.snapshotSha256;
  const canonical = JSON.stringify(canonicalSnapshotValue(snapshot));
  const snapshotSha256 = createHash('sha256').update(canonical).digest('hex');
  return { ...candidate, snapshotSha256 };
}

export async function executeNationalMarketSearch(criteria: MarketSearchCriteria) {
  const base = await executeMarketSearch(criteria);
  const collected = await collectNationalMarketEvidence(criteria);
  const collectedCandidates = collected.listings.map((raw: RawMarketListing) =>
    normalizeAndScoreCandidate(raw, base.criteriaUsed, base.searchId, base.executedAtIso),
  );
  const catalogCount = base.candidates.filter(c => c.transactionType === 'referencia' || c.dataNature === 'outra_referencia').length;
  const existingComparables = base.candidates.filter(c => c.transactionType !== 'referencia' && c.dataNature !== 'outra_referencia');
  const candidates = deduplicateCandidates([...existingComparables, ...collectedCandidates]);
  const candidatesWithHashes = candidates.map(attachNormalizedSnapshotHash);
  const counts = summarizeCandidatesCounts(candidates);
  const providersQueried = [...base.providersQueried, ...collected.providers];
  const transactionCount = candidates.filter(c => c.dataNature === 'transacao' && c.totalPrice && c.area).length;
  const listingCount = candidates.filter(c => c.dataNature === 'anuncio' && c.totalPrice && c.area).length;
  const errors = providersQueried.filter(p => p.status === 'erro').length;
  const hasEvidence = transactionCount + listingCount > 0;
  const lifecycleStatus = !hasEvidence && errors === providersQueried.length
    ? 'falha_temporaria'
    : !hasEvidence ? 'sem_referencias'
    : errors > 0 ? 'parcial'
    : 'concluida';
  const warnings = [...base.warnings.filter(w => !w.startsWith('Pesquisa executada exclusivamente') && !w.startsWith('Nenhuma transação/anúncio individual gratuito foi obtido')), ...collected.warnings];
  warnings.push('A coleta usa somente páginas e arquivos públicos acessíveis, sem autenticação ou contorno de bloqueios; a licença e os termos de cada fonte ainda devem ser observados. Preço anunciado nunca é tratado como transação realizada.');
  if (transactionCount === 0) warnings.push('ITBI: nenhum registro individual com preço de transação e área foi validado nesta execução. Não foram tratados valor venal ou base de cálculo como preço de venda.');
  if (listingCount === 0) warnings.push('Internet: nenhum anúncio com preço e área estruturados foi validado nesta execução.');
  const coverageNote = [
    `${transactionCount} transação(ões) individual(is) de ITBI`,
    `${listingCount} anúncio(s) com preço e área`,
    `${catalogCount} referência(s) de catálogo (não utilizáveis como comparáveis)`,
  ].join('; ') + '. A cobertura depende da publicação dos dados, da estrutura das páginas e dos termos de acesso das fontes.';
  return {
    ...base,
    candidates: candidatesWithHashes,
    counts,
    providersQueried,
    warnings: Array.from(new Set(warnings)),
    lifecycleStatus,
    coverageNote,
    hasConfiguredCommercialProvider: false,
  };
}

export function listNationalMarketProviderStatuses(city?: string, state?: string): MarketProviderStatus[] {
  return [
    ...listMarketProviderStatuses(city, state),
    {
      providerId: 'itbi_nacional_aberto',
      name: 'ITBI — descoberta e coleta de dados abertos',
      kind: 'dados_abertos_publicos',
      dataNature: 'transacao',
      transactionType: 'transacao',
      configured: true,
      coverageNote: 'Descoberta nacional de conjuntos públicos e extração de registros individualizados quando os arquivos oferecem preço de transação e área.',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Não existe garantia de publicação uniforme por todos os municípios. Valores venais e bases de cálculo são excluídos como preço de venda.',
      usageTerms: 'Respeitar a licença e os termos de cada conjunto público.',
    },
    {
      providerId: 'internet_anuncios',
      name: 'Pesquisa na internet — ofertas imobiliárias',
      kind: 'dados_abertos_publicos',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      configured: true,
      coverageNote: 'Descoberta de páginas públicas de anúncios e extração de metadados estruturados por CEP/região, município e tipologia.',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Preço anunciado não equivale a preço transacionado. Somente páginas acessíveis e permitidas por robots.txt e condições de acesso são processadas.',
      usageTerms: 'Coleta limitada, sem autenticação, sem contornar bloqueios e respeitando robots.txt e termos de cada fonte.',
    },
    {
      providerId: 'quintoandar',
      name: 'QuintoAndar — anúncios imobiliários',
      kind: 'dados_abertos_publicos',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      configured: true,
      coverageNote: 'Busca nacional por UF/cidade (venda e aluguel). Páginas individuais acessíveis com JSON-LD (preço, área, quartos, banheiros, endereço, coordenadas, comodidades) e galeria de imagens. Funcionou em São Paulo/SP, Salvador/BA e Curitiba/PR nos testes.',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Preço anunciado, não preço efetivamente negociado. Sujeito a bloqueios pontuais e robots.txt do portal.',
      usageTerms: 'Respeitar os termos de uso e robots.txt do QuintoAndar. Sem autenticação, sem contornar bloqueios.',
    },
    {
      providerId: 'chavesnamao',
      name: 'Chaves na Mão — anúncios imobiliários',
      kind: 'dados_abertos_publicos',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      configured: true,
      coverageNote: 'Busca nacional por UF/cidade (venda e aluguel). Páginas individuais com preço, área, quartos, banheiros, vagas, bairro e galeria de imagens (lazy loading). Funcionou em São Paulo/SP, Salvador/BA e Curitiba/PR nos testes.',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Preço anunciado, não preço efetivamente negociado. Endereço pode ser aproximado. Sujeito a bloqueios pontuais.',
      usageTerms: 'Respeitar os termos de uso e robots.txt do Chaves na Mão. Sem autenticação, sem contornar bloqueios.',
    },
    {
      providerId: 'imovelweb',
      name: 'Imovelweb — anúncios imobiliários',
      kind: 'dados_abertos_publicos',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      configured: true,
      coverageNote: 'Busca por UF/cidade acessível (venda e aluguel). Páginas individuais bloqueadas por Cloudflare; apenas a listagem de busca é coletada.',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Páginas individuais bloqueadas por Cloudflare (verificação de bot). Campos extraídos da busca com confiança baixa. Não há galeria de imagens por anúncio acessível.',
      usageTerms: 'Respeitar os termos de uso e robots.txt do Imovelweb. Sem autenticação, sem contornar bloqueios.',
    },
    {
      providerId: 'zapimoveis',
      name: 'ZAP Imóveis — anúncios imobiliários',
      kind: 'dados_abertos_publicos',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      configured: false,
      coverageNote: 'Portal com abrangência nacional (busca por UF/cidade identificada na homepage).',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Acesso bloqueado por Cloudflare (403 Attention Required) nas páginas de busca e anúncio nos testes realizados. Sem autorização não há coleta; conector preparado para operar quando houver autorização/acesso.',
      usageTerms: 'Respeitar os termos de uso e robots.txt do ZAP Imóveis. Não contornar bloqueios.',
    },
    {
      providerId: 'vivareal',
      name: 'Viva Real — anúncios imobiliários',
      kind: 'dados_abertos_publicos',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      configured: false,
      coverageNote: 'Portal com abrangência nacional (busca por UF/cidade identificada na homepage).',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Acesso bloqueado por Cloudflare (403/404) nas páginas de busca e anúncio nos testes realizados. Sem autorização não há coleta; conector preparado para operar quando houver autorização/acesso.',
      usageTerms: 'Respeitar os termos de uso e robots.txt do Viva Real. Não contornar bloqueios.',
    },
  ];
}
