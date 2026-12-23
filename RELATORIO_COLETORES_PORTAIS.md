# MAPEAMENTO E RASPAGEM DOS CINCO PRINCIPAIS PORTAIS IMOBILIÁRIOS — Laudo Fácil v2

## Resumo executivo

Foram investigados os cinco portais imobiliários brasileiros (ZAP Imóveis, QuintoAndar, Chaves na Mão, Viva Real, Imovelweb), na ordem definida, com abrangência nacional (não limitada a Porto Alegre/RS). Para cada portal foram testadas buscas por UF/cidade em diferentes regiões (Sudeste, Nordeste, Norte, Centro-Oeste, Sul), abertura de anúncios individuais reais, inspeção de DOM/JSON-LD/metadados Open Graph, extração de galeria de imagens (incluindo lazy loading) e identificação de bloqueios de acesso.

Foram implementados conectores independentes por portal, normalização para um modelo de dados unificado, deduplicação, tratamento de erros/timeouts e registro de URL, origem e data/hora da coleta. Dois portais estão operacionais (QuintoAndar, Chaves na Mão); três estão bloqueados por Cloudflare sem autorização (ZAP Imóveis, Viva Real, Imovelweb — este último apenas na listagem de busca).

## Tabela de conclusão por portal

| Portal | Pesquisa funcional | Página individual mapeada | Campos encontrados | Imagens | Cobertura nacional | Coletor implementado |
|---|---|---|---|---|---|---|
| ZAP Imóveis | Não (403 Cloudflare) | Não (403 Cloudflare) | — | Não | Sim (categoria detectada na homepage) | Sim (registra limitação) |
| QuintoAndar | Sim (SP, Salvador, Curitiba, BH) | Sim (JSON-LD RealEstateListing) | Sim (preço, área, quartos, banheiros, endereço, coordenadas, comodidades) | Sim (JSON-LD + og:image + DOM lazy) | Sim (SP/BA/PR/MG testados) | Sim |
| Chaves na Mão | Parcial (Salvador, Curitiba 200; SP 404) | Sim (WebPage + RealEstateListing + corpo) | Sim (preço, área, quartos, banheiros, vagas, bairro, datas) | Sim (og:image + imn/ CDN lazy) | Sim (BA/PR testados; SP path a confirmar) | Sim |
| Viva Real | Não (403/404 Cloudflare) | Não (403 Cloudflare) | — | Não | Sim (categoria detectada na homepage) | Sim (registra limitação) |
| Imovelweb | Sim (listagem de busca SP) | Não (individual 403 Cloudflare) | Parcial (da busca: preço, área, quartos, banheiros, vagas) | Não (individual bloqueado) | Sim (pattern de URL por UF/cidade) | Sim (busca apenas) |

## URLs de anúncios utilizados nos testes (reais)

### QuintoAndar (venda)
- São Paulo/SP: https://www.quintoandar.com.br/imovel/894399000/comprar/apartamento-2-quartos-vila-independencia-sao-paulo
- Salvador/BA: https://www.quintoandar.com.br/classificado/155110692/comprar
- Curitiba/PR: https://www.quintoandar.com.br/imovel/895845065/comprar/apartamento-3-quartos-orleans-curitiba

### Chaves na Mão (venda)
- Salvador/BA: https://www.chavesnamao.com.br/lancamento/perfeito-para-investir-ou-morar-ocean-jardim-brasil-barra-studios-com-varanda-e-1-quarto-com-garagem-ao-lado-do-shopping-barra/id-38874541/
- Curitiba/PR: https://www.chavesnamao.com.br/lancamento/soul-boa-vista-rua-nossa-senhora-de-nazare-632-apartamentos-de-89-m-a-173-m-privativos-unidades-a-partir-de-r-833-534/id-49465410/

### Imovelweb (busca — individual bloqueado)
- https://www.imovelweb.com.br/apartamentos-venda-são-paulo-sp.html (listagem acessível, 35 cards individuais encontrados, páginas individuais 403 Cloudflare)

## Mapeamento de campos por portal

