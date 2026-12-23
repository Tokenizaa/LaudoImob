# Pesquisa Automatizada Nacional Gratuita, Cadastro Progressivo e Dossiê Inteligente

Este documento registra a arquitetura vigente do **BaseTécnica** para:

1. **Cadastro progressivo de imóveis em 5 etapas** (`PropertyOnboardingModal.tsx`).
2. **Dossiê técnico dinâmico e evolutivo com 12 seções** (`PropertyDossierView.tsx` + `src/engine/dossierIntelligence.ts`).
3. **Pesquisa imobiliária automática, gratuita e de abrangência nacional** (`src/server/geocodeService.ts`, `src/server/marketResearch.ts`, `src/lib/autoResearchClient.ts`, `PropertyMarketResearchSection.tsx`).

> **Princípio adotado:** nenhuma API comercial paga obrigatória (zero DataZAP+/Casafari), nenhuma raspagem (*scraping*) não autorizada, nenhuma evasão de anti-bot e nenhum anúncio fictício apresentado como dado real de mercado.

## 1. Fontes Públicas Gratuitas Integradas

| Fonte | Tipo / Natureza | Credenciais | Abrangência / Limitação Real |
|---|---|---|---|
| **ViaCEP** | Normalização de CEP | Nenhuma | Brasil inteiro (quando CEP é válido) |
| **BrasilAPI (CEP v2)** | Fallback de CEP + coordenadas | Nenhuma | Brasil inteiro (sujeito à disponibilidade do portal) |
| **IBGE Localidades** | Identificação territorial (`estatistica_agregada`) | Nenhuma | **Todos os 5.570 municípios brasileiros** (não fornece preços unitários) |
| **OpenStreetMap Nominatim** | Geocodificação por endereço | Nenhuma (requer `User-Agent`) | Brasil inteiro; precisão varia entre logradouro, bairro e município |
| **Portal Brasileiro de Dados Abertos (`dados.gov.br` CKAN)** | Descoberta dinâmica (`outra_referencia` / `cadastro_imobiliario` / `estatistica_agregada`) | Nenhuma | Nacional; depende de cada município/órgão publicar conjuntos abertos |
| **Catálogos CKAN Municipais (SP, Curitiba, Rio)** | Descoberta dinâmica (`cadastro_imobiliario` / `outra_referencia`) | Nenhuma | São Paulo/SP, Curitiba/PR e Rio de Janeiro/RJ; retorna metadados de datasets oficiais |
| **Dados Abertos Porto Alegre — ITBI (CKAN)** | Transação realizada (`transacao`) | Nenhuma (`ITBI_POA_RESOURCE_ID` opcional) | Transações públicas declaradas de **Porto Alegre/RS** |
| **Dados Abertos Recife — ITBI (CKAN)** | Transação realizada (`transacao`) | `ITBI_RECIFE_RESOURCE_ID` opcional | Transações públicas declaradas de **Recife/PE** (exige ID vigente) |

## 2. Separação Obrigatória das 5 Naturezas de Dado

O sistema nunca mistura registros de naturezas diferentes:

- `anuncio`: oferta individual (ex.: entrada manual/CSV futura).
- `transacao`: transmissão imobiliária realizada (ex.: ITBI público).
- `cadastro_imobiliario`: referência cadastral / IPTU / Planta Genérica de Valores.
- `estatistica_agregada`: índices, médias ou estatísticas oficiais.
- `outra_referencia`: metadados de conjuntos públicos descobertos em catálogos CKAN.

Apenas registros `anuncio` ou `transacao` com `totalPrice > 0` e `area > 0` podem ser incorporados diretamente como `MarketSample` em uma avaliação (`candidateToMarketSampleInput` recusa as demais naturezas explicitamente).

## 3. Fluxo de Pesquisa no Vercel

- Rotas autenticadas, com RBAC e *rate limiting*:
  - `POST /api/geocode/lookup`
  - `POST /api/market/auto-search`
- A pesquisa automática é executada dentro da própria requisição e retorna o resultado final. O cliente persiste a execução e os candidatos no Firestore após receber a resposta.
- Não existe fila de execução em memória nem endpoint de polling de novos trabalhos: esse padrão não é durável em funções serverless.
- A função Vercel `api/[...path].ts` encaminha as rotas `/api/*` para a aplicação Express. O servidor standalone continua disponível para desenvolvimento local.
- A função tem limite configurado de 60 segundos; chamadas a provedores externos possuem timeout próprio. Se uma pesquisa exceder o limite, ela falha explicitamente e pode ser repetida.

## 4. Extensões de Esquema (Compatíveis e Não Destrutivas)

- **`Property`**: novos campos opcionais (`purpose`, `defaultModality`, `requesterName`, `street`, `streetNumber`, `complement`, `locationReference`, `normalizedAddress`, `ibgeCode`, `geocodeSource`, `geocodePrecision`, `geocodedAt`, `usefulArea`, `ruralAreaHa`, `onboardingCompleted`, `onboardingStep`, `marketResearchStatus`, `marketResearchLastRunAt`, `marketResearchLastRunId`, `marketResearchFingerprint`, `marketResearchCount`, `marketResearchError`, `marketResearchCoverageNote`). Nenhuma migração destrutiva necessária.
- **Novas subcoleções sob `properties/{propertyId}`**:
  - `researchRuns/{runId}` (histórico e estado resumível das execuções).
  - `researchCandidates/{candidateId}` (referências públicas coletadas antes de vincular a um trabalho específico).
- Todas as regras em `firestore.rules` foram sincronizadas com isolamento estrito por organização e validação `hasOnly(...)`.

## 5. Limitações Conhecidas e Ambiente

- **Cobertura territorial × disponibilidade de transações**: todos os municípios brasileiros podem ser pesquisados e identificados pelo IBGE. Não há adaptadores ITBI municipais ativos. O CKAN nacional atualmente descobre metadados de conjuntos públicos; essa descoberta não equivale à extração de transações unitárias nem garante amostra de mercado. Registros só podem ser usados como comparáveis quando houver dados individualizados, origem rastreável, preço e área verificáveis.
- **Completude ≠ aprovação normativa**: o percentual exibido na Visão Geral mede apenas preenchimento informacional. A emissão agora executa `validateReportReadinessForEmission` no fluxo de interface e na função de persistência da versão; exige método, imóvel/localização/área, cálculo salvo, origens rastreáveis, ausência de amostras `[DEMO]` e ao menos 3 comparáveis independentes no método comparativo. Isso é uma trava mínima de produto, não certificação automática de conformidade integral com a NBR.
- **Validação técnica**: `npm run lint`, `npm test` e `npm run build` foram executados localmente com Node 22 e aprovados; o handler Express também foi carregado e testado com Node 26, retornando HTTP 200 em `/api/health`. A verificação de rota no deploy Vercel permanece obrigatória após cada alteração.
- A publicação do frontend e da função API é gerenciada pelo projeto Vercel conectado ao repositório.

