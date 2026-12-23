/**
 * Catálogo permanente de imagens técnicas para demonstração do Laudo Fácil (BaseTécnica).
 *
 * Princípios obrigatórios:
 *  - Nenhum arquivo binário ou Base64 é armazenado dentro de documentos do Firestore.
 *  - Os arquivos originais residem em `src/assets/images/` (copiados para `dist/src/assets/images/`
 *    pelo Vite no build) e são referenciados apenas por caminho (`storagePath`).
 *  - Toda imagem é sintética (gerada por IA) ou reutilizada do próprio repositório,
 *    sem fotografias de terceiros, sem anúncios imobiliários e sem vínculo com imóveis reais.
 *  - Cada item traz `isDemo: true`, licença explícita e compatibilidade com estado de conservação
 *    para impedir que fotos de patologias sejam associadas a imóveis classificados como "Bom".
 */

export const DEMO_IMAGE_BANNER = 'IMAGEM ILUSTRATIVA — MATERIAL DE DEMONSTRAÇÃO';

export type DemoImageCategory =
  | 'imoveis_caracterizacao'
  | 'ambientes_internos'
  | 'elementos_construtivos'
  | 'patologias_manifestacoes'
  | 'vistoria_evidencias';

export type DemoImagePropertyType =
  | 'apartamento'
  | 'casa'
  | 'edificio_residencial'
  | 'comercial'
  | 'rural'
  | 'geral';

export type DemoImageCondition =
  | 'bom'
  | 'regular'
  | 'atencao_tecnica'
  | 'manifestacao_patologica';

export type DemoImageSource = 'generated_ai' | 'reused_repo';

export interface DemoImageCategoryMeta {
  id: DemoImageCategory;
  label: string;
  description: string;
}

export const DEMO_IMAGE_CATEGORIES: ReadonlyArray<DemoImageCategoryMeta> = [
  {
    id: 'imoveis_caracterizacao',
    label: 'Imóveis e caracterização',
    description: 'Fachadas residenciais, edifícios, imóveis rurais e contexto construtivo.',
  },
  {
    id: 'ambientes_internos',
    label: 'Ambientes internos',
    description: 'Salas, cozinhas, quartos, banheiros e escritórios comerciais.',
  },
  {
    id: 'elementos_construtivos',
    label: 'Elementos construtivos',
    description: 'Revestimentos, esquadrias, pisos, forros, alvenarias e acabamentos.',
  },
  {
    id: 'patologias_manifestacoes',
    label: 'Patologias e manifestações construtivas',
    description: 'Exemplos ilustrativos de fissuras, umidade e descascamento para treinamento.',
  },
  {
    id: 'vistoria_evidencias',
    label: 'Vistoria e evidências',
    description: 'Registros gerais e de detalhe para composição de cadernos fotográficos.',
  },
];

export interface DemoImageCatalogItem {
  id: string;
  title: string;
  category: DemoImageCategory;
  secondaryCategories?: DemoImageCategory[];
  subcategory: string;
  description: string;
  propertyType: DemoImagePropertyType;
  environment: string;
  constructionElement: string;
  condition: DemoImageCondition;
  tags: string[];
  /** URL pública processada pelo Vite a partir do arquivo de origem. */
  storagePath: string;
  thumbnailPath: string;
  /** Caminho relativo ao repositório para verificação de integridade em scripts/testes. */
  repoFilePath: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
  fileSizeBytes: number;
  source: DemoImageSource;
  license: string;
  isDemo: true;
  createdAt: string;
  recommendedCaption: string;
  suitableForValuation: boolean;
  suitableForInspection: boolean;
}

/**
 * Acervo permanente inicial: 10 imagens fotográficas distintas em alta resolução
 * (6 geradas nesta rodada via generate_image + 4 reaproveitadas de src/assets/images/).
 * As 6 fotografias de retrato de agentes ficam fora deste catálogo para evitar uso
 * indevido como evidência de imóvel.
 */
