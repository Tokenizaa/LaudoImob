# Módulo 5 — Quality Gate

[← Índice do Núcleo Técnico](README.md)

## Missão

Impedir que um trabalho tecnicamente incompleto, inconsistente, não rastreável ou não revisado seja apresentado como laudo concluído. O Quality Gate executa regras determinísticas e registra resultados; não é uma revisão estética nem um agente de IA.

## Princípio

A aprovação exige que todos os controles impeditivos aplicáveis estejam satisfeitos. IA pode explicar falhas e sugerir correções, mas não pode alterar severidade, ignorar falha, marcar aprovação ou emitir.

## Etapas de validação

### A. Dados e evidências
- vínculo correto cliente/projeto/imóvel/trabalho;
- campos obrigatórios e coerência cadastral;
- documentos íntegros, classificados e acessíveis;
- fontes e localização das evidências;
- dados de mercado com natureza identificada;
- duplicidades e conflitos resolvidos ou explicitamente tratados;
- ausência de contaminação por dados de demonstração.

### B. Metodologia
- método compatível com finalidade, tipo de valor e tipologia;
- dados mínimos e pressupostos atendidos;
- critérios e referências identificados;
- justificativa metodológica registrada;
- decisão confirmada pelo responsável técnico;
- versão do catálogo preservada.

### C. Matemática
- contrato de entrada validado;
- parâmetros, unidades e premissas coerentes;
- execução sem erro, NaN ou infinito;
- memória completa e reproduzível;
- dados incluídos/excluídos justificados;
- saída vinculada ao snapshot e à versão do motor.

### D. Normativa
- edição e situação das referências verificadas;
- critérios aplicáveis identificados;
- requisitos de fundamentação e precisão avaliados integralmente;
- ausência de afirmação normativa sem fonte verificável;
- divergências e limitações registradas.

### E. Documento e dossiê
- template e blocos compatíveis com o trabalho;
- todos os blocos obrigatórios presentes;
- variáveis e afirmações com proveniência;
- coerência entre texto, tabelas e resultados;
- anexos e arquivos presentes;
- laudo e dossiê baseados no mesmo snapshot;
- versões e hashes consistentes.

### F. Revisão e emissão
- revisão humana concluída;
- identidade e responsabilidade técnica registradas;
- pendências impeditivas zeradas;
- versão congelada;
- manifesto e hashes de integridade produzidos;
- autorização explícita de emissão.

## Severidades

| Severidade | Efeito |
|---|---|
| BLOCKER | impede avançar para estado pronto e emitir |
| ERROR | impede emissão até correção ou decisão formal permitida |
| WARNING | permite continuidade somente se a regra admitir e houver justificativa registrada |
| INFO | informativo, sem bloqueio |

Não criar mecanismo genérico de "ignorar tudo". Exceções devem ser tipadas, autorizadas, justificadas, temporárias quando aplicável e auditadas. Regra normativa mandatória não pode ser dispensada por override administrativo.

## Resultado contratual

Cada execução do Gate deve registrar:
- ID do trabalho e snapshot avaliado;
- versão do conjunto de regras;
- data/ator;
- itens avaliados;
- resultado por regra;
- severidade, explicação e evidência;
- status: aprovado, bloqueado ou aprovado com avisos permitidos;
- exceções autorizadas e seus responsáveis;
- hash do relatório de validação.

## Reexecução

Qualquer mudança relevante em dados, documentos, amostras, método, parâmetros, cálculo, template ou texto material invalida a aprovação afetada e dispara nova validação. A versão anterior do Gate permanece preservada. A emissão deve referenciar exatamente o snapshot aprovado.

## Integração com agentes

Agentes podem receber tarefas para resolver falhas, localizar evidências ou preparar correções. Não podem fechar automaticamente um item que exige revisão humana. A correção deve gerar nova execução do Gate; nunca alterar o resultado anterior.

## Testes e aceite

- Cenários com cada tipo de bloqueio impedem emissão.
- Corrigir falha e reexecutar gera novo registro, sem apagar o anterior.
- Alteração de snapshot invalida aprovação anterior.
- Warning só permite avanço conforme regra explícita.
- Nenhuma saída de IA consegue aprovar ou reduzir severidade.
- Teste ponta a ponta comprova que laudo bloqueado não chega ao estado emitido.

## Fora de escopo

O Gate não corrige dados, não escolhe método, não refaz cálculo, não escreve laudo e não substitui a responsabilidade técnica profissional.
