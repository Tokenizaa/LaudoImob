# Fontes da pesquisa de mercado

## Princípio

A pesquisa de mercado não possui integrações privilegiadas por município. Não há adaptadores exclusivos para Porto Alegre, Recife ou qualquer outra cidade.

O sistema aceita qualquer município brasileiro, valida a localidade pelo IBGE e pesquisa catálogos públicos nacionais usando os dados do imóvel e da região. Fontes encontradas podem ser ofertas, transações, cadastros, estatísticas ou referências; a natureza de cada dado deve ser identificada antes de seu uso.

## Critérios de inclusão

1. Nenhum conjunto de dados é tratado como comparável apenas por aparecer em um catálogo.
2. Um comparável individual precisa apresentar preço ou valor identificável, área, localização e origem verificável.
3. Oferta e transação são classificadas separadamente.
4. Valores fiscais, cadastrais e estatísticos não são tratados automaticamente como preços negociados.
5. Registros sem dados suficientes não entram nos cálculos.
6. Toda amostra preserva fonte, URL, identificador, data e limitações.
7. A indisponibilidade de uma fonte não bloqueia a pesquisa em outras fontes.

## Descoberta de fontes

O catálogo nacional de dados abertos é consultado por meio de descoberta genérica. Não existe configuração, lista de recursos ou mapeamento de campos exclusivo para uma prefeitura.

Uma fonte municipal somente poderá ser incorporada quando houver um adaptador genérico reutilizável ou quando o mesmo padrão de integração puder ser aplicado de forma consistente às fontes equivalentes. Até lá, não haverá exceções municipais no código.

## Cobertura

Cobertura nacional significa aceitar pesquisas em qualquer município, não garantir que todos publiquem dados imobiliários individualizados. Quando não houver evidências suficientes, o sistema informa a limitação em vez de inventar amostras.
