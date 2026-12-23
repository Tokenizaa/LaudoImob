import { collectNationalPortalListings } from '../src/server/portalCollectors';
import type { MarketSearchCriteria } from '../src/types/domain';

const criteria: MarketSearchCriteria = {
  propertyCategory: 'urbano',
  propertyType: 'Apartamento',
  city: 'São Paulo',
  state: 'SP',
  neighborhood: '',
  radiusKm: 5,
  minSamples: 3,
  transactionFilter: 'todos',
  allowControlledRelaxation: false,
};

async function run() {
  console.log('=== COLETA END-TO-END: São Paulo/SP (Sudeste), venda ===');
  const r1 = await collectNationalPortalListings(criteria, { transacao: 'venda' });
  console.log('Listings coletados:', r1.listings.length);
  for (const p of r1.providers) {
    console.log(`  [${p.providerId}] ${p.name}: status=${p.status} count=${p.returnedCount}`);
    console.log(`       ${p.message}`);
  }
  for (const l of r1.listings.slice(0, 3)) {
    console.log(`  - ${l.sourceName} | ${l.title} | R$ ${l.totalPrice} | ${l.area}m² | ${l.city}/${l.state} | ${l.bedrooms}q ${l.bathrooms}b ${l.parkingSpaces}v | lat=${l.latitude} lon=${l.longitude} | imgs=${l.images?.length} | extId=${l.externalId} | url=${l.listingUrl}`);
    if (l.images?.length) {
      console.log(`      img principal: ${l.images[0].url} (isMain=${l.images[0].isMain}, pos=${l.images[0].position})`);
      console.log(`      total imagens: ${l.images.length}`);
    }
  }

  console.log('\n=== COLETA END-TO-END: Salvador/BA (Nordeste), venda ===');
  const r2 = await collectNationalPortalListings({ ...criteria, city: 'Salvador', state: 'BA' }, { transacao: 'venda' });
  console.log('Listings coletados:', r2.listings.length);
  for (const p of r2.providers) {
    console.log(`  [${p.providerId}] ${p.name}: status=${p.status} count=${p.returnedCount}`);
  }
  for (const l of r2.listings.slice(0, 2)) {
    console.log(`  - ${l.sourceName} | ${l.title} | R$ ${l.totalPrice} | ${l.area}m² | ${l.city}/${l.state} | imgs=${l.images?.length} | extId=${l.externalId}`);
  }

  console.log('\n=== COLETA END-TO-END: Belém/PA (Norte), venda ===');
  const r3 = await collectNationalPortalListings({ ...criteria, city: 'Belém', state: 'PA' }, { transacao: 'venda' });
  console.log('Listings coletados:', r3.listings.length);
  for (const p of r3.providers) {
    console.log(`  [${p.providerId}] ${p.name}: status=${p.status} count=${p.returnedCount}`);
  }

  console.log('\n=== FIM ===');
}

run().catch((e) => { console.error('ERRO:', e); process.exit(1); });
