import type { JobModality, ReportTemplate } from '../types/domain.ts';

export const NATIVE_TEMPLATES: ReportTemplate[] = [
  {
    id: 'tpl-avaliacao-urbana',
    code: 'MOD-AV-URB',
    name: 'Laudo de Avaliação de Imóvel Urbano',
    modality: 'avaliacao_urbana',
    version: '1.0.0',
    normativeEdition: 'ABNT NBR 14653-1 (ref. 2019) · NBR 14653-2 (ref. 2011)',
    normativeCodes: ['ABNT NBR 14653-1', 'ABNT NBR 14653-2'],
    description:
      'Modelo nativo estruturado para avaliação de apartamentos, casas, lotes, salas comerciais e galpões urbanos, com pesquisa de mercado, memória de cálculo e anexos fotográficos.',
    sourceType: 'nativo',
    isActive: true,
    sections: [
      { id: 's1', number: '1', title: 'Identificação e Objeto do Laudo', content: 'Identificação do solicitante, proprietário, finalidade, objetivo, data de referência e responsável técnico habilitado.', autoSource: 'job_client', required: true },
      { id: 's2', number: '2', title: 'Documentação Examinada e Pressupostos', content: 'Relação de matrícula, certidões, projetos e eventuais ressalvas ou condições limitantes da avaliação.', autoSource: 'property_docs', required: true },
      { id: 's3', number: '3', title: 'Caracterização do Imóvel e Entorno', content: 'Descrição física, áreas, padrão construtivo, idade aparente, estado de conservação, infraestrutura urbana e ocupação do entorno.', autoSource: 'property_details', required: true },
      { id: 's4', number: '4', title: 'Diagnóstico do Mercado Local', content: 'Síntese estatística da pesquisa incorporada, com distinção entre ofertas e transações e limitações dos dados observados.', autoSource: 'market_diagnosis', required: true },
      { id: 's5', number: '5', title: 'Metodologia e Tratamento dos Dados', content: 'Justificativa do método adotado (Comparativo Direto, Evolutivo, Involutivo ou Capitalização da Renda) e critérios de saneamento.', autoSource: 'calculation_summary', required: true },
      { id: 's6', number: '6', title: 'Pesquisa de Mercado e Memória de Cálculo', content: 'Quadro demonstrativo das amostras, variáveis, parâmetros, modelo estatístico/fatores e resultados reproduzíveis.', autoSource: 'samples_and_calc', required: true },
      { id: 's7', number: '7', title: 'Especificação e Enquadramento', content: 'Análise de fundamentação e precisão conforme aplicável, com indicação expressa de eventuais pendências ou limitações técnicas.', autoSource: 'framing', required: true },
      { id: 's8', number: '8', title: 'Resultado da Avaliação e Conclusão', content: 'Valor de mercado estimado, intervalo de confiança de 80%, campo de arbítrio (quando aplicável) e considerações finais.', autoSource: 'conclusion', required: true },
      { id: 's9', number: '9', title: 'Anexo Fotográfico e Referências', content: 'Relatório fotográfico numerado, legendado e datado, seguido da identificação do responsável técnico e ART/RRT.', autoSource: 'photos', required: true },
    ],
  },
  {
    id: 'tpl-avaliacao-rural',
    code: 'MOD-AV-RUR',
    name: 'Laudo de Avaliação de Imóvel Rural',
    modality: 'avaliacao_rural',
    version: '1.0.0',
    normativeEdition: 'ABNT NBR 14653-1 (ref. 2019) · NBR 14653-3 (ref. 2019)',
    normativeCodes: ['ABNT NBR 14653-1', 'ABNT NBR 14653-3'],
    description:
      'Modelo nativo para glebas, sítios, fazendas e propriedades agropecuárias, contemplando terra nua, benfeitorias, acesso, relevo e recursos hídricos.',
    sourceType: 'nativo',
    isActive: true,
    sections: [
      { id: 's1', number: '1', title: 'Identificação, Finalidade e Objetivo', content: 'Identificação completa do trabalho, contratante, imóvel rural, coordenadas geográficas e data de referência.', autoSource: 'job_client', required: true },
      { id: 's2', number: '2', title: 'Situação Documental e Ambiental', content: 'Matrícula, cartório, CCIR/ITR/CAR (quando fornecidos), reserva legal e áreas de preservação permanente informadas.', autoSource: 'property_docs', required: true },
      { id: 's3', number: '3', title: 'Caracterização Fisiográfica e Uso do Solo', content: 'Acesso rodoviário, topografia, solos, recursos hídricos, infraestrutura energética/viária e divisão de áreas úteis.', autoSource: 'property_details', required: true },
      { id: 's4', number: '4', title: 'Benfeitorias e Culturas', content: 'Relação de benfeitorias reprodutivas e não reprodutivas, estado de conservação e critérios de depreciação aplicáveis.', required: true },
      { id: 's5', number: '5', title: 'Metodologia e Pesquisa de Mercado Rural', content: 'Definição do método (Comparativo Direto, Evolutivo ou Capitalização da Renda) e amostras regionais comparáveis.', autoSource: 'samples_and_calc', required: true },
      { id: 's6', number: '6', title: 'Memória de Cálculo e Validação', content: 'Memória reproduzível com discriminação entre terra nua e benfeitorias, verificações de aderência e ressalvas.', autoSource: 'calculation_summary', required: true },
      { id: 's7', number: '7', title: 'Conclusão e Valor Estimado', content: 'Síntese do valor total do imóvel rural, valor unitário por hectare e faixa de variação adotada.', autoSource: 'conclusion', required: true },
      { id: 's8', number: '8', title: 'Anexo Fotográfico e ART/RRT', content: 'Registros fotográficos georreferenciados/datados e assinatura técnica.', autoSource: 'photos', required: true },
    ],
  },
  {
    id: 'tpl-vistoria-tecnica',
    code: 'MOD-VIS-TEC',
    name: 'Laudo de Vistoria Técnica',
    modality: 'vistoria_constatacao',
    version: '1.0.0',
    normativeEdition: 'ABNT NBR 13752 (ref. 2024)',
    normativeCodes: ['ABNT NBR 13752'],
    description:
      'Modelo nativo para vistorias técnicas prediais, cautelares de vizinhança, entrega/recebimento de imóveis e levantamentos de conformidade.',
    sourceType: 'nativo',
    isActive: true,
    sections: [
      { id: 's1', number: '1', title: 'Dados Gerais e Identificação da Diligência', content: 'Solicitante, local vistoriado, data, condições climáticas, participantes e escopo contratado.', autoSource: 'job_client', required: true },
      { id: 's2', number: '2', title: 'Caracterização da Edificação', content: 'Tipologia, sistema construtivo aparente, idade estimada, pavimentos e condições gerais de uso.', autoSource: 'property_details', required: true },
      { id: 's3', number: '3', title: 'Metodologia de Vistoria e Limitações', content: 'Procedimentos empregados (inspeção visual/tátil/medições), áreas acessadas e eventuais restrições de acesso.', autoSource: 'inspection_meta', required: true },
      { id: 's4', number: '4', title: 'Ambientes Inspecionados e Constatações', content: 'Registro estruturado por ambiente, elemento construtivo, manifestações patológicas e grau de severidade.', autoSource: 'findings', required: true },
      { id: 's5', number: '5', title: 'Considerações e Recomendações Técnicas', content: 'Síntese objetiva do estado constatado e recomendações de manutenção ou ensaios complementares.', autoSource: 'conclusion', required: true },
      { id: 's6', number: '6', title: 'Relatório Fotográfico Numerado', content: 'Evidências fotográficas organizadas, com numeração automática, ambiente, data e legenda técnica.', autoSource: 'photos', required: true },
    ],
  },
  {
    id: 'tpl-pericia-engenharia',
    code: 'MOD-PER-ENG',
    name: 'Laudo de Perícia de Engenharia',
    modality: 'pericia',
    version: '1.0.0',
    normativeEdition: 'ABNT NBR 13752 (ref. 2024)',
    normativeCodes: ['ABNT NBR 13752'],
    description:
      'Modelo completo para perícias judiciais ou extrajudiciais na construção civil, incluindo histórico, exames, análise técnica fundamentada, quesitos e conclusões.',
    sourceType: 'nativo',
    isActive: true,
    sections: [
      { id: 's1', number: '1', title: 'Qualificação e Objeto da Perícia', content: 'Identificação das partes/contratante, endereço do objeto periciado, data da diligência e objetivo da perícia.', autoSource: 'job_client', required: true },
      { id: 's2', number: '2', title: 'Documentos Analisados e Histórico', content: 'Relação cronológica de documentos técnicos, projetos, atas e relatos apresentados pelas partes.', autoSource: 'property_docs', required: true },
      { id: 's3', number: '3', title: 'Vistoria, Exames e Evidências Coletadas', content: 'Descrição das inspeções realizadas, medições de campo e separação clara entre fatos constatados e hipóteses.', autoSource: 'findings', required: true },
      { id: 's4', number: '4', title: 'Análise Técnica e Correlações', content: 'Fundamentação de engenharia baseada exclusivamente nos elementos constatados e referências aplicáveis.', required: true },
      { id: 's5', number: '5', title: 'Quesitos e Respostas Objetivas', content: 'Espaço reservado para transcrição e resposta técnica fundamentada aos quesitos formulados.', required: false },
      { id: 's6', number: '6', title: 'Conclusão Pericial e Responsabilidade', content: 'Conclusão estritamente sustentada pelas evidências analisadas, com identificação do perito e ART/RRT.', autoSource: 'conclusion', required: true },
      { id: 's7', number: '7', title: 'Anexos e Registro Fotográfico', content: 'Evidências fotográficas numeradas, croquis e documentos complementares.', autoSource: 'photos', required: true },
    ],
  },
  {
    id: 'tpl-inspecao-constatacao',
    code: 'MOD-INS-CON',
    name: 'Relatório de Inspeção e Constatação',
    modality: 'vistoria_conformidade',
    version: '1.0.0',
    normativeEdition: 'ABNT NBR 13752 (ref. 2024)',
    normativeCodes: ['ABNT NBR 13752'],
    description:
      'Relatório objetivo de constatação e análise comparativa de conformidade, com checklists de campo, não conformidades e registro fotográfico direto.',
    sourceType: 'nativo',
    isActive: true,
    sections: [
      { id: 's1', number: '1', title: 'Objetivo e Escopo da Inspeção', content: 'Definição do perímetro inspecionado, data, horário, condições locais e participantes.', autoSource: 'job_client', required: true },
      { id: 's2', number: '2', title: 'Checklist de Verificação e Parâmetros', content: 'Síntese dos itens verificados em campo e critérios de conformidade comparativa adotados.', autoSource: 'inspection_meta', required: true },
      { id: 's3', number: '3', title: 'Relação de Constatações e Não Conformidades', content: 'Tabela consolidada das ocorrências observadas, localização, severidade e descrição objetiva.', autoSource: 'findings', required: true },
      { id: 's4', number: '4', title: 'Síntese Conclusiva', content: 'Resumo objetivo do atendimento às condições observáveis e indicação de ações corretivas recomendadas.', autoSource: 'conclusion', required: true },
      { id: 's5', number: '5', title: 'Evidências Fotográficas', content: 'Fotografias numeradas vinculadas diretamente a cada item constatado.', autoSource: 'photos', required: true },
    ],
  },
  {
    id: 'tpl-analise-causalidade',
    code: 'MOD-ANA-CAU',
    name: 'Relatório de Análise de Causalidade',
    modality: 'vistoria_causalidade',
    version: '1.0.0',
    normativeEdition: 'ABNT NBR 13752 (ref. 2024)',
    normativeCodes: ['ABNT NBR 13752'],
    description:
      'Estrutura técnica dedicada à investigação de nexo causal de manifestações patológicas e sinistros, separando rigorosamente evidências, hipóteses e verificações pendentes.',
    sourceType: 'nativo',
    isActive: true,
    sections: [
      { id: 's1', number: '1', title: 'Contextualização e Escopo Investigativo', content: 'Descrição do evento reportado, histórico conhecido, solicitações e limitações técnicas iniciais.', autoSource: 'job_client', required: true },
      { id: 's2', number: '2', title: 'Fatos Constatados em Campo', content: 'Exposição estritamente factual das anomalias, fissuras, infiltrações, deformações e medições executadas.', autoSource: 'findings', required: true },
      { id: 's3', number: '3', title: 'Hipóteses Técnicas em Análise', content: 'Registro explícito das hipóteses levantadas (não definitivas) com indicação de evidências favoráveis, contrárias e exames necessários.', required: true },
      { id: 's4', number: '4', title: 'Avaliação do Nexo Causal e Incertezas', content: 'Discussão técnica sobre causas prováveis, concausas e limitações que impeçam conclusão determinística sem ensaios adicionais.', required: true },
      { id: 's5', number: '5', title: 'Conclusões e Investigações Recomendadas', content: 'Síntese fundamentada distinguindo conclusões confirmadas de recomendações investigativas pendentes.', autoSource: 'conclusion', required: true },
      { id: 's6', number: '6', title: 'Anexo Fotográfico e Croquis', content: 'Evidências fotográficas datadas e vinculadas às manifestações avaliadas.', autoSource: 'photos', required: true },
    ],
  },
];

export function getDefaultTemplateForModality(modality: JobModality): ReportTemplate {
  const match = NATIVE_TEMPLATES.find((t) => t.modality === modality);
  if (match) return match;
  if (modality === 'exame_tecnico') {
    return NATIVE_TEMPLATES.find((t) => t.id === 'tpl-pericia-engenharia') ?? NATIVE_TEMPLATES[0];
  }
  return NATIVE_TEMPLATES[0];
}