### QuintoAndar (via JSON-LD schema.org RealEstateListing + Open Graph)
- ID do anúncio: extraído da URL (\d{5,}) — ex. 894399000
- URL original: og:url / JSON-LD @id
- Título: JSON-LD name / og:title
- Tipo de anúncio: oferta (venda/aluguel pela URL /comprar ou /alugar)
- Data de publicação: não exposta no JSON-LD (disponível via Open Graph/datePublished se houver)
- Nome do anunciante: "Anunciado pelo QuintoAndar" (corpo)
- País: addressCountry (BR)
- Estado: addressRegion (SP/BA/PR)
- Cidade: addressLocality
- Bairro: parte do streetAddress / breadcrumb
- Logradouro: address.streetAddress
- Latitude/Longitude: about.geo.latitude/longitude
- Tipo de imóvel: Apartment (about @type)
- Área privativa: about.floorSize.value (m²)
- Quartos: about.numberOfRooms
- Banheiros: about.numberOfFullBathrooms
- Vagas: não no JSON-LD (corpo da página)
- Preço: offers.price (BRL)
- Preço/m²: calculado preço/área
- Descrição: JSON-LD description / og:description
- Imagens: JSON-LD image[] (xlg), og:image, DOM (swiper-lazy/data-src)
- Comodidades: about.amenityFeature[].name

### Chaves na Mão (WebPage + RealEstateListing + corpo da página)
- ID do anúncio: /id-\d+/ na URL — ex. 38874541, 49465410
- URL original: og:url / WebPage @id
- Título: og:title / WebPage name
- Data de publicação: datePublished / dateModified (WebPage JSON-LD)
- Estado/Cidade/Bairro: breadcrumb JSON-LD (BA > Salvador > Barra; PR > Curitiba > Boa Vista)
- Logradouro: corpo da página (ex. Rua Maceió, s/nr; Rua Nossa Senhora de Nazaré, 632)
- Preço: og:description / corpo (R$ 436.900; R$ 833.534)
- Área: corpo (18–34 m²; 89 m²)
- Quartos/Banheiros/Vagas: corpo da página
- Imagens: og:image (1200x0630), DOM imn/ CDN com lazy loading (progressiveLq/progressiveHq)
- Anunciante: corpo (ex. CEDRO HORTO, SOUL BOA VISTA)

### Imovelweb (listagem de busca apenas — individual bloqueado por Cloudflare)
- ID: extraído da URL do card (\d{7,})
- Preço/área/quartos/banheiros/vagas: extraídos do texto do card da busca

### ZAP Imóveis e Viva Real
- Bloqueados por Cloudflare (403 Attention Required) em todas as tentativas. Nenhum campo extraído. Conectores preparados para operar quando houver autorização/acesso.

## Estratégias de extração e seletores

Todos os conectores usam Playwright (Chromium headless) com user-agent e locale pt-BR, timeouts de navegação (60s) e estabilização (2s), tratamento de erro por portal sem abortar os outros, e cache de requisições.

- `extractJsonLd(html)`: parseia `<script type="application/ld+json">`, caminha @graph/mainEntity/about/offers.
- `extractOg(html)`: meta tags og:*.
- `extractImageUrls(html)`: img[src], img[data-src], img[data-original], srcset, links .jpg/.png/.webp.
- QuintoAndar: busca `/comprar|/alugar/imovel/{cidade}-{uf}-brasil/apartamento`; anúncios `/imovel/{id}/` ou `/classificado/{id}/`.
- Chaves na Mão: busca `/apartamentos-a-venda|para-alugar/{uf}-{cidade}/`; anúncios `/id-{id}/`.
- Imovelweb: busca `/apartamentos-venda|aluguel-{cidade}-{uf}.html`; cards `/propriedades/...-{id}.html`.

## Imagens — galeria completa (critério do adendo)

Cada anúncio coletado retorna um array `images[]` com: URL original, highResUrl, thumbnailUrl, posição, isMain, room, width/height, alt, caption, portal, listingUrl, collectedAtIso. Dedup por URL normalizada.

- QuintoAndar: 9–40 imagens por anúncio, incluindo lazy loading (`swiper-lazy`, `data-src`), resoluções 1366x1366, 1600x1200; imagens do JSON-LD (`img/xlg/`) e og:image.
- Chaves na Mão: 16–30 imagens por anúncio, CDN `imn/` com múltiplas resoluções (0640x0450, 0320x0225, 0128x0090) e lazy loading progressivo; og:image 1200x0630 como principal.
- Imovelweb/ZAP/Viva Real: não há galeria por anúncio acessível (individual bloqueado ou sem dados).

Exemplo (QuintoAndar, São Paulo):
- img principal: https://www.quintoandar.com.br/img/xlg/original894399000-92.65005369848245DSC0561.jpg (pos 0, isMain)
- total imagens: 9

## Dados estruturados encontrados (JSON-LD)

