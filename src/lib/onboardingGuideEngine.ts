import type { OnboardingStepNumber } from './onboarding.ts';

export type FieldProvenance =
  | 'fornecida_usuario'
  | 'extraida_documento'
  | 'sugerida_ia'
  | 'confirmada_usuario';

export const FIELD_PROVENANCE_LABELS: Readonly<Record<FieldProvenance, string>> = {
  fornecida_usuario: 'Fornecida pelo usuário',
  extraida_documento: 'Extraída de documento',
  sugerida_ia: 'Sugerida pela IA',
  confirmada_usuario: 'Confirmada pelo usuário',
};

export interface OnboardingFieldSuggestion {
  field: string;
  label: string;
  value: string;
  currentValue?: string;
  willOverwrite: boolean;
  provenance: FieldProvenance;
  reason: string;
}

export interface OnboardingGapItem {
  field: string;
  label: string;
  severity: 'obrigatorio' | 'recomendado' | 'inconsistencia';
  message: string;
}

export interface StepGuidanceResult {
  step: OnboardingStepNumber;
  welcomeMessage: string;
  conceptTip: string;
  quickPrompts: string[];
  gaps: OnboardingGapItem[];
  alreadyFilledFields: string[];
}

export const ONBOARDING_FIELD_LABELS: Readonly<Record<string, string>> = {
  name: 'Nome / Razão social',
  cnpj: 'CNPJ ou CPF',
  city: 'Cidade',
  state: 'UF',
  address: 'Endereço',
  phone: 'Telefone',
  email: 'E-mail',
  technicalResponsible: 'Responsável técnico',
  professionalRegistration: 'Registro profissional (CREA/CAU)',
  type: 'Tipo de pessoa (PF/PJ)',
  document: 'CPF / CNPJ',
  notes: 'Observações',
  category: 'Categoria (urbano/rural)',
  propertyType: 'Tipo do imóvel',
  title: 'Identificação / Título',
  purpose: 'Finalidade',
  ownerName: 'Proprietário',
  zipCode: 'CEP',
  landArea: 'Área do terreno (m²)',
  builtArea: 'Área construída (m²)',
  matricula: 'Matrícula',
  family: 'Tipo de trabalho',
  modality: 'Modalidade',
  objective: 'Objetivo',
  valuationMethod: 'Método avaliatório',
};

const ALLOWED_FIELDS_BY_STEP: Readonly<Record<OnboardingStepNumber, ReadonlyArray<string>>> = {
  1: ['name', 'cnpj', 'city', 'state', 'address', 'phone', 'email', 'technicalResponsible', 'professionalRegistration'],
  2: ['name', 'technicalResponsible', 'professionalRegistration', 'role', 'membershipStatus'],
  3: ['type', 'name', 'document', 'email', 'phone', 'address', 'notes'],
  4: ['category', 'propertyType', 'title', 'purpose', 'ownerName', 'address', 'city', 'state', 'zipCode', 'landArea', 'builtArea', 'matricula', 'notes'],
  5: ['family', 'modality', 'title', 'purpose', 'objective', 'valuationMethod', 'notes'],
  6: ['docCount', 'hasProperty', 'hasJob'],
  7: ['hasOrg', 'hasClient', 'hasProperty', 'hasJob', 'docCount'],
};

const VALID_UFS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);

/**
 * Minimiza o contexto enviado ao agente: mantém apenas campos permitidos da etapa atual,
 * remove valores vazios/longos e evita envio de documentos completos ou PII desnecessária.
 */
export function sanitizeOnboardingContext(
  step: OnboardingStepNumber,
  rawFields: Record<string, unknown> = {},
): Record<string, string> {
  const allowed = new Set(ALLOWED_FIELDS_BY_STEP[step] ?? []);
  const out: Record<string, string> = {};
  for (const key of allowed) {
    const val = rawFields[key];
    if (val === undefined || val === null) continue;
    const str = String(val).trim();
    if (!str) continue;
    out[key] = str.slice(0, 200);
  }
  return out;
}

function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function isValidDigitsCount(raw: string, allowed: number[]): boolean {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return true;
  return allowed.includes(digits.length);
}

/**
 * Detecta campos obrigatórios faltantes, recomendados e inconsistências cadastrais
 * para cada uma das 7 etapas sem perguntar novamente por informações já preenchidas.
 */