export const DEMO_IMAGE_CATALOG: ReadonlyArray<DemoImageCatalogItem> = [
  {
    id: 'demo_img_fachada_residencial_01',
    title: 'Fachada de edifício residencial contemporâneo',
    category: 'imoveis_caracterizacao',
    secondaryCategories: ['elementos_construtivos', 'vistoria_evidencias'],
    subcategory: 'Edifícios residenciais e fachadas',
    description:
      'Vista frontal completa de edifício residencial de 5 pavimentos com varandas envidraçadas, revestimento em pedra clara, detalhes em concreto aparente, portaria no térreo e passeio urbano arborizado.',
    propertyType: 'apartamento',
    environment: 'Fachada frontal e acesso',
    constructionElement: 'Revestimento pétreo, guarda-corpo de vidro e esquadrias de alumínio',
    condition: 'bom',
    tags: ['fachada', 'edifício', 'residencial', 'apartamento', 'acesso', 'entorno', 'bom estado'],
    storagePath: new URL('../assets/images/property_urban_demo_1797737135782.jpg', import.meta.url).href,
    thumbnailPath: new URL('../assets/images/property_urban_demo_1797737135782.jpg', import.meta.url).href,
    repoFilePath: 'src/assets/images/property_urban_demo_1797737135782.jpg',
    mimeType: 'image/jpeg',
    width: 1200,
    height: 896,
    fileSizeBytes: 970528,
    source: 'reused_repo',
    license: 'Uso interno demonstrativo — imagem sintética do repositório Laudo Fácil',
    isDemo: true,
    createdAt: '2026-12-20T00:00:00.000Z',
    recommendedCaption:
      'Fachada principal do edifício residencial fictício com varandas em vidro e acesso térreo. Bom estado aparente de conservação.',
    suitableForValuation: true,
    suitableForInspection: true,
  },
  {
    id: 'demo_img_sala_estar_01',
    title: 'Sala de estar com varanda e piso laminado',
    category: 'ambientes_internos',
    secondaryCategories: ['elementos_construtivos', 'vistoria_evidencias'],
    subcategory: 'Salas',
    description:
      'Ambiente interno amplo de apartamento residencial com piso laminado amadeirado, paredes em pintura acrílica clara, forro liso com pontos de iluminação embutidos e porta-balcão em alumínio com acesso à varanda.',
    propertyType: 'apartamento',
    environment: 'Sala de estar / Varanda',
    constructionElement: 'Piso laminado, pintura acrílica, forro de gesso e esquadria de alumínio',
    condition: 'bom',
    tags: ['sala', 'estar', 'piso laminado', 'varanda', 'esquadria', 'apartamento', 'bom estado'],
    storagePath: new URL('../assets/images/demo_living_room_1797948430761.jpg', import.meta.url).href,
    thumbnailPath: new URL('../assets/images/demo_living_room_1797948430761.jpg', import.meta.url).href,
    repoFilePath: 'src/assets/images/demo_living_room_1797948430761.jpg',
    mimeType: 'image/jpeg',
    width: 1200,
    height: 896,
    fileSizeBytes: 689063,
    source: 'generated_ai',
    license: 'Uso interno demonstrativo — imagem sintética gerada para o Laudo Fácil',
    isDemo: true,
    createdAt: '2026-12-22T14:07:00.000Z',
    recommendedCaption:
      'Vista geral da sala de estar com piso laminado, iluminação natural pela varanda e pintura em bom estado aparente.',
    suitableForValuation: true,
    suitableForInspection: true,
  },
  {
    id: 'demo_img_cozinha_01',
    title: 'Cozinha planejada com piso porcelanato e bancada em granito',
    category: 'ambientes_internos',
    secondaryCategories: ['elementos_construtivos', 'vistoria_evidencias'],
    subcategory: 'Cozinhas',
    description:
      'Cozinha residencial funcional com piso em porcelanato cinza claro, bancada em granito com cuba dupla em aço inox, revestimento cerâmico branco na parede úmida, marcenaria neutra e janela de alumínio.',
    propertyType: 'apartamento',
    environment: 'Cozinha',
    constructionElement: 'Porcelanato, bancada em granito, revestimento cerâmico e esquadria',
    condition: 'bom',
    tags: ['cozinha', 'porcelanato', 'granito', 'bancada', 'acabamento', 'apartamento', 'bom estado'],
    storagePath: new URL('../assets/images/demo_kitchen_modern_1797948430932.jpg', import.meta.url).href,
    thumbnailPath: new URL('../assets/images/demo_kitchen_modern_1797948430932.jpg', import.meta.url).href,
    repoFilePath: 'src/assets/images/demo_kitchen_modern_1797948430932.jpg',
    mimeType: 'image/jpeg',
    width: 1200,
    height: 896,
    fileSizeBytes: 672868,
    source: 'generated_ai',
    license: 'Uso interno demonstrativo — imagem sintética gerada para o Laudo Fácil',
    isDemo: true,
    createdAt: '2026-12-22T14:07:00.000Z',
    recommendedCaption:
      'Cozinha com revestimento cerâmico, piso em porcelanato e bancada em granito preservados no cenário de demonstração.',
    suitableForValuation: true,
    suitableForInspection: true,
  },
  {
    id: 'demo_img_quarto_01',
    title: 'Dormitório residencial com piso laminado e janela em alumínio',
    category: 'ambientes_internos',
    secondaryCategories: ['elementos_construtivos'],
    subcategory: 'Quartos',
    description:
      'Dormitório com paredes em pintura clara fosca, porta interna de madeira com guarnição branca, piso laminado claro, forro liso e janela basculante/correr em alumínio anodizado com iluminação natural.',
    propertyType: 'apartamento',
    environment: 'Quarto / Dormitório',
    constructionElement: 'Porta de madeira, piso laminado, pintura interna e janela de alumínio',
    condition: 'bom',
    tags: ['quarto', 'dormitório', 'porta', 'janela', 'laminado', 'apartamento', 'bom estado'],
    storagePath: new URL('../assets/images/demo_bedroom_clean_1797948431859.jpg', import.meta.url).href,
    thumbnailPath: new URL('../assets/images/demo_bedroom_clean_1797948431859.jpg', import.meta.url).href,
    repoFilePath: 'src/assets/images/demo_bedroom_clean_1797948431859.jpg',
    mimeType: 'image/jpeg',
    width: 1200,
    height: 896,
    fileSizeBytes: 649558,
    source: 'generated_ai',
    license: 'Uso interno demonstrativo — imagem sintética gerada para o Laudo Fácil',
    isDemo: true,
    createdAt: '2026-12-22T14:07:00.000Z',
    recommendedCaption:
      'Dormitório com ventilação e iluminação natural, piso laminado íntegro e pintura sem manchas aparentes.',
    suitableForValuation: true,
    suitableForInspection: true,
  },
  {
    id: 'demo_img_banheiro_01',
    title: 'Banheiro social com box em vidro temperado e revestimento cerâmico',
    category: 'ambientes_internos',
    secondaryCategories: ['elementos_construtivos', 'vistoria_evidencias'],
    subcategory: 'Banheiros',
    description:
      'Banheiro revestido integralmente em placas cerâmicas retificadas bege claro, box em vidro temperado com ferragens cromadas, bancada suspensa em granito, espelho, bacia sanitária e exaustão no forro.',
    propertyType: 'apartamento',
    environment: 'Banheiro social',
    constructionElement: 'Revestimento cerâmico, vidro temperado, louças e bancada em granito',
    condition: 'bom',
    tags: ['banheiro', 'box', 'cerâmica', 'granito', 'instalações', 'apartamento', 'bom estado'],
    storagePath: new URL('../assets/images/demo_bathroom_tiled_1797948431132.jpg', import.meta.url).href,
    thumbnailPath: new URL('../assets/images/demo_bathroom_tiled_1797948431132.jpg', import.meta.url).href,
    repoFilePath: 'src/assets/images/demo_bathroom_tiled_1797948431132.jpg',
    mimeType: 'image/jpeg',
    width: 1200,
    height: 896,
    fileSizeBytes: 672544,
    source: 'generated_ai',
    license: 'Uso interno demonstrativo — imagem sintética gerada para o Laudo Fácil',
    isDemo: true,
    createdAt: '2026-12-22T14:07:00.000Z',
    recommendedCaption:
      'Banheiro social com revestimento cerâmico retificado, box em vidro temperado e bancada em granito em bom estado geral.',
    suitableForValuation: true,
    suitableForInspection: true,
  },
  {
    id: 'demo_img_escritorio_comercial_01',
    title: 'Sala comercial com piso elevado e fachada envidraçada',
    category: 'ambientes_internos',
    secondaryCategories: ['imoveis_caracterizacao', 'elementos_construtivos'],
    subcategory: 'Escritórios e espaços comerciais',
    description:
      'Conjunto comercial corporativo de aproximadamente 65 m² com piso elevado modular, forro acústico com luminárias LED embutidas, divisórias leves em drywall e pano de vidro em alumínio voltado ao entorno urbano.',
    propertyType: 'comercial',
    environment: 'Área operacional / Escritório',
    constructionElement: 'Piso elevado, forro acústico, divisórias drywall e fachada pele de vidro',
    condition: 'bom',
    tags: ['comercial', 'escritório', 'sala comercial', 'forro modular', 'piso elevado', 'bom estado'],
    storagePath: new URL('../assets/images/demo_commercial_office_1797948432074.jpg', import.meta.url).href,
    thumbnailPath: new URL('../assets/images/demo_commercial_office_1797948432074.jpg', import.meta.url).href,
    repoFilePath: 'src/assets/images/demo_commercial_office_1797948432074.jpg',
    mimeType: 'image/jpeg',
    width: 1200,
    height: 896,
    fileSizeBytes: 866511,
    source: 'generated_ai',
    license: 'Uso interno demonstrativo — imagem sintética gerada para o Laudo Fácil',
    isDemo: true,
    createdAt: '2026-12-22T14:07:00.000Z',
    recommendedCaption:
      'Espaço comercial corporativo fictício com forro modular acústico, piso elevado e fachada envidraçada.',
    suitableForValuation: true,
    suitableForInspection: true,
  },
  {
    id: 'demo_img_imovel_rural_01',
    title: 'Vista aérea de propriedade rural com benfeitorias e acesso',
    category: 'imoveis_caracterizacao',
    secondaryCategories: ['vistoria_evidencias'],
    subcategory: 'Terrenos, lotes e imóveis rurais',
    description:
      'Tomada aérea panorâmica de imóvel rural fictício demonstrando divisão entre pastagem, área cultivada, galpão metálico de máquinas, sede com telhado cerâmico, reservatório hídrico e estrada vicinal de acesso.',
    propertyType: 'rural',
    environment: 'Vista aérea geral e entorno rural',
    constructionElement: 'Galpão metálico, cobertura cerâmica da sede e infraestrutura viária interna',
    condition: 'bom',
    tags: ['rural', 'fazenda', 'terreno', 'vista aérea', 'galpão', 'benfeitorias', 'acesso'],
    storagePath: new URL('../assets/images/property_rural_demo_1797737137336.jpg', import.meta.url).href,
    thumbnailPath: new URL('../assets/images/property_rural_demo_1797737137336.jpg', import.meta.url).href,
    repoFilePath: 'src/assets/images/property_rural_demo_1797737137336.jpg',
    mimeType: 'image/jpeg',
    width: 1200,
    height: 896,
    fileSizeBytes: 1030765,
    source: 'reused_repo',
    license: 'Uso interno demonstrativo — imagem sintética do repositório Laudo Fácil',
    isDemo: true,
    createdAt: '2026-12-20T00:00:00.000Z',
    recommendedCaption:
      'Vista aérea geral de propriedade rural fictícia evidenciando acessos, pastagens, lavoura e benfeitorias principais.',
    suitableForValuation: true,
    suitableForInspection: true,
  },
  {
    id: 'demo_img_fissura_verga_fachada_01',
    title: 'Detalhe de fissura diagonal em canto de verga e esquadria externa',
    category: 'patologias_manifestacoes',
    secondaryCategories: ['elementos_construtivos', 'vistoria_evidencias'],
    subcategory: 'Fissuras e trincas',
    description:
      'Registro fotográfico aproximado de manifestação ilustrativa em parede externa rebocada: fissura diagonal partindo do encontro da verga de concreto aparente com o requadro da janela metálica escura, acompanhada de desgaste superficial do revestimento.',
    propertyType: 'geral',
    environment: 'Fachada externa / Requadro de abertura',
    constructionElement: 'Verga de concreto, reboco externo e esquadria metálica',
    condition: 'manifestacao_patologica',
    tags: ['fissura', 'trinca', 'verga', 'esquadria', 'fachada', 'patologia', 'atenção técnica'],
    storagePath: new URL('../assets/images/inspection_facade_demo_1797737137078.jpg', import.meta.url).href,
    thumbnailPath: new URL('../assets/images/inspection_facade_demo_1797737137078.jpg', import.meta.url).href,
    repoFilePath: 'src/assets/images/inspection_facade_demo_1797737137078.jpg',
    mimeType: 'image/jpeg',
    width: 1200,
    height: 896,
    fileSizeBytes: 873792,
    source: 'reused_repo',
    license: 'Uso interno demonstrativo — imagem sintética do repositório Laudo Fácil',
    isDemo: true,
    createdAt: '2026-12-20T00:00:00.000Z',
    recommendedCaption:
      'Detalhe ilustrativo de fissura diagonal junto à verga de janela externa. Exemplo didático sem vínculo com imóvel real.',
    suitableForValuation: false,
    suitableForInspection: true,
  },
  {
    id: 'demo_img_fissura_umidade_rodape_01',
    title: 'Fissura inclinada, umidade e descascamento de pintura junto ao rodapé',
    category: 'patologias_manifestacoes',
    secondaryCategories: ['elementos_construtivos', 'vistoria_evidencias'],
    subcategory: 'Infiltrações, umidade e descascamento',
    description:
      'Fotografia técnica de detalhe mostrando fissura diagonal localizada em parede de alvenaria pintada de branco, com mancha de umidade, eflorescência superficial e descascamento da película de tinta junto ao rodapé.',
    propertyType: 'geral',
    environment: 'Parede interna / Encontro com rodapé',
    constructionElement: 'Alvenaria de bloco, argamassa de revestimento, pintura e rodapé',
    condition: 'manifestacao_patologica',
    tags: ['umidade', 'infiltração', 'descascamento', 'pintura', 'fissura', 'rodapé', 'patologia'],
    storagePath: new URL('../assets/images/demo_pathology_crack_moisture_1797948432022.jpg', import.meta.url).href,
    thumbnailPath: new URL('../assets/images/demo_pathology_crack_moisture_1797948432022.jpg', import.meta.url).href,
    repoFilePath: 'src/assets/images/demo_pathology_crack_moisture_1797948432022.jpg',
    mimeType: 'image/jpeg',
    width: 1200,
    height: 896,
    fileSizeBytes: 768644,
    source: 'generated_ai',
    license: 'Uso interno demonstrativo — imagem sintética gerada para o Laudo Fácil',
    isDemo: true,
    createdAt: '2026-12-22T14:07:00.000Z',
    recommendedCaption:
      'Exemplo didático de fissura diagonal e descascamento de pintura associado à umidade junto ao rodapé. Sem diagnóstico de imóvel real.',
    suitableForValuation: false,
    suitableForInspection: true,
  },
  {
    id: 'demo_img_estudio_tecnico_01',
    title: 'Estúdio técnico de engenharia e mesa de análise',
    category: 'vistoria_evidencias',
    secondaryCategories: ['imoveis_caracterizacao'],
    subcategory: 'Ambiente institucional e referência',
    description:
      'Fotografia panorâmica de escritório técnico de engenharia de avaliações e perícias, utilizada em capas institucionais, documentação e apresentação da plataforma.',
    propertyType: 'comercial',
    environment: 'Escritório técnico de engenharia',
    constructionElement: 'Mobiliário corporativo, divisórias envidraçadas e iluminação natural',
    condition: 'bom',
    tags: ['escritório', 'engenharia', 'institucional', 'capa', 'referência'],
    storagePath: new URL('../assets/images/hero_engineering_studio_1797737137403.jpg', import.meta.url).href,
    thumbnailPath: new URL('../assets/images/hero_engineering_studio_1797737137403.jpg', import.meta.url).href,
    repoFilePath: 'src/assets/images/hero_engineering_studio_1797737137403.jpg',
    mimeType: 'image/jpeg',
    width: 1376,
    height: 768,
    fileSizeBytes: 772667,
    source: 'reused_repo',
    license: 'Uso interno demonstrativo — imagem sintética do repositório Laudo Fácil',
    isDemo: true,
    createdAt: '2026-12-20T00:00:00.000Z',
    recommendedCaption:
      'Imagem institucional de apoio para apresentações, documentação e capas de demonstração.',
    suitableForValuation: false,
    suitableForInspection: false,
  },
];

