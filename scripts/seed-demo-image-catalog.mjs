/**
 * Script idempotente de validação e geração de manifesto do acervo permanente
 * de imagens técnicas de demonstração (`src/data/demoImageManifest.json`).
 *
 * Uso: node scripts/seed-demo-image-catalog.mjs
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(ROOT, 'src', 'data', 'demoImageManifest.json');

const CATALOG_FILES = [
  { id: 'demo_img_fachada_residencial_01', file: 'src/assets/images/property_urban_demo_1797737135782.jpg', category: 'imoveis_caracterizacao' },
  { id: 'demo_img_sala_estar_01', file: 'src/assets/images/demo_living_room_1797948430761.jpg', category: 'ambientes_internos' },
  { id: 'demo_img_cozinha_01', file: 'src/assets/images/demo_kitchen_modern_1797948430932.jpg', category: 'ambientes_internos' },
  { id: 'demo_img_quarto_01', file: 'src/assets/images/demo_bedroom_clean_1797948431859.jpg', category: 'ambientes_internos' },
  { id: 'demo_img_banheiro_01', file: 'src/assets/images/demo_bathroom_tiled_1797948431132.jpg', category: 'ambientes_internos' },
  { id: 'demo_img_escritorio_comercial_01', file: 'src/assets/images/demo_commercial_office_1797948432074.jpg', category: 'ambientes_internos' },
  { id: 'demo_img_imovel_rural_01', file: 'src/assets/images/property_rural_demo_1797737137336.jpg', category: 'imoveis_caracterizacao' },
  { id: 'demo_img_fissura_verga_fachada_01', file: 'src/assets/images/inspection_facade_demo_1797737137078.jpg', category: 'patologias_manifestacoes' },
  { id: 'demo_img_fissura_umidade_rodape_01', file: 'src/assets/images/demo_pathology_crack_moisture_1797948432022.jpg', category: 'patologias_manifestacoes' },
  { id: 'demo_img_estudio_tecnico_01', file: 'src/assets/images/hero_engineering_studio_1797737137403.jpg', category: 'vistoria_evidencias' },
];

function readJpegDimensions(buf) {
  let i = 2;
  while (i < buf.length - 8) {
    const marker = buf.readUInt16BE(i);
    if (marker >= 0xffc0 && marker <= 0xffc3) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    const segLen = buf.readUInt16BE(i + 2);
    if (segLen < 2) break;
    i += 2 + segLen;
  }
  return { width: 0, height: 0 };
}

const existingManifest = fs.existsSync(MANIFEST_PATH)
  ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  : { items: {} };

const prevItems = existingManifest.items || {};
const nextItems = {};
const report = { found: 0, added: 0, updated: 0, rejected: 0, errors: [] };

for (const entry of CATALOG_FILES) {
  const fullPath = path.join(ROOT, entry.file);
  if (!fs.existsSync(fullPath)) {
    report.rejected += 1;
    report.errors.push(`Arquivo ausente: ${entry.file}`);
    continue;
  }
  const buf = fs.readFileSync(fullPath);
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
  if (!isJpeg) {
    report.rejected += 1;
    report.errors.push(`Cabeçalho JPEG inválido: ${entry.file}`);
    continue;
  }
  const { width, height } = readJpegDimensions(buf);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const record = {
    id: entry.id,
    file: entry.file,
    category: entry.category,
    mimeType: 'image/jpeg',
    width,
    height,
    bytes: buf.length,
    sha256,
    isDemo: true,
  };
  nextItems[entry.id] = record;

  const prev = prevItems[entry.id];
  if (!prev) {
    report.added += 1;
  } else if (prev.sha256 !== sha256 || prev.bytes !== buf.length || prev.file !== entry.file) {
    report.updated += 1;
  } else {
    report.found += 1;
  }
}

const changed = report.added > 0 || report.updated > 0 || !fs.existsSync(MANIFEST_PATH);
if (changed) {
  const payload = {
    schemaVersion: 1,
    isDemoCatalog: true,
    updatedAt: new Date().toISOString(),
    totalItems: Object.keys(nextItems).length,
    items: nextItems,
  };
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
}

console.log(
  JSON.stringify(
    {
      ...report,
      totalCatalog: Object.keys(nextItems).length,
      manifestWritten: changed,
      manifestPath: 'src/data/demoImageManifest.json',
    },
    null,
    2,
  ),
);

if (report.rejected > 0) {
  process.exit(1);
}