export function analyzeOnboardingStepGaps(
  step: OnboardingStepNumber,
  rawFields: Record<string, unknown> = {},
): { gaps: OnboardingGapItem[]; alreadyFilledFields: string[] } {
  const fields = sanitizeOnboardingContext(step, rawFields);
  const gaps: OnboardingGapItem[] = [];
  const alreadyFilledFields = Object.keys(fields);

  if (step === 1) {
    if (!fields.name || fields.name.length < 2) {
      gaps.push({
        field: 'name',
        label: ONBOARDING_FIELD_LABELS.name,
        severity: 'obrigatorio',
        message: 'Informe o nome do escritório ou atuação profissional (mínimo de 2 caracteres).',
      });
    }
    if (fields.state && !VALID_UFS.has(fields.state.toUpperCase())) {
      gaps.push({
        field: 'state',
        label: ONBOARDING_FIELD_LABELS.state,
        severity: 'inconsistencia',
        message: `A UF "${fields.state}" não parece válida. Use a sigla de 2 letras (ex.: SP, RJ, RS).`,
      });
    }
    if (fields.email && !isValidEmailFormat(fields.email)) {
      gaps.push({
        field: 'email',
        label: ONBOARDING_FIELD_LABELS.email,
        severity: 'inconsistencia',
        message: 'O formato do e-mail comercial parece incompleto. Confira antes de avançar.',
      });
    }
    if (fields.cnpj && !isValidDigitsCount(fields.cnpj, [11, 14])) {
      gaps.push({
        field: 'cnpj',
        label: ONBOARDING_FIELD_LABELS.cnpj,
        severity: 'inconsistencia',
        message: 'CPF deve ter 11 dígitos e CNPJ deve ter 14 dígitos.',
      });
    }
    if (!fields.city || !fields.state) {
      gaps.push({
        field: 'city',
        label: 'Cidade e UF',
        severity: 'recomendado',
        message: 'Cidade e UF ajudam a pré-preencher a localização dos próximos imóveis.',
      });
    }
    if (!fields.technicalResponsible) {
      gaps.push({
        field: 'technicalResponsible',
        label: ONBOARDING_FIELD_LABELS.technicalResponsible,
        severity: 'recomendado',
        message: 'Indicar o responsável técnico facilita a identificação nos futuros laudos.',
      });
    }
  } else if (step === 2) {
    if (fields.membershipStatus && fields.membershipStatus !== 'ativo') {
      gaps.push({
        field: 'membershipStatus',
        label: 'Vínculo ativo',
        severity: 'inconsistencia',
        message: 'Seu vínculo com a organização ainda não está confirmado como ativo.',
      });
    }
    if (!fields.professionalRegistration) {
      gaps.push({
        field: 'professionalRegistration',
        label: ONBOARDING_FIELD_LABELS.professionalRegistration,
        severity: 'recomendado',
        message: 'O registro CREA/CAU pode ser completado agora ou depois nas configurações.',
      });
    }
  } else if (step === 3) {
    if (!fields.name || fields.name.length < 2) {
      gaps.push({
        field: 'name',
        label: ONBOARDING_FIELD_LABELS.name,
        severity: 'obrigatorio',
        message: 'Informe quem está contratando o serviço (nome completo ou razão social).',
      });
    }
    if (fields.document) {
      const expected = fields.type === 'PJ' ? [14] : fields.type === 'PF' ? [11] : [11, 14];
      if (!isValidDigitsCount(fields.document, expected)) {
        gaps.push({
          field: 'document',
          label: ONBOARDING_FIELD_LABELS.document,
          severity: 'inconsistencia',
          message:
            fields.type === 'PJ'
              ? 'Para Pessoa Jurídica (PJ), o CNPJ deve ter 14 dígitos.'
              : 'Confira o número de documento: CPF tem 11 dígitos e CNPJ tem 14.',
        });
      }
    }
    if (fields.email && !isValidEmailFormat(fields.email)) {
      gaps.push({
        field: 'email',
        label: ONBOARDING_FIELD_LABELS.email,
        severity: 'inconsistencia',
        message: 'O e-mail do cliente parece inválido.',
      });
    }
    if (!fields.phone && !fields.email) {
      gaps.push({
        field: 'phone',
        label: 'Contato',
        severity: 'recomendado',
        message: 'Adicionar telefone ou e-mail facilita o envio de atualizações e documentos.',
      });
    }
  } else if (step === 4) {
    if (!fields.city) {
      gaps.push({
        field: 'city',
        label: ONBOARDING_FIELD_LABELS.city,
        severity: 'obrigatorio',
        message: 'A cidade do imóvel é obrigatória para pesquisas de mercado e identificação.',
      });
    }
    if (!fields.state) {
      gaps.push({
        field: 'state',
        label: ONBOARDING_FIELD_LABELS.state,
        severity: 'obrigatorio',
        message: 'Informe a sigla do estado (UF) do imóvel.',
      });
    } else if (!VALID_UFS.has(fields.state.toUpperCase())) {
      gaps.push({
        field: 'state',
        label: ONBOARDING_FIELD_LABELS.state,
        severity: 'inconsistencia',
        message: `A UF "${fields.state}" não foi reconhecida. Use 2 letras (ex.: PR, MG, SP).`,
      });
    }
    if (!fields.ownerName) {
      gaps.push({
        field: 'ownerName',
        label: ONBOARDING_FIELD_LABELS.ownerName,
        severity: 'recomendado',
        message: 'O proprietário é independente do contratante. Você pode preencher se for diferente ou souber o nome.',
      });
    }
    const landNum = fields.landArea ? Number(fields.landArea.replace(/\./g, '').replace(',', '.')) : NaN;
    const builtNum = fields.builtArea ? Number(fields.builtArea.replace(/\./g, '').replace(',', '.')) : NaN;
    if (fields.landArea && (!Number.isFinite(landNum) || landNum < 0)) {
      gaps.push({
        field: 'landArea',
        label: ONBOARDING_FIELD_LABELS.landArea,
        severity: 'inconsistencia',
        message: 'Informe uma área de terreno numérica válida (não negativa).',
      });
    }
    if (fields.builtArea && (!Number.isFinite(builtNum) || builtNum < 0)) {
      gaps.push({
        field: 'builtArea',
        label: ONBOARDING_FIELD_LABELS.builtArea,
        severity: 'inconsistencia',
        message: 'Informe uma área construída numérica válida (não negativa).',
      });
    }
    if (!fields.address) {
      gaps.push({
        field: 'address',
        label: ONBOARDING_FIELD_LABELS.address,
        severity: 'recomendado',
        message: 'O endereço completo ajuda na localização e nas pesquisas de imóveis comparáveis.',
      });
    }
  } else if (step === 5) {
    if (!fields.title || fields.title.length < 2) {
      gaps.push({
        field: 'title',
        label: ONBOARDING_FIELD_LABELS.title,
        severity: 'obrigatorio',
        message: 'Dê um título claro para identificar facilmente esta avaliação ou vistoria.',
      });
    }
    if (!fields.purpose) {
      gaps.push({
        field: 'purpose',
        label: ONBOARDING_FIELD_LABELS.purpose,
        severity: 'recomendado',
        message: 'Informar a finalidade (ex.: venda, garantia, inventário) orienta o escopo técnico.',
      });
    }
  } else if (step === 6) {
    if (fields.hasProperty !== 'true') {
      gaps.push({
        field: 'hasProperty',
        label: 'Imóvel vinculado',
        severity: 'inconsistencia',
        message: 'Para anexar documentos iniciais aqui, volte à etapa 4 e salve o imóvel.',
      });
    }
    if (fields.docCount === '0' || !fields.docCount) {
      gaps.push({
        field: 'docCount',
        label: 'Documentos iniciais',
        severity: 'recomendado',
        message: 'Matrícula, IPTU e planta são os mais úteis no início, mas você pode pular e anexar depois.',
      });
    }
  } else if (step === 7) {
    if (fields.hasClient !== 'true') {
      gaps.push({
        field: 'hasClient',
        label: 'Cliente',
        severity: 'recomendado',
        message: 'Nenhum cliente vinculado ainda — você pode cadastrar na etapa 3 ou mais tarde.',
      });
    }
    if (fields.hasProperty !== 'true') {
      gaps.push({
        field: 'hasProperty',
        label: 'Imóvel',
        severity: 'recomendado',
        message: 'Nenhum imóvel vinculado ainda — você pode voltar à etapa 4 ou cadastrar depois.',
      });
    }
    if (fields.hasJob !== 'true') {
      gaps.push({
        field: 'hasJob',
        label: 'Trabalho inicial',
        severity: 'recomendado',
        message: 'Nenhum trabalho técnico criado ainda — você pode criar na etapa 5.',
      });
    }
  }

  return { gaps, alreadyFilledFields };
}

