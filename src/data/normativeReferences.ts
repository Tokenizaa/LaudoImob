import type { NormativeReference } from '../types/domain.ts';

export const NORMATIVE_REFERENCES: NormativeReference[] = [
  {
    code: 'ABNT NBR 14653-1',
    title: 'Avaliação de bens — Parte 1: Procedimentos gerais',
    edition: 'Edição vigente (referência estrutural 2019 — verificar revisão)',
    scope: 'Diretrizes gerais, terminologia, etapas de vistoria, coleta de dados, escolha de metodologia e apresentação do laudo.',
    applicableModalities: ['avaliacao_urbana', 'avaliacao_rural'],
    checklistNotes: [
      'Identificação do solicitante, proprietário e finalidade da avaliação.',
      'Especificação da data de referência e pressupostos/ressalvas adotados.',
      'Caracterização física, documental e de entorno do bem avaliando.',
      'Justificativa técnica da metodologia empregada.',
    ],
    copyrightNotice: 'Parâmetros estruturais resumidos. Texto integral protegido pela ABNT — não reproduzido.',
  },
  {
    code: 'ABNT NBR 14653-2',
    title: 'Avaliação de bens — Parte 2: Imóveis urbanos',
    edition: 'Edição vigente (referência estrutural 2011 — verificar revisão)',
    scope: 'Procedimentos para imóveis urbanos, tratamento por fatores e inferência estatística, enquadramento de fundamentação e precisão.',
    applicableModalities: ['avaliacao_urbana'],
    checklistNotes: [
      'Pesquisa de mercado com identificação completa das fontes e datas de coleta.',
      'Análise de dados inconsistentes e saneamento justificado.',
      'Verificação de pressupostos estatísticos (R², F, p-valores e resíduos) antes da inferência.',
      'Apresentação do intervalo de confiança e campo de arbítrio quando aplicáveis.',
    ],
    copyrightNotice: 'Parâmetros estruturais resumidos. Texto integral protegido pela ABNT — não reproduzido.',
  },
  {
    code: 'ABNT NBR 14653-3',
    title: 'Avaliação de bens — Parte 3: Imóveis rurais',
    edition: 'Edição vigente (referência estrutural 2019 — verificar revisão)',
    scope: 'Procedimentos para imóveis rurais, classificação de capacidade de uso da terra, benfeitorias, culturas e acesso.',
    applicableModalities: ['avaliacao_rural'],
    checklistNotes: [
      'Descrição de acesso, localização geográfica, relevo e recursos hídricos.',
      'Identificação de áreas úteis, APP, reserva legal e benfeitorias reprodutivas/não reprodutivas.',
      'Adequação das amostras comparativas quanto a região geoeconômica e aptidão agrícola.',
      'Discriminação de terra nua e benfeitorias no método evolutivo quando aplicável.',
    ],
    copyrightNotice: 'Parâmetros estruturais resumidos. Texto integral protegido pela ABNT — não reproduzido.',
  },
  {
    code: 'ABNT NBR 13752',
    title: 'Perícias de engenharia na construção civil',
    edition: 'Edição vigente (referência estrutural 2024 — verificar revisão)',
    scope: 'Diretrizes para vistorias, exames, constatações, análise comparativa de conformidade, causalidade e perícias.',
    applicableModalities: [
      'vistoria_constatacao',
      'vistoria_conformidade',
      'vistoria_causalidade',
      'exame_tecnico',
      'pericia',
    ],
    checklistNotes: [
      'Distinção rigorosa entre constatação objetiva (fato observado) e hipótese técnica.',
      'Registro fotográfico datado, numerado e vinculado aos ambientes e ocorrências.',
      'Identificação de participantes da diligência e limitações de acesso.',
      'Resposta fundamentada aos quesitos e recomendações técnicas quando aplicáveis.',
    ],
    copyrightNotice: 'Parâmetros estruturais resumidos. Texto integral protegido pela ABNT — não reproduzido.',
  },
];

export function getNormativeEditionLabel(codes: string[]): string {
  return NORMATIVE_REFERENCES.filter((ref) => codes.includes(ref.code))
    .map((ref) => `${ref.code} (ref. estrutural)`)
    .join(' · ');
}