export interface DemoImageFilter {
  category?: DemoImageCategory | 'todos';
  propertyType?: DemoImagePropertyType | 'todos';
  condition?: DemoImageCondition | 'todos';
  query?: string;
  suitableForValuation?: boolean;
  suitableForInspection?: boolean;
}

export function getDemoImageById(id: string): DemoImageCatalogItem | undefined {
  return DEMO_IMAGE_CATALOG.find((img) => img.id === id);
}

export function getDemoImageCategoryMeta(
  category: DemoImageCategory,
): DemoImageCategoryMeta | undefined {
  return DEMO_IMAGE_CATEGORIES.find((meta) => meta.id === category);
}

export function filterDemoImages(filter: DemoImageFilter = {}): DemoImageCatalogItem[] {
  const normalizedQuery = (filter.query ?? '').trim().toLowerCase();
  return DEMO_IMAGE_CATALOG.filter((img) => {
    if (filter.category && filter.category !== 'todos') {
      const matchesPrimary = img.category === filter.category;
      const matchesSecondary = img.secondaryCategories?.includes(filter.category) ?? false;
      if (!matchesPrimary && !matchesSecondary) return false;
    }
    if (filter.propertyType && filter.propertyType !== 'todos') {
      if (img.propertyType !== filter.propertyType && img.propertyType !== 'geral') return false;
    }
    if (filter.condition && filter.condition !== 'todos') {
      if (img.condition !== filter.condition) return false;
    }
    if (filter.suitableForValuation === true && !img.suitableForValuation) return false;
    if (filter.suitableForInspection === true && !img.suitableForInspection) return false;

    if (!normalizedQuery) return true;
    const hay = [
      img.title,
      img.subcategory,
      img.description,
      img.environment,
      img.constructionElement,
      img.tags.join(' '),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(normalizedQuery);
  });
}

export function countDemoImagesByCategory(): Record<DemoImageCategory, number> {
  const counts: Record<DemoImageCategory, number> = {
    imoveis_caracterizacao: 0,
    ambientes_internos: 0,
    elementos_construtivos: 0,
    patologias_manifestacoes: 0,
    vistoria_evidencias: 0,
  };
  for (const img of DEMO_IMAGE_CATALOG) {
    counts[img.category] += 1;
  }
  return counts;
}

/**
 * Seleciona imagens coerentes com o cenário do imóvel, garantindo que
 * avaliações de imóvel em bom estado NUNCA recebam fotografias de patologias.
 */
export function selectDemoImagesForScenario(options: {
  propertyType: 'apartamento' | 'comercial' | 'rural';
  purpose: 'avaliacao' | 'vistoria';
  includeIllustrativePathologies?: boolean;
}): DemoImageCatalogItem[] {
  const { propertyType, purpose, includeIllustrativePathologies = false } = options;

  if (propertyType === 'rural') {
    const base = DEMO_IMAGE_CATALOG.filter((img) => img.propertyType === 'rural');
    if (purpose === 'vistoria' && includeIllustrativePathologies) {
      return [
        ...base,
        ...DEMO_IMAGE_CATALOG.filter((img) => img.id === 'demo_img_fissura_verga_fachada_01'),
      ];
    }
    return base;
  }

  if (propertyType === 'comercial') {
    const base = DEMO_IMAGE_CATALOG.filter((img) => img.id === 'demo_img_escritorio_comercial_01');
    if (purpose === 'vistoria' && includeIllustrativePathologies) {
      return [
        ...base,
        ...DEMO_IMAGE_CATALOG.filter((img) => img.id === 'demo_img_fissura_umidade_rodape_01'),
      ];
    }
    return base;
  }

  // Residencial urbano (apartamento em bom estado)
  const goodResidentialIds = [
    'demo_img_fachada_residencial_01',
    'demo_img_sala_estar_01',
    'demo_img_cozinha_01',
    'demo_img_quarto_01',
    'demo_img_banheiro_01',
  ];
  const goodResidential = goodResidentialIds
    .map((id) => getDemoImageById(id))
    .filter((x): x is DemoImageCatalogItem => Boolean(x));

  if (purpose === 'vistoria' && includeIllustrativePathologies) {
    const pathologyIds = [
      'demo_img_fissura_verga_fachada_01',
      'demo_img_fissura_umidade_rodape_01',
    ];
    const pathologies = pathologyIds
      .map((id) => getDemoImageById(id))
      .filter((x): x is DemoImageCatalogItem => Boolean(x));
    return [...goodResidential, ...pathologies];
  }

  return goodResidential;
}
