# ADR-0007 — Fundamentação metodológica técnica/jurídica e gate normativo fail-closed

- **Estado:** Aceito
- **Data:** 2027-01-02
- **Módulo:** 2 — Catálogo Metodológico
- **Relacionados:** ADR-0002, ADR-0006

## Contexto

O Catálogo Metodológico possui seis métodos, matriz de aplicabilidade, critérios versionados, decisões profissionais e integração com o motor de cálculo. A implementação anterior permitia confirmar uma decisão com reconhecimento explícito da ausência de fonte normativa primária. No banco, isso deixou o reconhecimento profissional como substituto operacional do gate de fonte, embora não prove conformidade normativa.

A Biblioteca Técnica e a Biblioteca Jurídica são acervos distintos e complementares. Nem toda avaliação exige critério jurídico específico, e nem toda análise jurídica exige um método avaliatório. Quando ambas forem pertinentes, suas fontes devem ser combinadas sem perder a autoridade, vigência, escopo e proveniência de cada uma.

## Decisão

1. Cada critério declara sua natureza: normativo, jurídico-regulatório, institucional, técnico ou operacional.
2. Critério normativo exige fonte normativa primária. A fonte deve estar verificada, licenciada para o uso pretendido e vinculada a documento/trecho da Biblioteca, com edição, item/cláusula, página e data de verificação.
3. Critério jurídico-regulatório exige fonte jurídica primária, dispositivo identificável, vigência/publicação, data de verificação, licença e proveniência na Biblioteca Jurídica.
4. O catálogo suporta três composições: técnica, jurídica e combinada. A composição decorre dos critérios aprovados; não é escolhida ou inferida autonomamente pela IA.
5. Análise jurídica independente é permitida dentro de seu escopo. Entretanto, nos seis métodos avaliatórios do catálogo, a fundamentação jurídica não substitui a fonte normativa técnica primária exigida para confirmar o método e liberar cálculo.
6. Normas ABNT, legislação, decisões judiciais, atos regulatórios, documentos IBAPE e literatura técnica não são intercambiáveis. A autoridade e o escopo de cada fonte devem ser preservados.
7. A ausência de fonte primária normativa, critério aprovado, licença liberada ou proveniência suficiente resulta em insuficiência de evidência ou bloqueio. Reconhecimento de ressalva profissional não pode converter esse estado em elegibilidade.
8. A regra é aplicada no motor determinístico e repetida por trigger no Supabase no momento da persistência da decisão. A integração com o motor de cálculo aceita somente decisão profissional confirmada, versionada e compatível.
9. A IA pode localizar, resumir e sugerir fontes, mas não aprova critérios nem substitui revisão de profissional habilitado.

## Hierarquia de referências

- Legislação aplicável e atos oficiais: obrigatórios dentro de sua competência e vigência.
- Normas ABNT aplicáveis ao bem, finalidade e escopo: fonte técnica normativa primária.
- Normas e publicações IBAPE: referências institucionais/técnicas complementares conforme escopo e abrangência; não são automaticamente equivalentes a norma ABNT ou lei.
- IVS e outras normas internacionais: referências complementares quando pertinentes e declaradas no escopo.
- Literatura e estudos de caso: apoio técnico, nunca substituto automático de requisito normativo primário.

A série ABNT NBR 14653 deve ser selecionada por parte e tipologia; a ABNT NBR 13752:2024 deve ser aplicada quando o escopo for perícia de engenharia na construção civil. A versão vigente e os dispositivos exatos precisam ser confirmados no catálogo oficial e no texto licitamente obtido.

## Consequências

- Critérios jurídicos podem ser utilizados isoladamente em análise jurídica ou combinados com critérios técnicos.
- Um critério legal não satisfaz o gate de critério normativo técnico.
- O catálogo pode exibir análise exploratória e pendências, mas não confirmar decisão profissional sem fonte normativa primária aprovada.
- Métodos sem motor ativo continuam bloqueados independentemente da aprovação normativa.
- Versões publicadas e decisões históricas permanecem imutáveis; correções são feitas por novas versões e migrations append-only.
- O aceite normativo depende da obtenção licenciada das fontes primárias e da aprovação profissional dos critérios.

## Critérios de conformidade

- Testes demonstram técnica-only, legal-only e composição combinada.
- Testes demonstram que legal-only não libera cálculo avaliatório.
- Decisão sem fonte normativa primária aprovada é recusada no código e no banco.
- Fontes jurídicas exigem autoridade primária, dispositivo, vigência/publicação, licença e proveniência.
- RLS, imutabilidade, versionamento e vínculo empresa/trabalho permanecem preservados.
- CI e E2E autenticado aprovados no SHA final; migration aplicada e verificada no Supabase.