export function getStepGuidanceMeta(
  step: OnboardingStepNumber,
  rawFields: Record<string, unknown> = {},
): StepGuidanceResult {
  const { gaps, alreadyFilledFields } = analyzeOnboardingStepGaps(step, rawFields);

  const metaByStep: Record<
    OnboardingStepNumber,
    { welcomeMessage: string; conceptTip: string; quickPrompts: string[] }
  > = {
    1: {
      welcomeMessage:
        'Estou acompanhando a configuração inicial da sua empresa. Você pode preencher o formulário ao lado ou me descrever os dados em uma frase para eu sugerir o preenchimento.',
      conceptTip:
        'Apenas o nome da empresa ou atuação profissional é obrigatório agora. CNPJ/CPF, endereço e responsável técnico podem ser completados depois.',
      quickPrompts: [
        'Quais campos são obrigatórios nesta etapa?',
        'Sou profissional autônomo, como devo preencher?',
        'Posso alterar esses dados depois?',
      ],
    },
    2: {
      welcomeMessage:
        'Nesta etapa confirmamos que sua conta está vinculada como administrador ativo da organização antes de salvar os primeiros registros.',
      conceptTip:
        'O vínculo de administrador garante acesso seguro e isolado aos dados da sua empresa. Nenhuma permissão é alterada automaticamente.',
      quickPrompts: [
        'O que significa vínculo de administrador ativo?',
        'Preciso cadastrar toda a equipe agora?',
      ],
    },
    3: {
      welcomeMessage:
        'Vamos cadastrar o contratante do serviço. Se preferir, escreva algo como "O cliente é uma empresa chamada ABC Engenharia, e-mail..." e eu sugiro os campos para você confirmar.',
      conceptTip:
        'Cliente (contratante) é quem solicita o trabalho — ele não precisa ser o proprietário do imóvel. Você pode definir o proprietário separadamente na próxima etapa.',
      quickPrompts: [
        'Qual a diferença entre cliente e proprietário?',
        'O que é obrigatório para cadastrar um cliente PJ?',
        'Posso selecionar um cliente depois?',
      ],
    },
    4: {
      welcomeMessage:
        'Agora vamos identificar o imóvel. Você pode me dizer o tipo, cidade/UF, áreas ou proprietário em linguagem natural e conferir minhas sugestões antes de aplicar.',
      conceptTip:
        'Os vínculos entre cliente, proprietário e imóvel são independentes. Campos técnicos como matrícula, áreas e endereço completo podem ser complementados no dossiê.',
      quickPrompts: [
        'Qual a diferença entre área do terreno e área construída?',
        'Quando escolher categoria urbana ou rural?',
        'Preciso informar o proprietário agora?',
      ],
    },
    5: {
      welcomeMessage:
        'Escolha se o primeiro trabalho será uma avaliação (estimativa de valor) ou uma vistoria (constatação técnica do estado físico do imóvel).',
      conceptTip:
        'Finalidade diz para que serve o trabalho (ex.: garantia bancária, compra e venda, inventário). O método inicial pode ser ajustado durante a execução técnica.',
      quickPrompts: [
        'Qual a diferença entre avaliação e vistoria?',
        'Quais finalidades são mais comuns?',
        'Posso mudar o método avaliatório depois?',
      ],
    },
    6: {
      welcomeMessage:
        'Aqui você pode anexar os primeiros arquivos disponíveis. Se não estiver com os documentos em mãos, pode avançar sem problemas e anexar no dossiê depois.',
      conceptTip:
        'Separe cada documento pelo escopo correto (cliente, imóvel ou trabalho) para manter o dossiê organizado e rastreável.',
      quickPrompts: [
        'Quais documentos são mais importantes para começar?',
        'O que fazer se ainda não tenho a matrícula?',
      ],
    },
    7: {
      welcomeMessage:
        'Estamos na revisão final. Confira abaixo o que já foi cadastrado e o que pode ser completado com calma dentro da plataforma.',
      conceptTip:
        'Ao concluir, você acessa imediatamente seu espaço de trabalho com todos os dados já salvos. Nenhuma informação é perdida se você pausar antes.',
      quickPrompts: [
        'O que ainda falta para deixar o cadastro completo?',
        'Posso editar cliente ou imóvel após concluir?',
      ],
    },
  };

  return {
    step,
    ...metaByStep[step],
    gaps,
    alreadyFilledFields,
  };
}

