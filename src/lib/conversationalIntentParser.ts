import type {
  OperationAction,
  OperationDomain,
} from './businessOperations.ts';

export interface ParsedOperationalIntent {
  domain: OperationDomain;
  action: OperationAction;
  targetQuery?: string;
  payload?: Record<string, unknown>;
  routedAgentId: string;
  summary: string;
}

const VALID_UFS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);

function extractCityUf(text: string): { city?: string; state?: string } {
  const m = text.match(/(?:em|na cidade de|cidade\s*[:=]?)\s+([A-ZÀ-Ú][a-zà-ú]+(?:\s+[A-ZÀ-Úa-zà-ú]+){0,2})\s*[/,-]\s*([A-Za-z]{2})\b/i);
  if (m && VALID_UFS.has(m[2].toUpperCase())) {
    return { city: m[1].trim(), state: m[2].toUpperCase() };
  }
  return {};
}

function extractArea(text: string, labelPattern: RegExp): number | undefined {
  const m = text.match(labelPattern);
  if (!m) return undefined;
  const num = Number(m[1].replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(num) && num >= 0 ? num : undefined;
}

/**
 * Parser determinístico de comandos operacionais em português brasileiro.
 * Usado como fallback seguro quando o provedor NVIDIA/Nemotron não estiver configurado
 * ou para validar intenções antes de acionar `executeBusinessOperation`.
 */
export function parseOperationalIntent(
  rawText: string,
  activeProperty?: { id: string; title: string },
): ParsedOperationalIntent | null {
  const text = rawText.trim();
  if (!text) return null;
  const lower = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  // --- TRACKING ---
  if (/\b(?:pendencia|pendencias|bloqueio|bloqueios|status geral|resumo geral|andamento)\b/.test(lower)) {
    return {
      domain: 'tracking',
      action: lower.includes('pendencia') ? 'pendings' : 'summary',
      routedAgentId: 'chief_of_staff',
      summary: 'Consultar resumo e pendências operacionais.',
    };
  }
  if (/\b(?:proximo passo|proximos passos|o que fazer agora)\b/.test(lower)) {
    return {
      domain: 'tracking',
      action: 'next_steps',
      routedAgentId: 'chief_of_staff',
      summary: 'Identificar próximo passo recomendado.',
    };
  }

  // --- DOCUMENTS ---
  if (/\b(?:documento|documentos|dossie)\b/.test(lower) && /\b(?:falta|faltam|ausente|ausentes|pendente|pendentes)\b/.test(lower)) {
    return {
      domain: 'documents',
      action: 'identify_missing',
      payload: activeProperty ? { propertyId: activeProperty.id } : undefined,
      routedAgentId: 'documentation_lead',
      summary: 'Verificar documentos essenciais ausentes.',
    };
  }
  if (/\b(?:listar?|mostr[ea]|quais)\b.*\b(?:documento|documentos)\b/.test(lower)) {
    return {
      domain: 'documents',
      action: 'list',
      payload: activeProperty ? { propertyId: activeProperty.id } : undefined,
      routedAgentId: 'documentation_lead',
      summary: 'Listar documentos cadastrados.',
    };
  }

  // --- ORGANIZATION ---
  if (/\b(?:empresa|organizacao|escritorio)\b/.test(lower)) {
    const phoneMatch = text.match(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)\d{4,5}[-\s]?\d{4}/);
    const emailMatch = text.match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);
    if (/\b(?:alter[ae]|atualiz[ae]|mud[ae]|troc[ae])\b/.test(lower) && (phoneMatch || emailMatch)) {
      const payload: Record<string, unknown> = {};
      if (phoneMatch) payload.phone = phoneMatch[0].trim();
      if (emailMatch) payload.email = emailMatch[1].trim();
      return {
        domain: 'organization',
        action: 'update',
        payload,
        routedAgentId: 'onboarding_guide',
        summary: 'Atualizar contato da organização.',
      };
    }
    if (/\b(?:dados|mostr[ea]|consult[ae]|ver|quais)\b/.test(lower)) {
      return {
        domain: 'organization',
        action: 'get',
        routedAgentId: 'onboarding_guide',
        summary: 'Consultar dados da organização.',
      };
    }
  }

  // --- DELETE (always Level 3!) ---
  const delClientMatch = text.match(/(?:exclu[ia]|apag(?:ue|a)|remov[ae])\s+(?:o\s+)?cliente\s+["“]?([^"”\n.,]+)["”]?/i);
  if (delClientMatch) {
    return {
      domain: 'clients',
      action: 'delete',
      targetQuery: delClientMatch[1].trim(),
      routedAgentId: 'onboarding_guide',
      summary: `Solicitar exclusão do cliente "${delClientMatch[1].trim()}" (exige confirmação).`,
    };
  }
  const delPropMatch = text.match(/(?:exclu[ia]|apag(?:ue|a)|remov[ae])\s+(?:o\s+)?im[oó]vel\s+["“]?([^"”\n.,]+)["”]?/i);
  if (delPropMatch) {
    return {
      domain: 'properties',
      action: 'delete',
      targetQuery: delPropMatch[1].trim(),
      routedAgentId: 'onboarding_guide',
      summary: `Solicitar exclusão do imóvel "${delPropMatch[1].trim()}" (exige confirmação).`,
    };
  }

  // --- PROPERTIES UPDATE (e.g., "Altere a área construída do imóvel para 185 m²") ---
  if (/\b(?:alter[ae]|atualiz[ae]|mud[ae]|corrij[ae])\b/.test(lower) && /\b(?:area|construida|terreno|endereco|proprietario|matricula|quartos|banheiros|vagas|imovel)\b/.test(lower)) {
    const builtArea = extractArea(text, /[aá]rea\s+constru[ií]da(?:\s+d[eo]\s+[^0-9]+)?\s*(?:para|de|=|:)?\s*(\d+(?:[.,]\d+)?)\s*(?:m2|m²|metros)?/i);
    const landArea = extractArea(text, /[aá]rea\s+(?:do\s+)?terreno(?:\s+d[eo]\s+[^0-9]+)?\s*(?:para|de|=|:)?\s*(\d+(?:[.,]\d+)?)\s*(?:m2|m²|metros)?/i);
    const ownerMatch = text.match(/propriet[aá]ri[oa](?:\s+d[eo]\s+[^:=]+)?\s+(?:para|=|:)\s*["“]?([^"”\n.,;]+)["”]?/i);
    const matMatch = text.match(/matr[ií]cula(?:\s+d[eo]\s+[^:=]+)?\s+(?:para|=|:)\s*["“]?([0-9A-Za-z./-]+)["”]?/i);
    const targetPropMatch = text.match(/im[oó]vel\s+(?:de\s+|do\s+|da\s+)?["“]?([A-ZÀ-Úa-zà-ú0-9\s-]{2,60}?)["”]?(?=\s+(?:para|com|em)\b|[,.;]|$)/i);

    const payload: Record<string, unknown> = {};
    if (builtArea !== undefined) payload.builtArea = builtArea;
    if (landArea !== undefined) payload.landArea = landArea;
    if (ownerMatch) payload.ownerName = ownerMatch[1].trim();
    if (matMatch) payload.matricula = matMatch[1].trim();

    if (Object.keys(payload).length > 0) {
      const explicitTarget = targetPropMatch?.[1]?.trim();
      const targetQuery = explicitTarget && !/^(?:para|esse|este|atual)$/i.test(explicitTarget) ? explicitTarget : undefined;
      return {
        domain: 'properties',
        action: 'update',
        targetQuery,
        payload: {
          ...payload,
          ...(activeProperty && !targetQuery ? { __activePropertyId: activeProperty.id } : {}),
        },
        routedAgentId: 'onboarding_guide',
        summary: `Atualizar imóvel (${Object.keys(payload).join(', ')}).`,
      };
    }
  }

  // --- CLIENTS CREATE ---
  if (/\b(?:cadastr[ae]|cri[ae]|adicion[ae]|registr[ae])\b/.test(lower) && /\b(?:cliente|contratante)\b/.test(lower)) {
    const type: 'PF' | 'PJ' = /\b(?:pj|empresa|pessoa jur[ií]dica|ltda|s\/a|construtora|incorporadora)\b/.test(lower) ? 'PJ' : 'PF';
    const nameMatch = text.match(/(?:cliente|contratante)(?:\s+(?:pf|pj|empresa|pessoa\s+(?:f[ií]sica|jur[ií]dica)))?(?:\s+chamad[oa]|\s+nome)?\s*[:=]?\s*["“]?([A-ZÀ-Ú0-9][A-Za-zÀ-Úà-ú0-9&.\s-]{2,80}?)["”]?(?=[,.;\n]|(?:\s+(?:e-?mail|telefone|fone|cnpj|cpf|em|com)\b)|$)/i);
    const emailMatch = text.match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);
    const phoneMatch = text.match(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)\d{4,5}[-\s]?\d{4}/);
    const cnpjMatch = text.match(/\b(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2})\b/);
    const cpfMatch = cnpjMatch ? null : text.match(/\b(\d{3}\.?\d{3}\.?\d{3}-?\d{2})\b/);
    return {
      domain: 'clients',
      action: 'create',
      payload: {
        type,
        name: nameMatch?.[1]?.trim() ?? '',
        document: cnpjMatch?.[1] ?? cpfMatch?.[1],
        email: emailMatch?.[1],
        phone: phoneMatch?.[0]?.trim(),
      },
      routedAgentId: 'onboarding_guide',
      summary: `Cadastrar cliente ${type}${nameMatch?.[1] ? `: ${nameMatch[1].trim()}` : ''}.`,
    };
  }

  // --- CLIENTS UPDATE ---
  if (/\b(?:alter[ae]|atualiz[ae]|mud[ae])\b/.test(lower) && /\bcliente\b/.test(lower)) {
    const phoneMatch = text.match(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)\d{4,5}[-\s]?\d{4}/);
    const emailMatch = text.match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);
    const targetMatch = text.match(/cliente\s+["“]?([A-ZÀ-Úa-zà-ú0-9\s&.-]{2,60}?)["”]?(?=\s+(?:para|com|telefone|e-?mail)\b|[,.;]|$)/i);
    const payload: Record<string, unknown> = {};
    if (phoneMatch) payload.phone = phoneMatch[0].trim();
    if (emailMatch) payload.email = emailMatch[1].trim();
    if (Object.keys(payload).length > 0) {
      return {
        domain: 'clients',
        action: 'update',
        targetQuery: targetMatch?.[1]?.trim(),
        payload,
        routedAgentId: 'onboarding_guide',
        summary: 'Atualizar dados de contato do cliente.',
      };
    }
  }

  // --- CLIENTS LIST ---
  if (/\b(?:listar?|mostr[ea]|buscar?|procur[ae]|quais)\b.*\bclientes?\b/.test(lower)) {
    return {
      domain: 'clients',
      action: 'list',
      routedAgentId: 'onboarding_guide',
      summary: 'Listar clientes cadastrados.',
    };
  }

  // --- PROPERTIES CREATE ---
  if (/\b(?:cadastr[ae]|cri[ae]|adicion[ae]|registr[ae])\b/.test(lower) && /\b(?:imovel|apartamento|casa|terreno|fazenda|sitio|chacara|sala comercial)\b/.test(lower)) {
    const loc = extractCityUf(text);
    const builtArea = extractArea(text, /(\d+(?:[.,]\d+)?)\s*(?:m2|m²|metros)/i);
    const category: 'urbano' | 'rural' = /\b(?:fazenda|sitio|chacara|rural)\b/.test(lower) ? 'rural' : 'urbano';
    const propertyType = /\bapartamento\b/.test(lower)
      ? 'Apartamento'
      : /\bcasa\b/.test(lower)
        ? 'Casa'
        : /\bterreno\b/.test(lower)
          ? 'Terreno urbano'
          : /\bfazenda\b/.test(lower)
            ? 'Fazenda'
            : /\bsala comercial\b/.test(lower)
              ? 'Sala comercial'
              : 'Imóvel';
    return {
      domain: 'properties',
      action: 'create',
      payload: {
        category,
        propertyType,
        title: `${propertyType}${loc.city ? ` — ${loc.city}` : ''}`,
        city: loc.city ?? '',
        state: loc.state ?? '',
        builtArea,
      },
      routedAgentId: 'onboarding_guide',
      summary: `Cadastrar ${propertyType}${loc.city ? ` em ${loc.city}/${loc.state}` : ''}.`,
    };
  }

  // --- PROPERTIES LIST ---
  if (/\b(?:listar?|mostr[ea]|buscar?|quais)\b.*\bimoveis?\b/.test(lower)) {
    return {
      domain: 'properties',
      action: 'list',
      routedAgentId: 'onboarding_guide',
      summary: 'Listar imóveis cadastrados.',
    };
  }

  // --- JOBS CREATE ---
  if (/\b(?:cri[ae]|abr[ae]|inici[ae]|cadastr[ae])\b/.test(lower) && /\b(?:avaliacao|vistoria|inspecao|parecer)\b/.test(lower)) {
    const isInspection = /\b(?:vistoria|inspecao)\b/.test(lower);
    const modality = /\brural\b/.test(lower)
      ? 'avaliacao_rural'
      : /\bpericia\b/.test(lower)
        ? 'pericia'
        : isInspection
          ? 'vistoria_constatacao'
          : 'avaliacao_urbana';
    const label = isInspection ? 'Vistoria' : 'Avaliação';
    const title = activeProperty ? `${label} — ${activeProperty.title}` : `${label} técnica`;
    return {
      domain: 'jobs',
      action: 'create',
      payload: {
        title,
        modality,
        propertyId: activeProperty?.id,
      },
      routedAgentId: isInspection ? 'inspection_lead' : 'valuation_engineering_lead',
      summary: `Criar ${label.toLowerCase()} (${modality.replace(/_/g, ' ')}).`,
    };
  }

  // --- JOBS LIST ---
  if (/\b(?:listar?|mostr[ea]|quais)\b.*\b(?:trabalhos?|avaliacoes?|vistorias?)\b/.test(lower)) {
    return {
      domain: 'jobs',
      action: 'list',
      routedAgentId: 'chief_of_staff',
      summary: 'Listar trabalhos técnicos cadastrados.',
    };
  }

  return null;
}
