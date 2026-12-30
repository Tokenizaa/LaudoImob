# Integração com o Portal Brasileiro de Dados Abertos

## Fonte oficial e contrato

- Portal: https://dados.gov.br
- OpenAPI publicado pelo próprio serviço: https://dados.gov.br/v3/api-docs
- Swagger UI: https://dados.gov.br/swagger-ui/index.html
- Base REST: https://dados.gov.br

A especificação OpenAPI atual declara autenticação por API key no cabeçalho
`chave-api-dados-abertos`. A chave do perfil Consumidor ou Gestor de Políticas de
Dados Abertos é obtida em Minha Conta no Portal.

## Configuração

Defina `DADOS_GOV_API_KEY` no ambiente do backend (Vercel e ambiente local).
Não use `VITE_` ou `NEXT_PUBLIC_`, não envie a chave ao navegador e não grave
o valor em tabelas, logs, commits ou respostas da API da plataforma.

## Rotas internas do LaudoImob

Todas as rotas abaixo exigem sessão autenticada e papel autorizado para pesquisa
de mercado. A chave externa nunca é enviada pelo cliente.

| Método | Rota | Operação oficial |
| --- | --- | --- |
| GET | `/api/integrations/dados-gov/status` | Estado da configuração, sem expor a chave |
| GET | `/api/integrations/dados-gov/datasets?query=ITBI&page=1` | Lista conjuntos públicos |
| GET | `/api/integrations/dados-gov/datasets/:id` | Detalha um conjunto e seus recursos |
| GET | `/api/integrations/dados-gov/datasets/:id/tags` | Lista tags do conjunto |
| GET | `/api/integrations/dados-gov/organizations?query=IBGE&page=1` | Lista organizações |
| GET | `/api/integrations/dados-gov/organizations/:id` | Detalha uma organização |
| GET | `/api/integrations/dados-gov/formats` | Lista formatos publicados |

A integração é somente leitura. Operações administrativas de criação, edição e
exclusão do catálogo não são expostas.

## Uso na pesquisa de mercado

A descoberta nacional usa a API REST documentada para localizar conjuntos por
termos como ITBI, IPTU, valor venal e município. Em seguida, consulta os detalhes
dos conjuntos selecionados e registra metadados, licença declarada e referências
aos recursos publicados.

**Um conjunto encontrado não é uma amostra de mercado.** Metadados de catálogo,
índices agregados, cadastros imobiliários, valores venais, anúncios e transações
são naturezas diferentes. Os recursos precisam ser baixados e inspecionados,
com dicionário de dados, cobertura, unidade, período, licença e semântica dos
campos verificados antes de qualquer incorporação ao banco de amostras ou ao
motor de cálculo. Nenhum metadado do catálogo é tratado automaticamente como
preço individual de transação.

## Códigos de erro relevantes

- `DADOS_GOV_API_KEY_MISSING`: segredo ausente no backend.
- `DADOS_GOV_AUTH_REJECTED`: Portal rejeitou a chave configurada.
- `DADOS_GOV_ACCESS_FORBIDDEN`: chave sem permissão para a operação.
- `DADOS_GOV_RATE_LIMITED`: limite temporário do Portal.
- `DADOS_GOV_TIMEOUT`: tempo limite excedido.
- `DADOS_GOV_INVALID_RESPONSE`: formato de resposta incompatível com o contrato esperado.