function normalizeEmail(text: string): string | undefined {
  const m = text.match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);
  return m ? m[1] : undefined;
}

function normalizePhone(text: string): string | undefined {
  const m = text.match(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)\d{4,5}[-\s]?\d{4}/);
  return m ? m[0].trim() : undefined;
}

function normalizeCnpj(text: string): string | undefined {
  const m = text.match(/\b(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2})\b/);
  return m ? m[1] : undefined;
}

function normalizeCpf(text: string): string | undefined {
  const m = text.match(/\b(\d{3}\.?\d{3}\.?\d{3}-?\d{2})\b/);
  return m ? m[1] : undefined;
}

function normalizeCityState(text: string): { city?: string; state?: string } {
  // Match "em Porto Alegre/RS", "em Campinas, SP", "cidade São Paulo - SP"
  const patterns = [
    /(?:em|na cidade de|cidade\s*[:=]?|munic[ií]pio\s*[:=]?)\s+([A-ZÀ-Ú][a-zà-ú]+(?:\s+(?:de|do|da|dos|das|e)?\s*[A-ZÀ-Úa-zà-ú]+){0,3})\s*[/,-]\s*([A-Za-z]{2})\b/i,
    /\b([A-ZÀ-Ú][a-zà-ú]+(?:\s+[A-ZÀ-Úa-zà-ú]+){0,2})\s*[/,-]\s*([A-Z]{2})\b/,
  ];
  for (const pat of patterns) {
    const m = text.match(pat);
    if (m) {
      const uf = m[2].toUpperCase();
      if (VALID_UFS.has(uf)) {
        const city = m[1].trim().replace(/\s+/g, ' ').slice(0, 100);
        if (city.length >= 2) return { city, state: uf };
      }
    }
  }
  return {};
}

