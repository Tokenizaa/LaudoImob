# Módulo 6 — Auditoria técnica inicial

**Data:** 30/12/2026 · **Repositório:** Tokenizaa/LaudoImob · **Branch:** main  
**Commit auditado:** 7de081915ccf1b769dd4ad61bb3c4d0685e55771  
**Supabase:** feokrnmcqfgumlhqdaov  
**Produção:** dpl_A7W1TxtqoHypxsj63tVjH3eSdjR1 — READY — laudoimob.vercel.app

## Veredito

Existe um núcleo aproveitável: IBGE/CEP/geocodificação, descoberta de catálogos, coletores de ofertas, parser ITBI, normalização, deduplicação intraexecução, score, snapshot SHA-256 e tabelas para candidatos/observações/amostras. O Módulo 6, porém, não está concluído; a entrega 3.P permanece parcial.

## 1. Fluxo atual

A rota autenticada POST /api/market/auto-search valida organização, permissão properties.write e vínculo do imóvel; chama executeNationalMarketSearch; a orquestração passa por marketResearch.ts, nationalMarketCollectors.ts e portalCollectors.ts; a normalização está em marketResearchEngine.ts; o snapshot estruturado é produzido em nationalMarketResearch.ts. Depois, o navegador grava execução, candidatos e observações por autoResearchClient.ts/dataService.ts.

O chat chamava executeMarketSearch diretamente e não gerava o mesmo snapshot. A chamada foi alinhada ao wrapper nacional nesta primeira correção. A persistência compartilhada server-side ainda precisa ser implementada.

## 2. Estado real do Supabase

| Estrutura | Registros |
|---|---:|
| property_research_runs | 1 |
| property_research_candidates | 27 |
| property_research_candidate_observations | 0 |
| market_searches | 1 |
| market_candidates | 0 |
| market_samples | 0 |
| valuation_evidence_links | 0 |

Os 27 candidatos estão marcados como demonstração e pertencem a uma execução antiga de catálogo. Não provam coleta real operacional. Não há observações históricas nem amostras promovidas.

O caminho atual usa property_research_runs, property_research_candidates, property_research_candidate_observations e market_samples. market_searches e market_candidates não são o caminho ativo demonstrado; não criar estruturas paralelas.

RLS: candidatos/execuções têm SELECT por membro e escrita ligada a properties.write; observações permitem INSERT/SELECT e não UPDATE/DELETE; market_samples usa valuation.execute. O Storage atual é privado, mas não existe bucket dedicado a evidências de pesquisa. A gravação de candidato e observação ocorre em operações separadas do cliente, sem atomicidade.

## 3. Fontes verificadas e limites

- IBGE Localidades valida município/UF; não fornece preços individuais.
- ViaCEP/BrasilAPI enriquecem CEP/endereço.
- Nominatim/OSM geocodifica, mas precisa de User-Agent identificável, atribuição, cache e rate limit compartilhado.
- Dados.gov.br exige DADOS_GOV_API_KEY na integração oficial. O endpoint legado CKAN /api/3/action/package_search consultado respondeu HTTP 401. Metadados não são registros de transação.
- Chaves na Mão: endpoint público /.well-known/search observado com anúncios, URLs, preço e localização; robots permite esse caminho e declara search=yes/ai-input=yes/ai-train=no. Isso não comprova licença irrestrita de reutilização em escala. A área não identifica sempre privativa/útil/total.
- QuintoAndar: página individual pública observada com HTTP 200 e JSON-LD de preço, área, endereço, cidade/UF, coordenadas, quartos, banheiros e imagens. Vagas/mobiliado apareciam no texto. Tipo de área não explícito. Observação pontual, sem prova de cobertura nacional ou licença.
- Imovelweb: listagem pública observada. Página individual recuperada pela ferramenta externa usou proxy stealth; isso não prova acesso básico permitido pelo runtime. O coletor não deve usar stealth nem contornar Cloudflare; manter bloqueado sem bypass até comprovar acesso básico.

Página pública e robots.txt não substituem licença/termos de reutilização. Nenhum portal deve ser apresentado como autorizado em escala antes da revisão correspondente.

## 4. Gaps técnicos confirmados

| Fase | Estado/gap |
|---|---|
| 6.0 | Contratos versionados e mapa formal de legado/reuso incompletos |
| 6.1 | Não há catálogo persistente de fontes, licenças, campos, limites e cobertura |
| 6.2 | API autenticada de dados abertos, dicionários e camadas territoriais não homologados |
| 6.3 | Acesso permitido precisa ser demonstrado por fonte; proxy auto era incompatível com a regra de não bypass |
| 6.4 | Falta proveniência por campo, áreas simultâneas e política completa de geocodificação |
| 6.5 | Deduplicação intraexecução existe; republicação/histórico entre execuções precisam evoluir |
| 6.6 | Persistência no navegador, sem atomicidade; sem Storage/evidência privada integrada |
| 6.7 | Sem workspace de revisão, permissão específica, ator/data/justificativa e histórico imutável |
| 6.8 | source_candidate_id sem FK/gate de aprovação; area_type pode ser nulo |
| 6.9 | Sem fila durável, rate limit por host, retry controlado e telemetria |
| 6.10 | CI/fixtures não demonstram E2E autenticado de coleta, persistência, revisão, promoção e cálculo |

Outros riscos: validação SSRF bloqueia IPs literais, mas não verifica DNS privado; parser robots.txt nacional não respeita corretamente Allow/curingas/precedência; execução é síncrona e polling usa memória; snapshots não incluem versão de adaptador/extrator nem caminho de Storage; lista de provedores duplicava entradas; cobertura de ofertas e transações era descrita incorretamente; alguns motores alertavam sobre DEMO, mas ainda calculavam com elas.

## 5. Plano de conclusão

1. Fechar 6.0 e reconciliar histórico de migrations.
2. Criar catálogo persistente de fontes, licenças, cobertura, campos e limites.
3. Homologar IBGE, Dados.gov.br, CKAN e recursos municipais com dicionário/licença.
4. Remover stealth, implementar estados de bloqueio e parser robots comum.
5. Implementar proveniência por campo, áreas múltiplas, geocodificação e imagens conforme licença.
6. Deduplicar entre execuções e registrar republicações/decisões.
7. Persistir no backend por RPC transacional, snapshots append-only e Storage privado quando permitido.
8. Criar workspace de revisão com permissão market.review, ator, timestamp e justificativa.
9. Promover por RPC somente candidato aprovado, com área/natureza/proveniência válidas e vínculo ao trabalho.
10. Criar fila durável, retry, cache, rate limits, métricas e cobertura.
11. Homologar E2E autenticado, isolamento entre organizações, revisão, promoção, cálculo e reprodução.

**Critério final:** conectores no código, fixtures, quantidade de anúncios ou CI verde não concluem o módulo. Exige-se evidência autenticada e reproduzível de cada etapa, sem bypass e sem DEMO em avaliação real.