- QuintoAndar: `@type RealEstateListing` com `OfferForPurchase` (preço BRL), `Apartment` (quartos, banheiros, área), `PostalAddress` (endereço, cidade, UF, país BR), `GeoCoordinates` (lat/lon), `amenityFeature[]` (comodidades), `image[]` (galeria), `BreadcrumbList`.
- Chaves na Mão: `@type WebPage` (datePublished/dateModified, breadcrumb, primaryImageOfPage) + `@type RealEstateListing` (mainEntity por @id) + `Organization`.
- Imovelweb/ZAP/Viva Real: não acessíveis (Cloudflare).

## Modelo de dados unificado (implementado)

Estendido em `src/types/domain.ts` e `src/engine/marketResearchEngine.ts`:
- `MarketImage` (url, highResUrl, thumbnailUrl, position, isMain, room, width, height, format, sizeBytes, alt, caption, portal, listingUrl, collectedAtIso).
- `RawMarketListing.images?: MarketImage[]` e `MarketListingCandidate.images?: MarketImage[]`.
- `normalizeAndScoreCandidate` propaga `raw.images` para o candidato.
- Deduplicação existente por externalId, URL canônica e atributos compostos (endereço/bairro + tipo + área ±3% + preço ±2%).
- Preço anunciado nunca é confundido com preço de transação efetiva (`dataNature: 'anuncio'`).

## Integração com o Laudo Fácil

- `collectNationalPortalListings(criteria, options)` em `src/server/portalCollectors.ts`, integrado a `collectNationalMarketEvidence` em `src/server/nationalMarketCollectors.ts`.
- Provedores registrados em `listNationalMarketProviderStatuses` (`src/server/nationalMarketResearch.ts`): quintoandar, chavesnamao, imovelweb, zapimoveis, vivareal.
- Pesquisa por estado, cidade, bairro, distância geográfica (haversine), tipo, área, quartos, vagas, padrão e preço — via `MarketSearchCriteria` e `normalizeAndScoreCandidate` (comparabilityScore, distanceKm).
- Os dados ficam em banco estruturado (não no índice vetorial RAG); o RAG complementa documentos/normas.

## Limitações e dependências de autorização externa

1. ZAP Imóveis: bloqueado por Cloudflare (403) — coleta impossível sem autorização.
2. Viva Real: bloqueado por Cloudflare (403/404) — coleta impossível sem autorização.
3. Imovelweb: listagem de busca acessível; páginas individuais bloqueadas por Cloudflare — campos limitados à busca, sem galeria por anúncio.
4. Chaves na Mão: caminho de busca para São Paulo/SP retornou 404 (path a confirmar); outras cidades funcionam.
5. Preço anunciado ≠ preço de transação efetiva (registrado em `limitations` e `dataNature`).
6. Nenhum CAPTCHA, autenticação ou bloqueio foi contornado.

## O que foi efetivamente implementado, testado e funciona

- Conectores isolados por portal (QuintoAndar, Chaves na Mão, Imovelweb) + registros de limitação (ZAP, Viva Real).
- Modelo de dados unificado com galeria de imagens por anúncio.
- Normalização, dedup, scoring de comparabilidade, distância geográfica.
- Testes unitários (vitest): 143 passam (incluindo 5 novos em `src/__tests__/portalCollectors.test.ts`).
- Lint `tsc --noEmit`: sem erros nos arquivos novos/alterados (erros remanescentes são pré-existentes em `healthChecks.test.ts` e `server.ts`).
- Build `vite build`: sucesso.
- Coleta end-to-end real: QuintoAndar (SP, Salvador, Curitiba) e Chaves na Mão (Salvador, Curitiba) retornam anúncios com preço, área, quartos, banheiros, coordenadas e galeria de imagens.

## Pendentes

- Confirmar caminho de busca do Chaves na Mão para São Paulo/SP (404 atual).
- Obter autorização/acesso para ZAP Imóveis, Viva Real e páginas individuais do Imovelweb (atualmente bloqueados).
- Extrair `parkingSpaces` do JSON-LD do QuintoAndar (disponível via amenityFeature "Box", não como campo numérico direto).
- Persistência em banco estruturado (Firestore) — os coletores retornam os dados; a gravação depende do repositório de mercado já existente no projeto.

## Scripts de exploração (evidências técnicas)

- `scripts/explore_portals.mjs` — acesso às homepages (todos 200).
- `scripts/explore_deep.mjs` — padrões de URL de busca por portal.
- `scripts/explore_listings.mjs` / `explore_final.mjs` — busca por cidade e anúncios individuais.
- `scripts/e2e_collect.ts` — coleta end-to-end via `collectNationalPortalListings`.
- `scripts/explore_deep.json`, `explore_listings.json`, `explore_final.json` — saídas brutas da inspeção.
