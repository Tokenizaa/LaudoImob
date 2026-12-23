/**
 * Centraliza a tradução de erros e termos técnicos para linguagem clara,
 * natural e acolhedora em português do Brasil. Detalhes técnicos permanecem
 * exclusivamente nos logs internos do console.
 */

const FRIENDLY_ERROR_RULES: ReadonlyArray<{ pattern: RegExp; message: string }> = [
  {
    pattern: /missing or insufficient permissions|permission[-_ ]denied|unauthorized|forbidden|403/i,
    message: 'Você não tem permissão para realizar esta ação. Verifique seu perfil com o administrador da equipe.',
  },
  {
    pattern: /unauthenticated|sess[aã]o expirada|token|401/i,
    message: 'Sua sessão expirou. Entre novamente para continuar.',
  },
  {
    pattern: /offline|network|failed to fetch|load failed|err_internet|sem conex/i,
    message: 'Sem conexão com a internet no momento. Verifique sua rede e tente novamente.',
  },
  {
    pattern: /timeout|timed out|deadline[-_ ]exceeded|aborted|504/i,
    message: 'A solicitação demorou mais que o esperado. Tente novamente em instantes.',
  },
  {
    pattern: /indexeddb/i,
    message: 'Não foi possível salvar os dados neste dispositivo. Verifique se há espaço disponível no navegador.',
  },
  {
    pattern: /quota|rate[-_ ]limit|resource[-_ ]exhausted|429/i,
    message: 'O serviço está com alto volume de solicitações agora. Aguarde alguns segundos e tente novamente.',
  },
  {
    pattern: /not[-_ ]found|404/i,
    message: 'Não encontramos o registro solicitado. Atualize a página e tente novamente.',
  },
  {
    pattern: /invalid[-_ ]argument|payload|schema|validation/i,
    message: 'Algumas informações precisam ser revisadas antes de salvar. Confira os campos preenchidos.',
  },
  {
    pattern: /nvidia_api_key|api[_ ]key|provider|provedor|nemotron/i,
    message: 'O assistente avançado está temporariamente indisponível. As análises automáticas continuam funcionando normalmente com os dados salvos.',
  },
  {
    pattern: /internal server error|http 5\d\d|status 500/i,
    message: 'Não foi possível concluir a solicitação agora. Tente novamente em instantes.',
  },
];

const JARGON_LEAK_REGEX =
  /\b(supabase|postgres|postgresql|postgrest|mutation|payload|provider|workflow|endpoint|http\s*\d{3}|status\s*\d{3}|stack|exception|undefined|null|nan|indexeddb|lease|idempotency|rpc|json|bearer)\b/i;

function extractRawErrorText(error: unknown): string {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (error instanceof Error) {
    // Handle structured JSON error messages if surfaced
    const trimmed = error.message.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed) as { error?: string };
        if (typeof parsed.error === 'string') return parsed.error;
      } catch {
        // ignore JSON parse failure
      }
    }
    return trimmed;
  }
  if (typeof error === 'object' && 'message' in error && typeof (error as { message: unknown }).message === 'string') {
    return (error as { message: string }).message;
  }
  return String(error);
}

/**
 * Converte qualquer erro técnico em uma mensagem clara para o usuário final,
 * preservando o erro completo no log técnico do console.
 */
export function toUserFriendlyError(
  error: unknown,
  fallback = 'Não foi possível concluir esta ação agora. Tente novamente em instantes.',
): string {
  const raw = extractRawErrorText(error);
  if (!raw) return fallback;

  for (const rule of FRIENDLY_ERROR_RULES) {
    if (rule.pattern.test(raw)) {
      return rule.message;
    }
  }

  // If the message already looks clean and Portuguese-friendly (no dev jargon), keep it.
  if (raw.length <= 220 && !JARGON_LEAK_REGEX.test(raw) && !raw.startsWith('{')) {
    return raw;
  }

  return fallback;
}

export const WORKFLOW_FRIENDLY_LABELS = {
  full_valuation: 'Avaliação completa do imóvel',
  market_research: 'Pesquisa de imóveis comparáveis',
  calculation_review: 'Revisão de cálculos',
  document_check: 'Conferência documental',
  report_audit: 'Auditoria do laudo',
  pending_explanation: 'Resumo de pendências',
} as const;

export const PROJECT_STATUS_FRIENDLY_LABELS = {
  planning: 'Planejando',
  running: 'Em andamento',
  waiting_approval: 'Aguardando sua aprovação',
  completed: 'Concluído',
  failed: 'Requer atenção',
  cancelled: 'Cancelado',
} as const;