function buildSuggestion(
  field: string,
  value: string,
  currentFields: Record<string, string>,
  reason: string,
): OnboardingFieldSuggestion | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const currentValue = currentFields[field] || undefined;
  if (currentValue && currentValue.toLowerCase() === trimmed.toLowerCase()) {
    return null;
  }
  return {
    field,
    label: ONBOARDING_FIELD_LABELS[field] ?? field,
    value: trimmed,
    currentValue,
    willOverwrite: Boolean(currentValue),
    provenance: 'sugerida_ia',
    reason,
  };
}

/**
 * Extrai sugestões estruturadas de preenchimento a partir de linguagem natural do usuário.
 * REGRA ABSOLUTA: nunca inventa CPF, CNPJ, endereço, matrícula, área, datas ou vínculos.
 * Só propõe valores literalmente presentes ou diretamente inferidos da frase do usuário.
 */
export function extractStructuredSuggestionsFromText(
  step: OnboardingStepNumber,
  text: string,
  rawCurrentFields: Record<string, unknown> = {},
): OnboardingFieldSuggestion[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  const current = sanitizeOnboardingContext(step, rawCurrentFields);
  const out: OnboardingFieldSuggestion[] = [];
  const push = (field: string, value: string | undefined, reason: string) => {
    if (!value) return;
    if (out.some((s) => s.field === field)) return;
    const item = buildSuggestion(field, value, current, reason);
    if (item) out.push(item);
  };

  const lower = cleaned.toLowerCase();
  const email = normalizeEmail(cleaned);
  const phone = normalizePhone(cleaned);
  const cnpj = normalizeCnpj(cleaned);
  const cpf = cnpj ? undefined : normalizeCpf(cleaned);
  const cityState = normalizeCityState(cleaned);

  if (step === 1) {
    const nameMatch = cleaned.match(
      /(?:empresa|escrit[oó]rio|chamad[oa]|raz[aã]o social|nome)\s*(?:é|e|:|=)?\s*["“]?([A-ZÀ-Ú0-9][A-Za-zÀ-Úà-ú0-9&.,\s-]{2,80}?)(?=[,.;\n]|(?:\s+(?:e-?mail|telefone|fone|cnpj|cpf|em|na|no|cidade|com)\b)|["”]|$)/i,
    );
    if (nameMatch) push('name', nameMatch[1].trim(), 'Identificado na descrição da empresa.');
    if (cnpj) push('cnpj', cnpj, 'CNPJ informado literalmente na mensagem.');
    else if (cpf) push('cnpj', cpf, 'CPF informado literalmente na mensagem.');
    if (email) push('email', email, 'E-mail identificado literalmente na mensagem.');
    if (phone) push('phone', phone, 'Telefone identificado literalmente na mensagem.');
    if (cityState.city) push('city', cityState.city, 'Cidade identificada na mensagem.');
    if (cityState.state) push('state', cityState.state, 'UF identificada na mensagem.');
    const respMatch = cleaned.match(
      /respons[aá]vel\s+(?:t[eé]cnico\s+)?(?:é|e|:|=)?\s*([A-ZÀ-Ú][A-Za-zÀ-Úà-ú\s]{2,60}?)(?=[,.;\n]|(?:\s+(?:crea|cau|e-?mail|telefone)\b)|$)/i,
    );
    if (respMatch) push('technicalResponsible', respMatch[1].trim(), 'Responsável técnico citado na mensagem.');
    const regMatch = cleaned.match(/\b((?:CREA|CAU)(?:[-/][A-Z]{2})?\s*[\d./-]+)\b/i);
    if (regMatch) push('professionalRegistration', regMatch[1].trim().toUpperCase(), 'Registro profissional informado literalmente.');
  } else if (step === 3) {
    if (/\b(?:empresa|pj|pessoa jur[ií]dica|ltda|s\/a|eireli|mei|construtora|incorporadora|banco)\b/i.test(lower) || cnpj) {
      push('type', 'PJ', 'Identificado como pessoa jurídica pela descrição.');
    } else if (/\b(?:pf|pessoa f[ií]sica|particular)\b/i.test(lower) || cpf) {
      push('type', 'PF', 'Identificado como pessoa física pela descrição.');
    }

    const clientNameMatch = cleaned.match(
      /(?:chamad[oa]|cliente(?:\s+é|\s+e)?|raz[aã]o social|empresa\s+chamad[oa])\s*[:=]?\s*["“]?([A-ZÀ-Ú0-9][A-Za-zÀ-Úà-ú0-9&.,\s-]{2,80}?)(?=[,.;\n]|(?:\s+(?:e-?mail|telefone|fone|cnpj|cpf|contato|em|com)\b)|["”]|$)/i,
    );
    if (clientNameMatch) {
      const candidate = clientNameMatch[1].replace(/^(?:uma?\s+)?(?:empresa|pessoa\s+(?:f[ií]sica|jur[ií]dica))\s+/i, '').trim();
      if (candidate.length >= 2) push('name', candidate, 'Nome do cliente identificado na mensagem.');
    }

    if (cnpj) push('document', cnpj, 'CNPJ informado literalmente na mensagem.');
    else if (cpf) push('document', cpf, 'CPF informado literalmente na mensagem.');
    if (email) push('email', email, 'E-mail informado literalmente na mensagem.');
    if (phone) push('phone', phone, 'Telefone informado literalmente na mensagem.');

    const contactMatch = cleaned.match(/(?:contato|falar com|respons[aá]vel)\s*(?:é|e|:|=)?\s*(?:o|a)?\s*([A-ZÀ-Ú][A-Za-zÀ-Úà-ú\s]{2,50}?)(?=[,.;\n]|(?:\s+(?:e-?mail|telefone|fone)\b)|$)/i);
    if (contactMatch) {
      push('notes', `Contato informado: ${contactMatch[1].trim()}`, 'Contato mencionado na descrição.');
    }
  } else if (step === 4) {
    if (/\b(?:fazenda|s[ií]tio|ch[aá]cara|gleba rural|rural)\b/i.test(lower)) {
      push('category', 'rural', 'Categoria rural identificada pelo tipo de imóvel.');
    } else if (/\b(?:apartamento|casa|terreno urbano|sala comercial|loja|galp[aã]o|pr[eé]dio|urbano)\b/i.test(lower)) {
      push('category', 'urbano', 'Categoria urbana identificada pelo tipo de imóvel.');
    }

    const typeMap: Array<[RegExp, string]> = [
      [/\bapartamento\b|\bap\b/i, 'Apartamento'],
      [/\bcasa\b/i, 'Casa'],
      [/\bterreno\b/i, 'Terreno urbano'],
      [/\bsala comercial\b/i, 'Sala comercial'],
      [/\bloja\b|\bponto comercial\b/i, 'Loja / Ponto comercial'],
      [/\bgalp[aã]o\b|\bindustrial\b/i, 'Galpão / Industrial'],
      [/\bfazenda\b/i, 'Fazenda'],
      [/\bs[ií]tio\b/i, 'Sítio'],
      [/\bch[aá]cara\b/i, 'Chácara'],
      [/\bgleba rural\b/i, 'Gleba rural'],
    ];
    for (const [rx, label] of typeMap) {
      if (rx.test(lower)) {
        push('propertyType', label, 'Tipo de imóvel identificado na mensagem.');
        break;
      }
    }

    if (cityState.city) push('city', cityState.city, 'Cidade identificada na mensagem.');
    if (cityState.state) push('state', cityState.state, 'UF identificada na mensagem.');

    const builtMatch = cleaned.match(/[aá]rea\s+constru[ií]da(?:\s+de)?\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(?:m2|m²|metros)?/i);
    if (builtMatch) push('builtArea', builtMatch[1].replace(',', '.'), 'Área construída informada literalmente.');

    const landMatch = cleaned.match(/(?:[aá]rea\s+(?:do\s+)?terreno|terreno\s+de)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(?:m2|m²|metros)?/i);
    if (landMatch) push('landArea', landMatch[1].replace(',', '.'), 'Área do terreno informada literalmente.');

    const ownerMatch = cleaned.match(/propriet[aá]ri[oa]\s*(?:é|e|:|=)?\s*(?:o|a)?\s*([A-ZÀ-Ú][A-Za-zÀ-Úà-ú\s]{2,70}?)(?=[,.;\n]|(?:\s+(?:e|em|com|na|no|cpf|cnpj)\b)|$)/i);
    if (ownerMatch) push('ownerName', ownerMatch[1].trim(), 'Proprietário informado separadamente do contratante.');

    const matMatch = cleaned.match(/matr[ií]cula\s*(?:n[°º.]?\s*)?([0-9A-Za-z./-]{2,40})/i);
    if (matMatch) push('matricula', matMatch[1].trim(), 'Número de matrícula informado literalmente.');

    const cepMatch = cleaned.match(/\b(\d{5}-\d{3})\b/);
    if (cepMatch) push('zipCode', cepMatch[1], 'CEP informado literalmente.');
  } else if (step === 5) {
    if (/\bvistoria\b|\bcautelar\b|\bper[ií]cia\b|\bpatologia\b/i.test(lower)) {
      push('family', 'vistoria', 'Tipo de trabalho identificado como vistoria.');
      if (/\bper[ií]cia\b/i.test(lower)) push('modality', 'pericia', 'Modalidade de perícia identificada.');
      else if (/\bconformidade\b/i.test(lower)) push('modality', 'vistoria_conformidade', 'Modalidade de vistoria de conformidade citada.');
      else push('modality', 'vistoria_constatacao', 'Modalidade de vistoria de constatação sugerida.');
    } else if (/\bavalia[cç][aã]o\b|\bvalor de mercado\b|\blaudo\b/i.test(lower)) {
      push('family', 'avaliacao', 'Tipo de trabalho identificado como avaliação.');
      if (/\brural\b|\bfazenda\b|\bs[ií]tio\b/i.test(lower)) push('modality', 'avaliacao_rural', 'Modalidade de avaliação rural identificada.');
      else push('modality', 'avaliacao_urbana', 'Modalidade de avaliação urbana identificada.');
    }

    const purposeMatch = cleaned.match(/(?:finalidade|para)\s*(?:é|e|de|:|=)?\s*(garantia(?:\s+banc[aá]ria)?|compra e venda|venda|invent[aá]rio|partilha|loca[cç][aã]o|seguro|reforma|financiamento|contabilidade)/i);
    if (purposeMatch) {
      push('purpose', purposeMatch[1].charAt(0).toUpperCase() + purposeMatch[1].slice(1), 'Finalidade identificada na descrição.');
    }
  }

  return out;
}

