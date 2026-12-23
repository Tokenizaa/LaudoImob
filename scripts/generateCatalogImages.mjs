/**
 * Gera o acervo de imagens sintéticas do catalogo tecnico do Laudo Fácil V2.
 *
 * Produz:
 *  - Arquivos SVG em src/assets/images/categorias/ (um por imagem, sinteticos e claramente ilustrativos)
 *  - Arquivo de metadados em src/data/imageCatalog.ts (todos os campos exigidos pelo item 5)
 *
 * As imagens são puramente sinteticas (geometricas, sem fotografias de terceiros)
 * e destinadas apenas a ilustrar categorias de vistoria/avaliacao. Nao sao
 * apresentadas como diagnostico real de nenhum imovel.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'src', 'assets', 'images', 'categorias');
const DATA_FILE = path.join(ROOT, 'src', 'data', 'imageCatalog.ts');

fs.mkdirSync(ASSETS_DIR, { recursive: true });

const CATS = {
  A: 'imoveis',
  B: 'ambientes_internos',
  C: 'elementos_construtivos',
  D: 'patologias_conservacao',
  E: 'evidencias_vistoria',
};

// (slug, title, category, subcategory, description, propertyType, environment, constructionElement, condition, tags, width, height)
const IMAGES = [
  // === A. Imóveis ===
  {
    slug: 'fachada_residencial_moderna',
    title: 'Fachada Residencial Moderna',
    category: 'A',
    subcategory: 'fachadas_residenciais',
    description: 'Fachada de casa residencial com revestimento aparente, janelas e porta de entrada.',
    propertyType: 'Casa',
    environment: 'Externo',
    constructionElement: 'Fachada',
    condition: 'Bom',
    tags: ['fachada', 'residencial', 'casa', 'externo'],
    w: 1200, h: 800,
  },
  {
    slug: 'fachada_residencial_tradicional',
    title: 'Fachada Residencial Tradicional',
    category: 'A',
    subcategory: 'fachadas_residenciais',
    description: 'Fachada de casa de piso único com telhado e esquadrias de madeira.',
    propertyType: 'Casa',
    environment: 'Externo',
    constructionElement: 'Fachada',
    condition: 'Bom',
    tags: ['fachada', 'residencial', 'tradicional', 'externo'],
    w: 1200, h: 800,
  },
  {
    slug: 'fachada_comercial_loja',
    title: 'Fachada Comercial - Loja',
    category: 'A',
    subcategory: 'fachadas_comerciais',
    description: 'Fachada de estabelecimento comercial com vitrine e entrada principal.',
    propertyType: 'Loja',
    environment: 'Externo',
    constructionElement: 'Fachada',
    condition: 'Bom',
    tags: ['fachada', 'comercial', 'loja', 'vitrine'],
    w: 1200, h: 800,
  },
  {
    slug: 'fachada_comercial_escritorio',
    title: 'Fachada Comercial - Escritório',
    category: 'A',
    subcategory: 'fachadas_comerciais',
    description: 'Fachada de prédio comercial com entrada corporativa e placa de identificação.',
    propertyType: 'Edifício',
    environment: 'Externo',
    constructionElement: 'Fachada',
    condition: 'Bom',
    tags: ['fachada', 'comercial', 'escritorio', 'predio'],
    w: 1200, h: 800,
  },
  {
    slug: 'casa_pavimento_unico',
    title: 'Casa de Pavimento Único',
    category: 'A',
    subcategory: 'casas',
    description: 'Casa térrea com jardim frontal e garagem coberta.',
    propertyType: 'Casa',
    environment: 'Externo',
    constructionElement: 'Imóvel',
    condition: 'Bom',
    tags: ['casa', 'terreo', 'residencial', 'externo'],
    w: 1200, h: 800,
  },
  {
    slug: 'apartamento_fachada_predio',
    title: 'Fachada de Edifício com Apartamentos',
    category: 'A',
    subcategory: 'apartamentos',
    description: 'Fachada de edifício residencial com varandas e janelas de apartamentos.',
    propertyType: 'Apartamento',
    environment: 'Externo',
    constructionElement: 'Fachada',
    condition: 'Bom',
    tags: ['apartamento', 'predio', 'fachada', 'residencial'],
    w: 1200, h: 800,
  },
  {
    slug: 'edificio_comercial',
    title: 'Edifício Comercial',
    category: 'A',
    subcategory: 'edificios',
    description: 'Edifício de uso comercial com múltiplos pavimentos e entrada principal.',
    propertyType: 'Edifício',
    environment: 'Externo',
    constructionElement: 'Fachada',
    condition: 'Bom',
    tags: ['edificio', 'comercial', 'predio', 'externo'],
    w: 1200, h: 800,
  },
  {
    slug: 'terreno_urbano_lote',
    title: 'Terreno Urbano - Lote',
    category: 'A',
    subcategory: 'terrenos_urbanos',
    description: 'Terreno urbano retangular com medição de frente e fundo.',
    propertyType: 'Terreno',
    environment: 'Externo',
    constructionElement: 'Terreno',
    condition: 'Bom',
    tags: ['terreno', 'urbano', 'lote', 'externo'],
    w: 1200, h: 800,
  },
  {
    slug: 'area_externa_residencial',
    title: 'Área Externa Residencial',
    category: 'A',
    subcategory: 'areas_externas',
    description: 'Área externa de residência com calçada, muro e vegetação.',
    propertyType: 'Casa',
    environment: 'Externo',
    constructionElement: 'Área externa',
    condition: 'Bom',
    tags: ['area externa', 'residencial', 'calçada', 'jardim'],
    w: 1200, h: 800,
  },
  {
    slug: 'garagem_residencial',
    title: 'Garagem Residencial',
    category: 'A',
    subcategory: 'garagens',
    description: 'Garagem coberta para veículos com portão e entrada.',
    propertyType: 'Casa',
    environment: 'Externo',
    constructionElement: 'Garagem',
    condition: 'Bom',
    tags: ['garagem', 'veiculo', 'portao', 'externo'],
    w: 1200, h: 800,
  },
  {
    slug: 'area_comum_predio',
    title: 'Área Comum de Edifício',
    category: 'A',
    subcategory: 'areas_comuns',
    description: 'Hall de entrada ou área comum de edifício residencial/comercial.',
    propertyType: 'Edifício',
    environment: 'Externo',
    constructionElement: 'Área comum',
    condition: 'Bom',
    tags: ['area comum', 'predio', 'hall', 'interno'],
    w: 1200, h: 800,
  },

  // === B. Ambientes internos ===
  {
    slug: 'sala_estar',
    title: 'Sala de Estar',
    category: 'B',
    subcategory: 'salas',
    description: 'Ambiente interno de sala de estar com piso, paredes e forro.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Ambiente',
    condition: 'Bom',
    tags: ['sala', 'estar', 'interno', 'residencial'],
    w: 1200, h: 800,
  },
  {
    slug: 'sala_jantar',
    title: 'Sala de Jantar',
    category: 'B',
    subcategory: 'salas',
    description: 'Sala de jantar com mesa, cadeiras e iluminação.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Ambiente',
    condition: 'Bom',
    tags: ['sala', 'jantar', 'interno', 'residencial'],
    w: 1200, h: 800,
  },
  {
    slug: 'cozinha_planejada',
    title: 'Cozinha Planejada',
    category: 'B',
    subcategory: 'cozinhas',
    description: 'Cozinha com armários planejados, bancada e instalações.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Cozinha',
    condition: 'Bom',
    tags: ['cozinha', 'armarios', 'bancada', 'interno'],
    w: 1200, h: 800,
  },
  {
    slug: 'cozinha_simples',
    title: 'Cozinha Simples',
    category: 'B',
    subcategory: 'cozinhas',
    description: 'Cozinha com pia, fogão e armários básicos.',
    propertyType: 'Casa',
    environment: 'Interno',
    constructionElement: 'Cozinha',
    condition: 'Bom',
    tags: ['cozinha', 'simples', 'interno', 'residencial'],
    w: 1200, h: 800,
  },
  {
    slug: 'quarto_casal',
    title: 'Quarto de Casal',
    category: 'B',
    subcategory: 'quartos',
    description: 'Quarto de casal com cama, armário e janela.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Quarto',
    condition: 'Bom',
    tags: ['quarto', 'casal', 'interno', 'residencial'],
    w: 1200, h: 800,
  },
  {
    slug: 'quarto_solteiro',
    title: 'Quarto de Solteiro',
    category: 'B',
    subcategory: 'quartos',
    description: 'Quarto de solteiro com cama, escrivaninha e armário.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Quarto',
    condition: 'Bom',
    tags: ['quarto', 'solteiro', 'interno', 'residencial'],
    w: 1200, h: 800,
  },
  {
    slug: 'banheiro_social',
    title: 'Banheiro Social',
    category: 'B',
    subcategory: 'banheiros',
    description: 'Banheiro com vaso sanitário, pia, box e revestimento.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Banheiro',
    condition: 'Bom',
    tags: ['banheiro', 'social', 'hidraulica', 'interno'],
    w: 1200, h: 800,
  },
  {
    slug: 'banheiro_suite',
    title: 'Banheiro de Suíte',
    category: 'B',
    subcategory: 'banheiros',
    description: 'Banheiro de suíte com chuveiro, pia e espelho.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Banheiro',
    condition: 'Bom',
    tags: ['banheiro', 'suite', 'interno', 'residencial'],
    w: 1200, h: 800,
  },
  {
    slug: 'area_servico',
    title: 'Área de Serviço',
    category: 'B',
    subcategory: 'areas_servico',
    description: 'Área de serviço com tanque, máquina de lavar e varal.',
    propertyType: 'Casa',
    environment: 'Interno',
    constructionElement: 'Área de serviço',
    condition: 'Bom',
    tags: ['area servico', 'tanque', 'lavanderia', 'interno'],
    w: 1200, h: 800,
  },
  {
    slug: 'escritorio_corporativo',
    title: 'Escritório Corporativo',
    category: 'B',
    subcategory: 'escritorios',
    description: 'Escritório com mesa, cadeira e estantes.',
    propertyType: 'Edifício',
    environment: 'Interno',
    constructionElement: 'Escritório',
    condition: 'Bom',
    tags: ['escritorio', 'comercial', 'interno', 'corporativo'],
    w: 1200, h: 800,
  },

  // === C. Elementos construtivos ===
  {
    slug: 'piso_ceramico',
    title: 'Piso Cerâmico',
    category: 'C',
    subcategory: 'pisos',
    description: 'Revestimento de piso em cerâmica com rejunte.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Piso',
    condition: 'Bom',
    tags: ['piso', 'cerâmico', 'revestimento', 'interno'],
    w: 800, h: 600,
  },
  {
    slug: 'piso_portland',
    title: 'Piso de Concreto Polido',
    category: 'C',
    subcategory: 'pisos',
    description: 'Piso de concreto polido (paredão) em área de serviço ou garagem.',
    propertyType: 'Casa',
    environment: 'Externo',
    constructionElement: 'Piso',
    condition: 'Bom',
    tags: ['piso', 'concreto', 'polido', 'externo'],
    w: 800, h: 600,
  },
  {
    slug: 'parede_alvenaria',
    title: 'Parede de Alvenaria',
    category: 'C',
    subcategory: 'paredes',
    description: 'Parede de alvenaria com reboco e pintura.',
    propertyType: 'Casa',
    environment: 'Interno',
    constructionElement: 'Parede',
    condition: 'Bom',
    tags: ['parede', 'alvenaria', 'reboco', 'interno'],
    w: 800, h: 600,
  },
  {
    slug: 'parede_tijolo_apparente',
    title: 'Parede de Tijolo Apparente',
    category: 'C',
    subcategory: 'paredes',
    description: 'Parede de tijolo aparente sem revestimento.',
    propertyType: 'Edifício',
    environment: 'Interno',
    constructionElement: 'Parede',
    condition: 'Bom',
    tags: ['parede', 'tijolo', 'apparent', 'interno'],
    w: 800, h: 600,
  },
  {
    slug: 'forro_gesso',
    title: 'Forro de Gesso',
    category: 'C',
    subcategory: 'forros',
    description: 'Forro de gesso com iluminação embutida.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Forro',
    condition: 'Bom',
    tags: ['forro', 'gesso', 'iluminacao', 'interno'],
    w: 800, h: 600,
  },
  {
    slug: 'telhado_telhas_ceramica',
    title: 'Telhado de Telhas Cerâmicas',
    category: 'C',
    subcategory: 'telhados',
    description: 'Telhado com telhas cerâmicas, caixas d\'água e rufos.',
    propertyType: 'Casa',
    environment: 'Externo',
    constructionElement: 'Telhado',
    condition: 'Bom',
    tags: ['telhado', 'telhas', 'ceramica', 'externo'],
    w: 1200, h: 800,
  },
  {
    slug: 'esquadria_porta_madeira',
    title: 'Porta de Madeira',
    category: 'C',
    subcategory: 'esquadrias_portas',
    description: 'Porta de madeira com batente e ferragens.',
    propertyType: 'Casa',
    environment: 'Interno',
    constructionElement: 'Porta',
    condition: 'Bom',
    tags: ['porta', 'madeira', 'esquadria', 'interno'],
    w: 800, h: 600,
  },
  {
    slug: 'janela_alumio_vidro',
    title: 'Janela de Alumínio com Vidro',
    category: 'C',
    subcategory: 'esquadrias_janelas',
    description: 'Janela de alumínio com vidro e veneziana.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Janela',
    condition: 'Bom',
    tags: ['janela', 'alumínio', 'vidro', 'esquadria'],
    w: 800, h: 600,
  },
  {
    slug: 'instalacao_eletrica',
    title: 'Instalação Elétrica',
    category: 'C',
    subcategory: 'instalacoes',
    description: 'Quadro de distribuição elétrica com disjuntores.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Instalação elétrica',
    condition: 'Bom',
    tags: ['instalacao', 'eletrica', 'quadro', 'disjuntores'],
    w: 800, h: 600,
  },
  {
    slug: 'revestimento_parede_azulejo',
    title: 'Revestimento de Parede com Azulejo',
    category: 'C',
    subcategory: 'revestimentos_acabamentos',
    description: 'Parede revestida com azulejo cerâmico em área molhada.',
    propertyType: 'Banheiro',
    environment: 'Interno',
    constructionElement: 'Revestimento',
    condition: 'Bom',
    tags: ['revestimento', 'azulejo', 'parede', 'banheiro'],
    w: 800, h: 600,
  },

  // === D. Patologias e conservação ===
  {
    slug: 'fissura_parede_estrutural',
    title: 'Fissura em Parede',
    category: 'D',
    subcategory: 'fissuras',
    description: 'Fissura retificada em parede de alvenaria. Imagem ilustrativa — não constitui laudo técnico.',
    propertyType: 'Casa',
    environment: 'Interno',
    constructionElement: 'Parede',
    condition: 'Patologia',
    tags: ['fissura', 'parede', 'patologia', 'conservacao'],
    w: 800, h: 600,
  },
  {
    slug: 'trinca_esquina_parede',
    title: 'Trinca na Esquina da Parede',
    category: 'D',
    subcategory: 'trincas',
    description: 'Trinca em esquina de parede. Imagem ilustrativa — não constitui laudo técnico.',
    propertyType: 'Casa',
    environment: 'Interno',
    constructionElement: 'Parede',
    condition: 'Patologia',
    tags: ['trinca', 'esquina', 'parede', 'patologia'],
    w: 800, h: 600,
  },
  {
    slug: 'infiltracao_parede_banheiro',
    title: 'Infiltração em Parede de Banheiro',
    category: 'D',
    subcategory: 'infiltracoes',
    description: 'Mancha de umidade por infiltração em parede de banheiro. Imagem ilustrativa.',
    propertyType: 'Banheiro',
    environment: 'Interno',
    constructionElement: 'Parede',
    condition: 'Patologia',
    tags: ['infiltracao', 'umidade', 'banheiro', 'patologia'],
    w: 800, h: 600,
  },
  {
    slug: 'umidade_parede_externa',
    title: 'Umidade em Parede Externa',
    category: 'D',
    subcategory: 'umidade',
    description: 'Sinais de umidade e eflorescência em parede externa. Imagem ilustrativa.',
    propertyType: 'Casa',
    environment: 'Externo',
    constructionElement: 'Parede',
    condition: 'Patologia',
    tags: ['umidade', 'parede externa', 'eflorescencia', 'patologia'],
    w: 800, h: 600,
  },
  {
    slug: 'descascamento_pintura',
    title: 'Descascamento de Pintura',
    category: 'D',
    subcategory: 'descascamento',
    description: 'Pintura descascando em superfície interna. Imagem ilustrativa.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Parede',
    condition: 'Patologia',
    tags: ['descascamento', 'pintura', 'acabamento', 'patologia'],
    w: 800, h: 600,
  },
  {
    slug: 'corrosao_grade_metalica',
    title: 'Corrosão em Grade Metálica',
    category: 'D',
    subcategory: 'corrosao',
    description: 'Ferrugem em grade metálica de janela ou sacada. Imagem ilustrativa.',
    propertyType: 'Apartamento',
    environment: 'Externo',
    constructionElement: 'Esquadria',
    condition: 'Patologia',
    tags: ['corrosao', 'ferrugem', 'metal', 'patologia'],
    w: 800, h: 600,
  },
  {
    slug: 'esquadria_danificada',
    title: 'Esquadria Danificada',
    category: 'D',
    subcategory: 'esquadrias_danificadas',
    description: 'Janela ou porta com esquadria danificada. Imagem ilustrativa.',
    propertyType: 'Casa',
    environment: 'Interno',
    constructionElement: 'Esquadria',
    condition: 'Patologia',
    tags: ['esquadria', 'danificada', 'janela', 'patologia'],
    w: 800, h: 600,
  },
  {
    slug: 'problema_cobertura_telhado',
    title: 'Problema de Cobertura - Telhado',
    category: 'D',
    subcategory: 'problemas_cobertura',
    description: 'Telha quebrada ou deslocada no telhado. Imagem ilustrativa.',
    propertyType: 'Casa',
    environment: 'Externo',
    constructionElement: 'Telhado',
    condition: 'Patologia',
    tags: ['cobertura', 'telhado', 'telha', 'patologia'],
    w: 1200, h: 800,
  },
  {
    slug: 'desgaste_acabamento_piso',
    title: 'Desgaste de Acabamento no Piso',
    category: 'D',
    subcategory: 'desgaste_acabamentos',
    description: 'Piso com desgaste do acabamento superficial. Imagem ilustrativa.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Piso',
    condition: 'Patologia',
    tags: ['desgaste', 'piso', 'acabamento', 'patologia'],
    w: 800, h: 600,
  },
  {
    slug: 'deterioracao_elemento_construtivo',
    title: 'Deterioração de Elemento Construtivo',
    category: 'D',
    subcategory: 'deterioracao',
    description: 'Elemento construtivo com sinais de deterioração avançada. Imagem ilustrativa.',
    propertyType: 'Casa',
    environment: 'Externo',
    constructionElement: 'Parede',
    condition: 'Patologia',
    tags: ['deterioracao', 'elemento construtivo', 'patologia', 'conservacao'],
    w: 800, h: 600,
  },

  // === E. Evidências de vistoria ===
  {
    slug: 'foto_geral_fachada',
    title: 'Fotografia Geral - Fachada',
    category: 'E',
    subcategory: 'fotografias_gerais',
    description: 'Fotografia geral da fachada do imóvel para registro de vistoria.',
    propertyType: 'Casa',
    environment: 'Externo',
    constructionElement: 'Fachada',
    condition: 'Bom',
    tags: ['foto geral', 'fachada', 'vistoria', 'evidencia'],
    w: 1200, h: 800,
  },
  {
    slug: 'foto_geral_interno',
    title: 'Fotografia Geral - Ambiente Interno',
    category: 'E',
    subcategory: 'fotografias_gerais',
    description: 'Fotografia geral do ambiente interno para registro de vistoria.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Ambiente',
    condition: 'Bom',
    tags: ['foto geral', 'interno', 'vistoria', 'evidencia'],
    w: 1200, h: 800,
  },
  {
    slug: 'foto_detalhe_piso',
    title: 'Fotografia de Detalhe - Piso',
    category: 'E',
    subcategory: 'fotografias_detalhes',
    description: 'Fotografia de detalhe do revestimento do piso.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Piso',
    condition: 'Bom',
    tags: ['detalhe', 'piso', 'vistoria', 'evidencia'],
    w: 800, h: 600,
  },
  {
    slug: 'foto_detalhe_esquadria',
    title: 'Fotografia de Detalhe - Esquadria',
    category: 'E',
    subcategory: 'fotografias_detalhes',
    description: 'Fotografia de detalhe de esquadria (porta/janela).',
    propertyType: 'Casa',
    environment: 'Interno',
    constructionElement: 'Esquadria',
    condition: 'Bom',
    tags: ['detalhe', 'esquadria', 'vistoria', 'evidencia'],
    w: 800, h: 600,
  },
  {
    slug: 'foto_detalhe_instalacao',
    title: 'Fotografia de Detalhe - Instalação',
    category: 'E',
    subcategory: 'fotografias_detalhes',
    description: 'Fotografia de detalhe de instalação elétrica ou hidráulica.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Instalação',
    condition: 'Bom',
    tags: ['detalhe', 'instalacao', 'vistoria', 'evidencia'],
    w: 800, h: 600,
  },
  {
    slug: 'identificacao_ambiente_sala',
    title: 'Identificação de Ambiente - Sala',
    category: 'E',
    subcategory: 'identificacao_ambientes',
    description: 'Placa ou identificação do ambiente: sala de estar.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Ambiente',
    condition: 'Bom',
    tags: ['identificacao', 'sala', 'ambiente', 'vistoria'],
    w: 800, h: 600,
  },
  {
    slug: 'identificacao_ambiente_cozinha',
    title: 'Identificação de Ambiente - Cozinha',
    category: 'E',
    subcategory: 'identificacao_ambientes',
    description: 'Placa ou identificação do ambiente: cozinha.',
    propertyType: 'Apartamento',
    environment: 'Interno',
    constructionElement: 'Cozinha',
    condition: 'Bom',
    tags: ['identificacao', 'cozinha', 'ambiente', 'vistoria'],
    w: 800, h: 600,
  },
  {
    slug: 'condicao_conservacao_bom',
    title: 'Condição de Conservação - Bom',
    category: 'E',
    subcategory: 'condicoes_conservacao',
    description: 'Elemento em bom estado de conservação para registro de vistoria.',
    propertyType: 'Casa',
    environment: 'Interno',
    constructionElement: 'Parede',
    condition: 'Bom',
    tags: ['conservacao', 'bom', 'vistoria', 'evidencia'],
    w: 800, h: 600,
  },
  {
    slug: 'situacao_atencao_patologia',
    title: 'Situação que Exige Atenção - Patologia',
    category: 'E',
    subcategory: 'situacoes_atencao',
    description: 'Situação identificada na vistoria que exige atenção técnica. Imagem ilustrativa.',
    propertyType: 'Casa',
    environment: 'Interno',
    constructionElement: 'Parede',
    condition: 'Patologia',
    tags: ['atencao', 'patologia', 'vistoria', 'evidencia'],
    w: 800, h: 600,
  },
];

function svgRect(x, y, w, h, fill, stroke = 'none', sw = 1) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" />`;
}

function svgCircle(cx, cy, r, fill, stroke = 'none', sw = 1) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" />`;
}

function svgLine(x1, y1, x2, y2, stroke, sw = 2) {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}" />`;
}

function svgText(x, y, text, fill = '#333', size = 14, anchor = 'middle') {
  return `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" font-family="Arial, sans-serif" text-anchor="${anchor}">${text}</text>`;
}

function svgPolygon(points, fill, stroke) {
  const p = points.map(([x, y]) => `${x},${y}`).join(' ');
  return `<polygon points="${p}" fill="${fill}" stroke="${stroke}" stroke-width="2" />`;
}

// Cenas como funcoes para evitar ReferenceError de w/h no momento da definicao
const scenes = {
  fachada_residencial_moderna: (w, h) => `
    ${svgRect(0, h * 0.55, w, h * 0.45, '#94a3b8')}
    ${svgRect(w * 0.1, h * 0.2, w * 0.8, h * 0.35, '#ffffff', '#94a3b8', 2)}
    ${svgRect(w * 0.4, h * 0.25, w * 0.2, h * 0.15, '#ffffff', '#94a3b8', 2)}
    ${svgRect(w * 0.45, h * 0.3, w * 0.1, h * 0.08, '#1e293b')}
    ${svgRect(w * 0.3, h * 0.18, w * 0.1, h * 0.08, '#1e293b')}
    ${svgRect(w * 0.6, h * 0.18, w * 0.1, h * 0.08, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Fachada Residencial Moderna', '#334155', 24)}
  `,
  fachada_residencial_tradicional: (w, h) => `
    ${svgRect(0, h * 0.5, w, h * 0.5, '#78716c')}
    ${svgRect(w * 0.15, h * 0.25, w * 0.7, h * 0.25, '#f1f5e3', '#78716c', 2)}
    ${svgPolygon([[w / 2, h * 0.25], [w * 0.15, h * 0.5], [w * 0.85, h * 0.5]], '#d97706', '#b45309')}
    ${svgRect(w * 0.42, h * 0.3, w * 0.16, h * 0.1, '#f1f5e3', '#78716c', 2)}
    ${svgRect(w * 0.47, h * 0.33, w * 0.06, h * 0.05, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Fachada Residencial Tradicional', '#334155', 24)}
  `,
  fachada_comercial_loja: (w, h) => `
    ${svgRect(0, h * 0.6, w, h * 0.4, '#475569')}
    ${svgRect(w * 0.05, h * 0.1, w * 0.9, h * 0.5, '#ffffff', '#475569', 2)}
    ${svgRect(w * 0.1, h * 0.15, w * 0.4, h * 0.35, '#e2e8f0', '#475569', 1)}
    ${svgRect(w * 0.55, h * 0.2, w * 0.35, h * 0.3, '#f8fafc', '#475569', 1)}
    ${svgText(w / 2, h * 0.35, 'LOJA', '#0f172a', 32, 'middle')}
    ${svgText(w / 2, h / 2, 'Fachada Comercial - Loja', '#334155', 24)}
  `,
  fachada_comercial_escritorio: (w, h) => `
    ${svgRect(0, h * 0.55, w, h * 0.45, '#64748b')}
    ${svgRect(w * 0.1, h * 0.05, w * 0.8, h * 0.5, '#f8fafc', '#475569', 2)}
    ${svgLine(w * 0.15, h * 0.2, w * 0.85, h * 0.2, '#94a3b8', 1)}
    ${svgLine(w * 0.15, h * 0.35, w * 0.85, h * 0.35, '#94a3b8', 1)}
    ${svgRect(w * 0.4, h * 0.25, w * 0.2, h * 0.1, '#f8fafc', '#475569', 2)}
    ${svgText(w / 2, h / 2, 'Fachada Comercial - Escritório', '#334155', 24)}
  `,
  casa_pavimento_unico: (w, h) => `
    ${svgRect(0, h * 0.55, w, h * 0.45, '#6b7280')}
    ${svgRect(w * 0.2, h * 0.3, w * 0.6, h * 0.25, '#ffffff', '#6b7280', 2)}
    ${svgPolygon([[w / 2, h * 0.3], [w * 0.2, h * 0.55], [w * 0.8, h * 0.55]], '#dc2626', '#b91c1c')}
    ${svgRect(w * 0.42, h * 0.35, w * 0.16, h * 0.1, '#ffffff', '#6b7280', 2)}
    ${svgRect(w * 0.47, h * 0.38, w * 0.06, h * 0.05, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Casa de Pavimento Único', '#334155', 24)}
  `,
  apartamento_fachada_predio: (w, h) => `
    ${svgRect(0, h * 0.5, w, h * 0.5, '#475569')}
    ${svgRect(w * 0.08, h * 0.1, w * 0.84, h * 0.4, '#ffffff', '#475569', 2)}
    ${svgRect(w * 0.15, h * 0.18, w * 0.12, h * 0.08, '#1e293b')}
    ${svgRect(w * 0.35, h * 0.18, w * 0.12, h * 0.08, '#1e293b')}
    ${svgRect(w * 0.55, h * 0.18, w * 0.12, h * 0.08, '#1e293b')}
    ${svgRect(w * 0.75, h * 0.18, w * 0.12, h * 0.08, '#1e293b')}
    ${svgRect(w * 0.15, h * 0.3, w * 0.12, h * 0.08, '#1e293b')}
    ${svgRect(w * 0.35, h * 0.3, w * 0.12, h * 0.08, '#1e293b')}
    ${svgRect(w * 0.55, h * 0.3, w * 0.12, h * 0.08, '#1e293b')}
    ${svgRect(w * 0.75, h * 0.3, w * 0.12, h * 0.08, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Fachada de Edifício com Apartamentos', '#334155', 20)}
  `,
  edificio_comercial: (w, h) => `
    ${svgRect(0, h * 0.5, w, h * 0.5, '#475569')}
    ${svgRect(w * 0.1, h * 0.05, w * 0.8, h * 0.45, '#f1f5f9', '#334155', 2)}
    ${svgRect(w * 0.15, h * 0.15, w * 0.15, h * 0.06, '#1e293b')}
    ${svgRect(w * 0.35, h * 0.15, w * 0.15, h * 0.06, '#1e293b')}
    ${svgRect(w * 0.55, h * 0.15, w * 0.15, h * 0.06, '#1e293b')}
    ${svgRect(w * 0.75, h * 0.15, w * 0.15, h * 0.06, '#1e293b')}
    ${svgRect(w * 0.15, h * 0.25, w * 0.15, h * 0.06, '#1e293b')}
    ${svgRect(w * 0.35, h * 0.25, w * 0.15, h * 0.06, '#1e293b')}
    ${svgRect(w * 0.55, h * 0.25, w * 0.15, h * 0.06, '#1e293b')}
    ${svgRect(w * 0.75, h * 0.25, w * 0.15, h * 0.06, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Edifício Comercial', '#334155', 24)}
  `,
  terreno_urbano_lote: (w, h) => `
    ${svgRect(0, h * 0.6, w, h * 0.4, '#86efac')}
    ${svgRect(w * 0.1, h * 0.2, w * 0.8, h * 0.4, '#fef3c7', '#92400e', 2)}
    ${svgLine(w * 0.1, h * 0.2, w * 0.9, h * 0.2, '#92400e', 1)}
    ${svgLine(w * 0.1, h * 0.6, w * 0.9, h * 0.6, '#92400e', 1)}
    ${svgLine(w * 0.1, h * 0.2, w * 0.1, h * 0.6, '#92400e', 1)}
    ${svgLine(w * 0.9, h * 0.2, w * 0.9, h * 0.6, '#92400e', 1)}
    ${svgText(w / 2, h / 2, 'Terreno Urbano - Lote', '#92400e', 24)}
  `,
  area_externa_residencial: (w, h) => `
    ${svgRect(0, h * 0.5, w, h * 0.5, '#10b981')}
    ${svgRect(w * 0.15, h * 0.35, w * 0.7, h * 0.15, '#6b7280')}
    ${svgRect(w * 0.25, h * 0.15, w * 0.5, h * 0.2, '#f1f5e3', '#6b7280', 2)}
    ${svgRect(w * 0.42, h * 0.22, w * 0.16, h * 0.1, '#f1f5e3', '#6b7280', 2)}
    ${svgCircle(w * 0.2, h * 0.25, 40, '#22c55e')}
    ${svgCircle(w * 0.8, h * 0.22, 50, '#16a34a')}
    ${svgText(w / 2, h / 2, 'Área Externa Residencial', '#334155', 24)}
  `,
  garagem_residencial: (w, h) => `
    ${svgRect(0, h * 0.55, w, h * 0.45, '#6b7280')}
    ${svgRect(w * 0.2, h * 0.3, w * 0.6, h * 0.25, '#f8fafc', '#475569', 2)}
    ${svgRect(w * 0.35, h * 0.38, w * 0.3, h * 0.12, '#374151')}
    ${svgRect(w * 0.42, h * 0.4, w * 0.16, h * 0.08, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Garagem Residencial', '#334155', 24)}
  `,
  area_comum_predio: (w, h) => `
    ${svgRect(0, h * 0.5, w, h * 0.5, '#64748b')}
    ${svgRect(w * 0.1, h * 0.1, w * 0.8, h * 0.4, '#ffffff', '#475569', 2)}
    ${svgRect(w * 0.2, h * 0.2, w * 0.2, h * 0.1, '#1e293b')}
    ${svgRect(w * 0.6, h * 0.2, w * 0.2, h * 0.1, '#1e293b')}
    ${svgRect(w * 0.4, h * 0.35, w * 0.2, h * 0.08, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Área Comum de Edifício', '#334155', 24)}
  `,

  sala_estar: (w, h) => `
    ${svgRect(0, h * 0.6, w, h * 0.4, '#94a3b8')}
    ${svgRect(w * 0.1, h * 0.2, w * 0.8, h * 0.4, '#f8fafc', '#475569', 2)}
    ${svgRect(w * 0.25, h * 0.35, w * 0.3, h * 0.08, '#374151')}
    ${svgRect(w * 0.45, h * 0.3, w * 0.15, h * 0.06, '#374151')}
    ${svgRect(w * 0.4, h * 0.2, w * 0.2, h * 0.06, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Sala de Estar', '#334155', 24)}
  `,
  sala_jantar: (w, h) => `
    ${svgRect(0, h * 0.6, w, h * 0.4, '#94a3b8')}
    ${svgRect(w * 0.1, h * 0.2, w * 0.8, h * 0.4, '#f8fafc', '#475569', 2)}
    ${svgRect(w * 0.35, h * 0.35, w * 0.3, h * 0.06, '#374151')}
    ${svgRect(w * 0.4, h * 0.28, w * 0.2, h * 0.04, '#1e293b')}
    ${svgCircle(w * 0.37, h * 0.33, 8, '#1e293b')}
    ${svgCircle(w * 0.43, h * 0.33, 8, '#1e293b')}
    ${svgCircle(w * 0.57, h * 0.33, 8, '#1e293b')}
    ${svgCircle(w * 0.63, h * 0.33, 8, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Sala de Jantar', '#334155', 24)}
  `,
  cozinha_planejada: (w, h) => `
    ${svgRect(0, h * 0.55, w, h * 0.45, '#94a3b8')}
    ${svgRect(w * 0.1, h * 0.15, w * 0.8, h * 0.4, '#f8fafc', '#475569', 2)}
    ${svgRect(w * 0.15, h * 0.2, w * 0.7, h * 0.06, '#374151')}
    ${svgRect(w * 0.2, h * 0.3, w * 0.3, h * 0.06, '#1e293b')}
    ${svgRect(w * 0.6, h * 0.3, w * 0.2, h * 0.06, '#1e293b')}
    ${svgRect(w * 0.4, h * 0.4, w * 0.2, h * 0.06, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Cozinha Planejada', '#334155', 24)}
  `,
  cozinha_simples: (w, h) => `
    ${svgRect(0, h * 0.6, w, h * 0.4, '#94a3b8')}
    ${svgRect(w * 0.15, h * 0.25, w * 0.7, h * 0.3, '#f8fafc', '#6b7280', 2)}
    ${svgRect(w * 0.2, h * 0.32, w * 0.25, h * 0.08, '#374151')}
    ${svgRect(w * 0.55, h * 0.32, w * 0.25, h * 0.08, '#374151')}
    ${svgRect(w * 0.35, h * 0.45, w * 0.3, h * 0.06, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Cozinha Simples', '#334155', 24)}
  `,
  quarto_casal: (w, h) => `
    ${svgRect(0, h * 0.6, w, h * 0.4, '#94a3b8')}
    ${svgRect(w * 0.1, h * 0.2, w * 0.8, h * 0.4, '#f8fafc', '#475569', 2)}
    ${svgRect(w * 0.25, h * 0.35, w * 0.5, h * 0.12, '#374151')}
    ${svgRect(w * 0.6, h * 0.25, w * 0.25, h * 0.08, '#1e293b')}
    ${svgRect(w * 0.15, h * 0.35, w * 0.1, h * 0.06, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Quarto de Casal', '#334155', 24)}
  `,
  quarto_solteiro: (w, h) => `
    ${svgRect(0, h * 0.6, w, h * 0.4, '#94a3b8')}
    ${svgRect(w * 0.15, h * 0.25, w * 0.7, h * 0.35, '#f8fafc', '#475569', 2)}
    ${svgRect(w * 0.3, h * 0.38, w * 0.4, h * 0.1, '#374151')}
    ${svgRect(w * 0.7, h * 0.3, w * 0.15, h * 0.06, '#1e293b')}
    ${svgRect(w * 0.2, h * 0.4, w * 0.1, h * 0.06, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Quarto de Solteiro', '#334155', 24)}
  `,
  banheiro_social: (w, h) => `
    ${svgRect(0, h * 0.55, w, h * 0.45, '#94a3b8')}
    ${svgRect(w * 0.15, h * 0.2, w * 0.7, h * 0.35, '#f8fafc', '#475569', 2)}
    ${svgRect(w * 0.25, h * 0.3, w * 0.15, h * 0.1, '#374151')}
    ${svgRect(w * 0.6, h * 0.3, w * 0.15, h * 0.1, '#1e293b')}
    ${svgRect(w * 0.35, h * 0.25, w * 0.3, h * 0.05, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Banheiro Social', '#334155', 24)}
  `,
  banheiro_suite: (w, h) => `
    ${svgRect(0, h * 0.6, w, h * 0.4, '#94a3b8')}
    ${svgRect(w * 0.15, h * 0.2, w * 0.7, h * 0.4, '#f8fafc', '#475569', 2)}
    ${svgRect(w * 0.3, h * 0.3, w * 0.2, h * 0.12, '#374151')}
    ${svgRect(w * 0.55, h * 0.3, w * 0.15, h * 0.1, '#1e293b')}
    ${svgRect(w * 0.35, h * 0.2, w * 0.3, h * 0.06, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Banheiro de Suíte', '#334155', 24)}
  `,
  area_servico: (w, h) => `
    ${svgRect(0, h * 0.6, w, h * 0.4, '#94a3b8')}
    ${svgRect(w * 0.1, h * 0.25, w * 0.8, h * 0.35, '#f8fafc', '#6b7280', 2)}
    ${svgRect(w * 0.2, h * 0.35, w * 0.15, h * 0.1, '#1e293b')}
    ${svgRect(w * 0.45, h * 0.35, w * 0.2, h * 0.06, '#374151')}
    ${svgRect(w * 0.65, h * 0.25, w * 0.15, h * 0.1, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Área de Serviço', '#334155', 24)}
  `,
  escritorio_corporativo: (w, h) => `
    ${svgRect(0, h * 0.55, w, h * 0.45, '#94a3b8')}
    ${svgRect(w * 0.1, h * 0.15, w * 0.8, h * 0.4, '#f8fafc', '#475569', 2)}
    ${svgRect(w * 0.2, h * 0.25, w * 0.25, h * 0.12, '#374151')}
    ${svgRect(w * 0.55, h * 0.25, w * 0.25, h * 0.12, '#374151')}
    ${svgRect(w * 0.35, h * 0.45, w * 0.3, h * 0.05, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Escritório Corporativo', '#334155', 24)}
  `,

  piso_ceramico: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(0, 0, w * 0.5, h * 0.5, '#e2e8f0')}
    ${svgRect(w * 0.5, 0, w * 0.5, h * 0.5, '#e2e8f0')}
    ${svgRect(0, h * 0.5, w * 0.5, h * 0.5, '#e2e8f0')}
    ${svgRect(w * 0.5, h * 0.5, w * 0.5, h * 0.5, '#e2e8f0')}
    ${svgLine(w * 0.5, 0, w * 0.5, h, '#94a3b8', 2)}
    ${svgLine(0, h * 0.5, w, h * 0.5, '#94a3b8', 2)}
    ${svgText(w / 2, h / 2, 'Piso Cerâmico', '#334155', 20)}
  `,
  piso_portland: (w, h) => `
    ${svgRect(0, 0, w, h, '#cbd5e1')}
    ${svgRect(0, 0, w * 0.33, h, '#94a3b8')}
    ${svgRect(w * 0.33, 0, w * 0.34, h, '#cbd5e1')}
    ${svgRect(w * 0.67, 0, w * 0.33, h, '#94a3b8')}
    ${svgLine(w * 0.33, 0, w * 0.33, h, '#64748b', 2)}
    ${svgLine(w * 0.67, 0, w * 0.67, h, '#64748b', 2)}
    ${svgText(w / 2, h / 2, 'Piso de Concreto Polido', '#1e293b', 20)}
  `,
  parede_alvenaria: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.05, h * 0.1, w * 0.9, h * 0.8, '#e2e8f0', '#94a3b8', 1)}
    ${svgText(w / 2, h / 2, 'Parede de Alvenaria', '#334155', 20)}
  `,
  parede_tijolo_apparente: (w, h) => `
    ${svgRect(0, 0, w, h, '#b45309')}
    ${svgRect(w * 0.05, h * 0.05, w * 0.2, h * 0.15, '#92400e', '#78350f', 1)}
    ${svgRect(w * 0.25, h * 0.05, w * 0.2, h * 0.15, '#92400e', '#78350f', 1)}
    ${svgRect(w * 0.45, h * 0.05, w * 0.2, h * 0.15, '#92400e', '#78350f', 1)}
    ${svgRect(w * 0.65, h * 0.05, w * 0.2, h * 0.15, '#92400e', '#78350f', 1)}
    ${svgRect(w * 0.05, h * 0.25, w * 0.2, h * 0.15, '#92400e', '#78350f', 1)}
    ${svgRect(w * 0.25, h * 0.25, w * 0.2, h * 0.15, '#92400e', '#78350f', 1)}
    ${svgRect(w * 0.45, h * 0.25, w * 0.2, h * 0.15, '#92400e', '#78350f', 1)}
    ${svgRect(w * 0.65, h * 0.25, w * 0.2, h * 0.15, '#92400e', '#78350f', 1)}
    ${svgText(w / 2, h / 2, 'Parede de Tijolo Apparente', '#fef3c7', 20)}
  `,
  forro_gesso: (w, h) => `
    ${svgRect(0, 0, w, h * 0.6, '#f8fafc')}
    ${svgRect(w * 0.1, h * 0.1, w * 0.8, h * 0.4, '#ffffff', '#94a3b8', 2)}
    ${svgCircle(w * 0.3, h * 0.25, 10, '#f1f5f9')}
    ${svgCircle(w * 0.5, h * 0.25, 10, '#f1f5f9')}
    ${svgCircle(w * 0.7, h * 0.25, 10, '#f1f5f9')}
    ${svgLine(w * 0.3, h * 0.35, w * 0.3, h * 0.6, '#374151', 1)}
    ${svgLine(w * 0.5, h * 0.35, w * 0.5, h * 0.6, '#374151', 1)}
    ${svgLine(w * 0.7, h * 0.35, w * 0.7, h * 0.6, '#374151', 1)}
    ${svgText(w / 2, h / 2, 'Forro de Gesso', '#334155', 20)}
  `,
  telhado_telhas_ceramica: (w, h) => `
    ${svgRect(0, h * 0.5, w, h * 0.5, '#6b7280')}
    ${svgPolygon([[0, h * 0.5], [w / 2, h * 0.1], [w, h * 0.5]], '#dc2626', '#b91c1c')}
    ${svgLine(w * 0.2, h * 0.3, w * 0.2, h * 0.5, '#b91c1c', 1)}
    ${svgLine(w * 0.4, h * 0.3, w * 0.4, h * 0.5, '#b91c1c', 1)}
    ${svgLine(w * 0.6, h * 0.3, w * 0.6, h * 0.5, '#b91c1c', 1)}
    ${svgLine(w * 0.8, h * 0.3, w * 0.8, h * 0.5, '#b91c1c', 1)}
    ${svgRect(w * 0.45, h * 0.12, w * 0.1, h * 0.06, '#374151')}
    ${svgText(w / 2, h / 2, 'Telhado de Telhas Cerâmicas', '#fef3c7', 20)}
  `,
  esquadria_porta_madeira: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.35, h * 0.15, w * 0.3, h * 0.7, '#92400e', '#78350f', 2)}
    ${svgRect(w * 0.37, h * 0.2, w * 0.26, h * 0.6, '#78350f', '#451a03', 1)}
    ${svgRect(w * 0.62, h * 0.45, w * 0.04, h * 0.1, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Porta de Madeira', '#fef3c7', 20)}
  `,
  janela_alumio_vidro: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.2, h * 0.15, w * 0.6, h * 0.7, '#374151', '#1e293b', 3)}
    ${svgRect(w * 0.22, h * 0.17, w * 0.56, h * 0.66, '#bfdbfe')}
    ${svgLine(w * 0.22, h * 0.42, w * 0.78, h * 0.42, '#374151', 2)}
    ${svgLine(w * 0.5, h * 0.17, w * 0.5, h * 0.83, '#374151', 2)}
    ${svgText(w / 2, h / 2, 'Janela de Alumínio com Vidro', '#1e293b', 16)}
  `,
  instalacao_eletrica: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.25, h * 0.2, w * 0.5, h * 0.4, '#1e293b', '#374151', 2)}
    ${svgRect(w * 0.3, h * 0.25, w * 0.1, h * 0.1, '#f59e0b')}
    ${svgRect(w * 0.45, h * 0.25, w * 0.1, h * 0.1, '#f59e0b')}
    ${svgRect(w * 0.6, h * 0.25, w * 0.1, h * 0.1, '#f59e0b')}
    ${svgText(w / 2, h / 2, 'Instalação Elétrica', '#f8fafc', 20)}
  `,
  revestimento_parede_azulejo: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.05, h * 0.05, w * 0.2, h * 0.15, '#ffffff', '#94a3b8', 1)}
    ${svgRect(w * 0.25, h * 0.05, w * 0.2, h * 0.15, '#ffffff', '#94a3b8', 1)}
    ${svgRect(w * 0.45, h * 0.05, w * 0.2, h * 0.15, '#ffffff', '#94a3b8', 1)}
    ${svgRect(w * 0.65, h * 0.05, w * 0.2, h * 0.15, '#ffffff', '#94a3b8', 1)}
    ${svgRect(w * 0.05, h * 0.25, w * 0.2, h * 0.15, '#ffffff', '#94a3b8', 1)}
    ${svgRect(w * 0.25, h * 0.25, w * 0.2, h * 0.15, '#ffffff', '#94a3b8', 1)}
    ${svgRect(w * 0.45, h * 0.25, w * 0.2, h * 0.15, '#ffffff', '#94a3b8', 1)}
    ${svgRect(w * 0.65, h * 0.25, w * 0.2, h * 0.15, '#ffffff', '#94a3b8', 1)}
    ${svgText(w / 2, h / 2, 'Revestimento de Parede com Azulejo', '#334155', 18)}
  `,

  fissura_parede_estrutural: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.05, h * 0.1, w * 0.9, h * 0.8, '#e2e8f0', '#94a3b8', 1)}
    ${svgLine(w * 0.3, h * 0.4, w * 0.35, h * 0.55, '#dc2626', 3)}
    ${svgLine(w * 0.35, h * 0.55, w * 0.4, h * 0.45, '#dc2626', 3)}
    ${svgLine(w * 0.4, h * 0.45, w * 0.45, h * 0.6, '#dc2626', 3)}
    ${svgText(w / 2, h / 2, 'Fissura em Parede', '#334155', 20)}
  `,
  trinca_esquina_parede: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.05, h * 0.1, w * 0.9, h * 0.8, '#e2e8f0', '#94a3b8', 1)}
    ${svgLine(w * 0.15, h * 0.3, w * 0.25, h * 0.5, '#dc2626', 3)}
    ${svgLine(w * 0.25, h * 0.5, w * 0.35, h * 0.35, '#dc2626', 3)}
    ${svgLine(w * 0.35, h * 0.35, w * 0.45, h * 0.55, '#dc2626', 3)}
    ${svgText(w / 2, h / 2, 'Trinca na Esquina da Parede', '#334155', 18)}
  `,
  infiltracao_parede_banheiro: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.05, h * 0.1, w * 0.9, h * 0.8, '#e2e8f0', '#94a3b8', 1)}
    ${svgCircle(w * 0.4, h * 0.45, 60, 'rgba(59, 130, 246, 0.25)')}
    ${svgCircle(w * 0.4, h * 0.45, 40, 'rgba(59, 130, 246, 0.15)')}
    ${svgText(w / 2, h / 2, 'Infiltração em Parede', '#334155', 20)}
  `,
  umidade_parede_externa: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.05, h * 0.1, w * 0.9, h * 0.8, '#e2e8f0', '#94a3b8', 1)}
    ${svgRect(w * 0.3, h * 0.35, w * 0.4, h * 0.25, 'rgba(148, 163, 184, 0.3)')}
    ${svgRect(w * 0.35, h * 0.4, w * 0.3, h * 0.2, 'rgba(148, 163, 184, 0.5)')}
    ${svgText(w / 2, h / 2, 'Umidade em Parede Externa', '#334155', 20)}
  `,
  descascamento_pintura: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.05, h * 0.1, w * 0.9, h * 0.8, '#3b82f6', '#1e40af', 1)}
    ${svgRect(w * 0.2, h * 0.2, w * 0.4, h * 0.3, '#f8fafc')}
    ${svgRect(w * 0.25, h * 0.25, w * 0.1, h * 0.1, '#f8fafc')}
    ${svgRect(w * 0.45, h * 0.35, w * 0.1, h * 0.1, '#f8fafc')}
    ${svgText(w / 2, h / 2, 'Descascamento de Pintura', '#334155', 20)}
  `,
  corrosao_grade_metalica: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.2, h * 0.3, w * 0.6, h * 0.4, '#475569', '#1e293b', 2)}
    ${svgRect(w * 0.22, h * 0.32, w * 0.05, h * 0.36, '#b91c1c')}
    ${svgRect(w * 0.73, h * 0.32, w * 0.05, h * 0.36, '#b91c1c')}
    ${svgLine(w * 0.22, h * 0.32, w * 0.78, h * 0.32, '#b91c1c', 1)}
    ${svgLine(w * 0.22, h * 0.68, w * 0.78, h * 0.68, '#b91c1c', 1)}
    ${svgText(w / 2, h / 2, 'Corrosão em Grade Metálica', '#fef3c7', 18)}
  `,
  esquadria_danificada: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.3, h * 0.2, w * 0.4, h * 0.6, '#92400e', '#78350f', 2)}
    ${svgLine(w * 0.35, h * 0.3, w * 0.65, h * 0.5, '#dc2626', 3)}
    ${svgLine(w * 0.65, h * 0.3, w * 0.35, h * 0.5, '#dc2626', 3)}
    ${svgRect(w * 0.62, h * 0.45, w * 0.04, h * 0.1, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Esquadria Danificada', '#fef3c7', 18)}
  `,
  problema_cobertura_telhado: (w, h) => `
    ${svgRect(0, h * 0.5, w, h * 0.5, '#6b7280')}
    ${svgPolygon([[0, h * 0.5], [w / 2, h * 0.1], [w, h * 0.5]], '#dc2626', '#b91c1c')}
    ${svgRect(w * 0.4, h * 0.2, w * 0.08, h * 0.1, '#f8fafc')}
    ${svgLine(w * 0.44, h * 0.25, w * 0.44, h * 0.3, '#dc2626', 3)}
    ${svgText(w / 2, h / 2, 'Problema de Cobertura - Telhado', '#fef3c7', 18)}
  `,
  desgaste_acabamento_piso: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.05, h * 0.05, w * 0.9, h * 0.9, '#e2e8f0')}
    ${svgRect(w * 0.2, h * 0.2, w * 0.4, h * 0.4, '#94a3b8')}
    ${svgRect(w * 0.25, h * 0.25, w * 0.1, h * 0.1, '#cbd5e1')}
    ${svgRect(w * 0.45, h * 0.45, w * 0.1, h * 0.1, '#cbd5e1')}
    ${svgText(w / 2, h / 2, 'Desgaste de Acabamento no Piso', '#334155', 18)}
  `,
  deterioracao_elemento_construtivo: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.1, h * 0.1, w * 0.8, h * 0.8, '#94a3b8', '#64748b', 2)}
    ${svgRect(w * 0.2, h * 0.2, w * 0.3, h * 0.3, '#64748b', '#475569', 1)}
    ${svgRect(w * 0.5, h * 0.5, w * 0.2, h * 0.2, '#475569', '#334155', 1)}
    ${svgLine(w * 0.25, h * 0.3, w * 0.45, h * 0.5, '#dc2626', 3)}
    ${svgText(w / 2, h / 2, 'Deterioração de Elemento Construtivo', '#334155', 18)}
  `,

  foto_geral_fachada: (w, h) => `
    ${svgRect(0, h * 0.55, w, h * 0.45, '#64748b')}
    ${svgRect(w * 0.1, h * 0.15, w * 0.8, h * 0.4, '#f8fafc', '#475569', 2)}
    ${svgRect(w * 0.4, h * 0.25, w * 0.2, h * 0.1, '#1e293b')}
    ${svgRect(w * 0.3, h * 0.2, w * 0.1, h * 0.08, '#1e293b')}
    ${svgRect(w * 0.6, h * 0.2, w * 0.1, h * 0.08, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Fotografia Geral - Fachada', '#334155', 24)}
  `,
  foto_geral_interno: (w, h) => `
    ${svgRect(0, h * 0.6, w, h * 0.4, '#94a3b8')}
    ${svgRect(w * 0.1, h * 0.2, w * 0.8, h * 0.4, '#f8fafc', '#475569', 2)}
    ${svgRect(w * 0.3, h * 0.35, w * 0.4, h * 0.1, '#374151')}
    ${svgRect(w * 0.2, h * 0.25, w * 0.15, h * 0.06, '#1e293b')}
    ${svgRect(w * 0.65, h * 0.25, w * 0.15, h * 0.06, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Fotografia Geral - Ambiente Interno', '#334155', 20)}
  `,
  foto_detalhe_piso: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(0, 0, w * 0.5, h * 0.5, '#e2e8f0')}
    ${svgRect(w * 0.5, 0, w * 0.5, h * 0.5, '#e2e8f0')}
    ${svgRect(0, h * 0.5, w * 0.5, h * 0.5, '#e2e8f0')}
    ${svgRect(w * 0.5, h * 0.5, w * 0.5, h * 0.5, '#e2e8f0')}
    ${svgLine(w * 0.5, 0, w * 0.5, h, '#94a3b8', 2)}
    ${svgLine(0, h * 0.5, w, h * 0.5, '#94a3b8', 2)}
    ${svgText(w / 2, h / 2, 'Fotografia de Detalhe - Piso', '#334155', 20)}
  `,
  foto_detalhe_esquadria: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.3, h * 0.2, w * 0.4, h * 0.6, '#92400e', '#78350f', 2)}
    ${svgRect(w * 0.32, h * 0.25, w * 0.36, h * 0.5, '#78350f', '#451a03', 1)}
    ${svgRect(w * 0.62, h * 0.45, w * 0.04, h * 0.1, '#1e293b')}
    ${svgText(w / 2, h / 2, 'Fotografia de Detalhe - Esquadria', '#fef3c7', 18)}
  `,
  foto_detalhe_instalacao: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.25, h * 0.2, w * 0.5, h * 0.4, '#1e293b', '#374151', 2)}
    ${svgRect(w * 0.35, h * 0.3, w * 0.08, h * 0.08, '#f59e0b')}
    ${svgRect(w * 0.57, h * 0.3, w * 0.08, h * 0.08, '#f59e0b')}
    ${svgText(w / 2, h / 2, 'Fotografia de Detalhe - Instalação', '#f8fafc', 18)}
  `,
  identificacao_ambiente_sala: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.2, h * 0.3, w * 0.6, h * 0.4, '#ffffff', '#475569', 2)}
    ${svgText(w / 2, h / 2 - 10, 'SALA DE ESTAR', '#1e293b', 16, 'middle')}
    ${svgText(w / 2, h / 2 + 10, 'Ambiente 01', '#64748b', 14, 'middle')}
    ${svgText(w / 2, h / 2 + 30, 'Identificação de Ambiente', '#334155', 18)}
  `,
  identificacao_ambiente_cozinha: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.2, h * 0.3, w * 0.6, h * 0.4, '#ffffff', '#475569', 2)}
    ${svgText(w / 2, h / 2 - 10, 'COZINHA', '#1e293b', 16, 'middle')}
    ${svgText(w / 2, h / 2 + 10, 'Ambiente 02', '#64748b', 14, 'middle')}
    ${svgText(w / 2, h / 2 + 30, 'Identificação de Ambiente', '#334155', 18)}
  `,
  condicao_conservacao_bom: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.05, h * 0.1, w * 0.9, h * 0.8, '#e2e8f0', '#94a3b8', 1)}
    ${svgRect(w * 0.4, h * 0.35, w * 0.2, h * 0.1, '#10b981')}
    ${svgText(w / 2, h / 2, 'Condição de Conservação - Bom', '#334155', 20)}
  `,
  situacao_atencao_patologia: (w, h) => `
    ${svgRect(0, 0, w, h, '#f8fafc')}
    ${svgRect(w * 0.05, h * 0.1, w * 0.9, h * 0.8, '#e2e8f0', '#94a3b8', 1)}
    ${svgLine(w * 0.3, h * 0.4, w * 0.35, h * 0.55, '#dc2626', 3)}
    ${svgLine(w * 0.35, h * 0.55, w * 0.4, h * 0.45, '#dc2626', 3)}
    ${svgText(w / 2, h / 2, 'Situação que Exige Atenção', '#334155', 18)}
  `,
};

// Gerar arquivos SVG
let count = 0;
for (const img of IMAGES) {
  const sceneFn = scenes[img.slug];
  const content = typeof sceneFn === 'function' ? sceneFn(img.w, img.h) : String(sceneFn);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${img.w}" height="${img.h}" viewBox="0 0 ${img.w} ${img.h}">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" style="stop-color:#ffffff;stop-opacity:1" />
        <stop offset="100%" style="stop-color:#cbd5e1;stop-opacity:1" />
      </linearGradient>
    </defs>
    ${content}
    <rect x="0" y="${img.h - 40}" width="${img.w}" height="40" fill="rgba(0,0,0,0.08)" />
    <text x="${img.w / 2}" y="${img.h - 12}" fill="#64748b" font-size="11" font-family="Arial, sans-serif" text-anchor="middle">Laudo Facil V2 - Imagem ilustrativa sintética</text>
  </svg>`;
  const fileName = `${img.slug}.svg`;
  fs.writeFileSync(path.join(ASSETS_DIR, fileName), svg);
  count++;
}

// Gerar arquivo de metadados TypeScript
const lines = [];
lines.push('// Gerado automaticamente por scripts/generateCatalogImages.mjs');
lines.push('// Imagens sintéticas e ilustrativas — não são fotografias de terceiros.');
lines.push('// Nao apresentar como diagnostico real de nenhum imóvel.');
lines.push('');
lines.push('import type { ImageCatalogItem } from "../types/domain";');
lines.push('');
lines.push('export const IMAGE_CATALOG: ImageCatalogItem[] = [');
for (const img of IMAGES) {
  const storagePath = `demo/catalogo_imagens/${img.category}/${img.slug}.svg`;
  const thumbnailPath = `demo/catalogo_imagens/thumbs/${img.slug}_thumb.svg`;
  lines.push(`  {`);
  lines.push(`    id: 'img_${img.slug}',`);
  lines.push(`    title: ${JSON.stringify(img.title)},`);
  lines.push(`    category: ${JSON.stringify(img.category)},`);
  lines.push(`    subcategory: ${JSON.stringify(img.subcategory)},`);
  lines.push(`    description: ${JSON.stringify(img.description)},`);
  lines.push(`    propertyType: ${JSON.stringify(img.propertyType)},`);
  lines.push(`    environment: ${JSON.stringify(img.environment)},`);
  lines.push(`    constructionElement: ${JSON.stringify(img.constructionElement)},`);
  lines.push(`    condition: ${JSON.stringify(img.condition)},`);
  lines.push(`    tags: ${JSON.stringify(img.tags)},`);
  lines.push(`    storagePath: ${JSON.stringify(storagePath)},`);
  lines.push(`    thumbnailPath: ${JSON.stringify(thumbnailPath)},`);
  lines.push(`    mimeType: 'image/svg+xml',`);
  lines.push(`    width: ${img.w},`);
  lines.push(`    height: ${img.h},`);
  lines.push(`    source: 'Laudo Facil V2 - sintetico interno',`);
  lines.push(`    license: 'proprietaria_interna',`);
  lines.push(`    isDemo: true,`);
  lines.push(`    createdAt: '2026-12-22T00:00:00.000Z',`);
  lines.push(`  },`);
}
lines.push('];');
lines.push('');
lines.push('export const IMAGE_CATALOG_COUNT = IMAGE_CATALOG.length;');
lines.push('');
lines.push("export const IMAGE_CATALOG_BY_CATEGORY: Record<string, ImageCatalogItem[]> = {");
for (const [key] of Object.entries(CATS)) {
  const items = IMAGES.filter((i) => i.category === key);
  lines.push(`  ${JSON.stringify(key)}: IMAGE_CATALOG.filter((i) => i.category === ${JSON.stringify(key)}), // ${items.length} itens`);
}
lines.push('};');

fs.writeFileSync(DATA_FILE, lines.join('\n') + '\n');

console.log(`Gerado ${count} imagens SVG em ${ASSETS_DIR}`);
console.log(`Metadados gravados em ${DATA_FILE}`);
console.log(`Total de imagens: ${IMAGES.length}`);
console.log(`Distribuicao:`);
for (const [key, label] of Object.entries(CATS)) {
  const items = IMAGES.filter((i) => i.category === key);
  console.log(`  ${key} (${label}): ${items.length}`);
}