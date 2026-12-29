# Módulo 4 — Motor Documental

[← Índice do Núcleo Técnico](README.md)

## Missão

Produzir laudos e dossiês técnicos por composição determinística de blocos e templates versionados, usando dados confirmados, evidências da biblioteca, resultados do motor de cálculo e conteúdo revisado pelo responsável técnico.

## Princípio de composição

O laudo não é um texto longo improvisado pela IA. É um documento estruturado: blocos identificáveis, variáveis com origem, regras de inclusão, ordem, dependências e validações. O dossiê reúne os materiais que sustentam o trabalho e deve compartilhar o mesmo snapshot de dados do laudo.

## Modelo de bloco

Cada bloco deve declarar:
- ID estável e versão;
- categoria, título, finalidade e descrição;
- estrutura/conteúdo e variáveis;
- tipo, unidade e origem esperada de cada variável;
- regra de inclusão e condição de aplicabilidade;
- obrigatório ou opcional no contexto;
- referências normativas/técnicas relacionadas;
- dependências de dados, evidências e cálculos;
- validações e estado de revisão;
- histórico de alterações.

## Modelo de template

O template define modalidade, tipologia, finalidade, método compatível, versão, blocos ordenados, condições e regras de obrigatoriedade. Pode ter variações, mas não pode remover seção mandatória sem regra explícita e justificativa normativa.

Templates técnicos globais são compartilhados e versionados. Organizações podem criar extensões e personalizações próprias, sem duplicar o template-base. A versão usada no trabalho fica congelada.

## Montagem do documento

1. Selecionar template compatível com o contexto aprovado.
2. Criar snapshot consistente de dados e resultados.
3. Resolver variáveis apenas a partir de fontes identificadas.
4. Incluir blocos aplicáveis e marcar os não aplicáveis com justificativa quando necessário.
5. Gerar conteúdo factual determinístico.
6. Se IA preparar texto interpretativo, marcar como rascunho e exigir revisão.
7. Validar dependências, referências, tabelas, cálculos e anexos.
8. Gerar laudo e dossiê com ledger de proveniência.
9. Submeter ao Quality Gate antes de liberar versão final.

## Proveniência por afirmação/seção

O sistema deve permitir rastrear cada afirmação material até:
- dado cadastral ou característica do imóvel;
- documento e página;
- amostra e fonte de mercado;
- resultado/memória de cálculo;
- referência técnica/normativa;
- edição do bloco e template;
- revisão/alteração humana.

Não atribuir fonte genérica ao documento inteiro quando apenas uma seção ou afirmação usa a evidência.

## Tipos de conteúdo

- **Factual:** preenchido a partir de dados confirmados.
- **Calculado:** vindo do motor de cálculo, com memória.
- **Referenciado:** extraído ou sintetizado da biblioteca, com citação.
- **Interpretativo:** texto técnico elaborado por profissional ou rascunhado por IA e revisado.
- **Manual:** inserido pelo responsável, com autor e histórico.

O tipo e o estado de revisão devem permanecer visíveis no fluxo editorial.

## Dossiê técnico

Organizar evidências, documentos recebidos, pesquisas, amostras, fotos, análises, critérios, memórias, versões e anexos. Incluir manifesto com arquivos, hashes, relações e versão do trabalho. Não incluir artefatos sem vínculo ou sem origem identificada.

## Referência SEPLAG/MG

O modelo de laudo do Governo de Minas Gerais serve como referência estrutural para adaptação. Antes de afirmar incorporação integral, extrair e revisar o DOCX, páginas, tabelas, campos e anexos. Não tratá-lo como template universal nem substituir requisitos ABNT.

## Versionamento e edição

Edição manual deve criar nova versão ou revisão rastreável, nunca sobrescrever silenciosamente o documento emitido. Reabrir documento deve manter a composição anterior, snapshot, blocos e template originais. Mudança de template não altera laudos históricos.

## Testes e aceite

- Todos os blocos obrigatórios estão presentes.
- Variáveis sem origem não são preenchidas por suposição.
- Texto calculado coincide com a saída do motor.
- Referências apontam para fonte e localização.
- Anexos existem e hashes conferem.
- Laudo e dossiê usam o mesmo snapshot.
- Template antigo reproduz versão emitida.
- Blocos opcionais não removem requisitos mandatórios.
- Conteúdo gerado por IA não revisado permanece rascunho.

## Fora de escopo

O motor documental não decide método, não calcula valores, não valida sozinho a conformidade e não emite sem aprovação do Quality Gate.
