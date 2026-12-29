# Auditoria inicial — Biblioteca de Conhecimento

**Data:** 29/12/2026  
**Projeto:** LaudoImob  
**Supabase:** `feokrnmcqfgumlhqdaov`  
**Escopo:** diagnóstico, correções estruturais não destrutivas e saneamento inicial de metadados.

## 1. Resultado do inventário

| Indicador | Resultado |
|---|---:|
| Fontes cadastradas | 9 |
| Documentos | 17 |
| Fragmentos persistidos | 1.085 |
| Histórico de processamento | 33 registros |
| Objetos no bucket privado | 40 |
| Objetos sem vínculo com documento | 23 |
| Fragmentos com embedding no início da auditoria | 0 |
| Fragmentos com embedding após as correções | 0 |

Os arquivos originais foram preservados. Nenhum objeto do Storage ou fragmento foi apagado nesta auditoria.

## 2. Classificação e governança inicial

Os 17 documentos receberam classificação documental, temas técnicos e métodos quando sustentados pelo título e pelos fragmentos disponíveis.

| Status | Documentos | Fragmentos | Uso na recuperação |
|---|---:|---:|---|
| `indexado` | 6 | 492 | Elegíveis para recuperação após validação/reindexação |
| `revisao_licenca` | 10 | 591 | Excluídos da busca técnica até revisão das condições de uso |
| `baixado` | 1 | 2 | Aguardando processamento integral do DOCX de Minas Gerais |

A revisão de licença foi aplicada aos documentos acadêmicos, publicações de entidade técnica e laudos privados cuja licença individual não estava comprovada. A medida é reversível e não elimina os arquivos nem seus metadados.

## 3. Qualidade dos fragmentos

| Grupo | Fragmentos | Muito curtos | Ruído identificado |
|---|---:|---:|---:|
| Elegíveis (`indexado`) | 492 | 8 | 0 |
| Revisão de licença | 591 | 83 | 74 |
| Aguardando processamento | 2 | 0 | 0 |

O ruído identificado inclui identificadores de assinatura digital e avisos de direitos autorais. A concentração desse ruído nos documentos em revisão reforça a decisão de não utilizá-los no RAG antes da inspeção individual.

## 4. Correções implementadas

### Código

- A verificação de duplicidade agora distingue documento indexado de documento com embeddings completos. Um documento sem vetores persistidos não é mais ignorado durante a reindexação.
- A ausência de `NVIDIA_API_KEY` passa a gerar aviso explícito no histórico; a ausência de conteúdo fragmentável impede que o documento seja marcado como indexado.
- A extração DOCX preserva separação de títulos, parágrafos, listas e tabelas, em vez de achatar todo o conteúdo em uma única linha.
- A fragmentação corrige a sobreposição entre trechos, preservando o contexto anterior ao descarte do buffer.

### Banco de dados

- Corrigidos os gatilhos de atualização de `knowledge_documents` e `knowledge_sources`. O gatilho anterior chamava `set_updated_at()`, que escrevia em `updated_at`, enquanto as tabelas usam `atualizado_em`.
- A correção foi aplicada por migração versionada: `20261229040426_fix_knowledge_library_updated_at`.
- A atualização de metadados foi testada com sucesso depois da correção do gatilho.

## 5. Saúde das integrações

A verificação pública de saúde em produção retornou:

- Supabase: `SUPABASE_CONFIGURED`.
- NVIDIA NIM: `NVIDIA_CONFIGURED`, modelo de chat `nvidia/nemotron-3.5-super-vl-120b-a12b`.

Essa verificação confirma a configuração das integrações, mas não substitui um teste de geração de embeddings. A persistência vetorial continua em zero e precisa ser validada no reprocessamento real.

## 6. Pendências para concluir a Fase 1

1. Reprocessar os 6 documentos elegíveis e o DOCX de Minas Gerais pelo pipeline corrigido.
2. Gerar e persistir embeddings NVIDIA para os 492 fragmentos elegíveis e para os novos fragmentos do DOCX, registrando modelo, dimensão, lote, resultado e falhas.
3. Inspecionar o DOCX de Minas Gerais integralmente, incluindo hierarquia, tabelas, imagens e anexos, antes de promovê-lo a `indexado`.
4. Investigar os 23 objetos do Storage sem vínculo com documentos. Não excluir sem conciliação de hash, origem e histórico.
5. Revisar os 10 documentos em `revisao_licenca` individualmente. Só liberar cada um quando houver fundamento de uso documentado.
6. Executar consultas de referência para avaliação urbana, rural, métodos comparativos, renda, evolutivo, perícia e vistoria; conferir relevância, citação, página e origem.
7. Registrar resultados de teste e critérios de aceite antes de declarar a biblioteca pronta para alimentar os demais módulos.

## 7. Critério de encerramento

A Fase 1 só será considerada concluída quando os documentos elegíveis estiverem extraídos e classificados, os embeddings estiverem persistidos e testados, as fontes e condições de uso estiverem rastreáveis, os objetos órfãos estiverem conciliados e a recuperação retornar evidências corretas com citação de documento, página e seção.

**Estado desta auditoria:** saneamento inicial aplicado; reprocessamento semântico e validação integral ainda pendentes.