/**
 * Gera resposta determinística clara e contextual quando o provedor NVIDIA/Nemotron
 * não estiver configurado ou retornar erro — nunca bloqueia o preenchimento manual.
 */
export function buildDeterministicOnboardingReply(params: {
  step: OnboardingStepNumber;
  message?: string;
  fields?: Record<string, unknown>;
  suggestions: OnboardingFieldSuggestion[];
}): string {
  const { step, message, fields = {}, suggestions } = params;
  const guidance = getStepGuidanceMeta(step, fields);
  const lower = (message ?? '').toLowerCase();

  if (suggestions.length > 0) {
    const summary = suggestions.map((s) => `${s.label}: "${s.value}"`).join('; ');
    const overwriteNote = suggestions.some((s) => s.willOverwrite)
      ? ' Atenção: algumas sugestões substituem valores já preenchidos e só serão aplicadas se você marcar e confirmar.'
      : '';
    return `Identifiquei ${suggestions.length} sugestão(ões) a partir do que você escreveu (${summary}). Confira os cartões abaixo e clique em "Aplicar selecionados" para confirmar.${overwriteNote}`;
  }

  if (lower.includes('diferença') && lower.includes('proprietário')) {
    return 'Cliente (contratante) é quem solicita e contrata o trabalho — por exemplo, uma empresa, banco, advogado ou familiar. Proprietário é quem consta como dono do imóvel. Os dois cadastros são independentes para evitar vínculos incorretos.';
  }
  if (lower.includes('diferença') && lower.includes('avaliação') && lower.includes('vistoria')) {
    return 'Avaliação estima o valor de mercado (ou de locação) do imóvel com base técnica e pesquisa de comparáveis. Vistoria registra a condição física, características construtivas, anomalias ou estado de conservação do imóvel.';
  }
  if (lower.includes('área') && lower.includes('terreno') && lower.includes('construída')) {
    return 'Área do terreno é a medida total do lote ou gleba. Área construída é a soma das áreas edificadas. Se ainda não tiver os números exatos, pode deixar em branco e preencher depois no dossiê.';
  }
  if (lower.includes('obrigatório') || lower.includes('obrigatorio')) {
    const req = guidance.gaps.filter((g) => g.severity === 'obrigatorio');
    if (req.length === 0) {
      return `Todos os campos obrigatórios da etapa ${step} já estão preenchidos. Você pode conferir os itens recomendados ou avançar.`;
    }
    return `Para avançar nesta etapa (${step}), ainda falta preencher: ${req.map((g) => g.label).join(', ')}. Os demais campos são opcionais e podem ser completados depois.`;
  }
  if (lower.includes('autônomo') || lower.includes('autonomo')) {
    return 'Se atua como profissional autônomo, informe seu nome profissional ou fantasia no campo "Nome da empresa ou atuação profissional" e seu CPF (opcional) em "CNPJ ou CPF".';
  }
  if (lower.includes('matrícula') || lower.includes('matricula')) {
    return 'Se ainda não estiver com a matrícula em mãos, pode avançar normalmente e anexar o arquivo depois no dossiê do imóvel.';
  }
  if (lower.includes('depois') || lower.includes('editar')) {
    return 'Sim. Você pode editar empresa, clientes, imóveis, trabalhos e documentos a qualquer momento dentro da plataforma ou solicitando ajustes pelo chat.';
  }

  const inconsistencies = guidance.gaps.filter((g) => g.severity === 'inconsistencia');
  if (inconsistencies.length > 0) {
    return `Encontrei um ponto para revisar antes de avançar: ${inconsistencies.map((g) => g.message).join(' ')}`;
  }

  const missingReq = guidance.gaps.filter((g) => g.severity === 'obrigatorio');
  if (missingReq.length > 0) {
    return `${guidance.conceptTip} Ainda falta informar: ${missingReq.map((g) => g.label).join(', ')}.`;
  }

  return `${guidance.conceptTip} Os campos obrigatórios desta etapa já estão atendidos — você pode revisar ou avançar quando preferir.`;
}

/**
 * Aplica somente as sugestões explicitamente selecionadas/confirmadas pelo usuário.
 * Por padrão, preserva campos já preenchidos a menos que `allowOverwrite` seja verdadeiro.
 */
export function mergeConfirmedSuggestions<T extends Record<string, string>>(
  currentForm: T,
  suggestions: ReadonlyArray<OnboardingFieldSuggestion>,
  selectedFieldSet: ReadonlySet<string>,
  allowOverwrite = false,
): { nextForm: T; appliedFields: string[]; skippedOverwriteFields: string[] } {
  const nextForm: Record<string, string> = { ...currentForm };
  const appliedFields: string[] = [];
  const skippedOverwriteFields: string[] = [];

  for (const s of suggestions) {
    if (!selectedFieldSet.has(s.field)) continue;
    if (!(s.field in currentForm)) continue;
    const existing = String(currentForm[s.field] ?? '').trim();
    if (existing && !allowOverwrite) {
      skippedOverwriteFields.push(s.field);
      continue;
    }
    nextForm[s.field] = s.value;
    appliedFields.push(s.field);
  }

  return {
    nextForm: nextForm as T,
    appliedFields,
    skippedOverwriteFields,
  };
}
