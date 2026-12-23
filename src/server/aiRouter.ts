import { GoogleGenAI } from '@google/genai';
import type {
  AiExecutionStatus,
  AiFailureReason,
  AiModelAttempt,
  AiProviderId,
  AiProviderStatus,
} from '../types/domain.ts';
import { validateSafeOutboundHttpsUrl } from './marketResearch.ts';

export const DEFAULT_NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';
export const DEFAULT_NVIDIA_PRIMARY_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
export const DEFAULT_NVIDIA_FAST_MODEL = 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';
export const DEFAULT_GEMINI_MODEL = 'gemini-helium';

const DEFAULT_TIMEOUT_MS = 25_000;

export interface AiRouterConfig {
  nvidiaApiKey?: string;
  nvidiaBaseUrl: string;
  nvidiaPrimaryModel: string;
  nvidiaFastModel: string;
  geminiApiKey?: string;
  geminiModel: string;
  customBaseUrl?: string;
  customApiKey?: string;
  customModel?: string;
  timeoutMs: number;
}

export function getAiRouterConfig(env: NodeJS.ProcessEnv = process.env): AiRouterConfig {
  return {
    nvidiaApiKey: env.NVIDIA_API_KEY?.trim() || undefined,
    nvidiaBaseUrl: (env.NVIDIA_BASE_URL?.trim() || DEFAULT_NVIDIA_BASE_URL).replace(/\/+$/, ''),
    nvidiaPrimaryModel: env.NVIDIA_PRIMARY_MODEL?.trim() || DEFAULT_NVIDIA_PRIMARY_MODEL,
    nvidiaFastModel: env.NVIDIA_FAST_FALLBACK_MODEL?.trim() || DEFAULT_NVIDIA_FAST_MODEL,
    geminiApiKey: env.GEMINI_API_KEY?.trim() || undefined,
    geminiModel: env.GEMINI_FALLBACK_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
    customBaseUrl: env.CUSTOM_AI_BASE_URL?.trim()?.replace(/\/+$/, '') || undefined,
    customApiKey: env.CUSTOM_AI_API_KEY?.trim() || undefined,
    customModel: env.CUSTOM_AI_MODEL?.trim() || undefined,
    timeoutMs: Math.max(2_000, Math.min(90_000, Number(env.AI_ROUTER_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS)),
  };
}

function safeHost(urlStr?: string): string | undefined {
  if (!urlStr) return undefined;
  try {
    return new URL(urlStr).hostname;
  } catch {
    return undefined;
  }
}

/** Lista o estado sanitizado dos provedores sem nunca expor chaves de API. */
export function listAiProviderStatuses(config: AiRouterConfig = getAiRouterConfig()): AiProviderStatus[] {
  const customValidUrl = config.customBaseUrl
    ? validateSafeOutboundHttpsUrl(config.customBaseUrl)
    : null;
  return [
    {
      providerId: 'nvidia_nim_primary',
      label: 'NVIDIA NIM — Nemotron Super VL',
      role: 'principal',
      model: config.nvidiaPrimaryModel,
      configured: Boolean(config.nvidiaApiKey),
      endpointHost: safeHost(config.nvidiaBaseUrl),
      notes: 'Modelo multimodal principal (texto, documentos e imagens) via NVIDIA NIM.',
    },
    {
      providerId: 'nvidia_nim_fast',
      label: 'NVIDIA NIM — Nemotron Nano (rápido)',
      role: 'fallback_rapido',
      model: config.nvidiaFastModel,
      configured: Boolean(config.nvidiaApiKey),
      endpointHost: safeHost(config.nvidiaBaseUrl),
      notes: 'Fallback rápido acionado sequencialmente se o principal falhar tecnicamente.',
    },
    {
      providerId: 'gemini_secondary',
      label: 'Gemini — Fallback secundário',
      role: 'fallback_secundario',
      model: config.geminiModel,
      configured: Boolean(config.geminiApiKey),
      endpointHost: 'generativelanguage.googleapis.com',
      notes: 'Segunda camada independente de provedor caso NVIDIA NIM não responda ou retorne saída inválida.',
    },
    {
      providerId: 'custom_openai_compatible',
      label: 'Endpoint compatível OpenAI',
      role: 'fallback_adicional',
      model: config.customModel || 'nao_configurado',
      configured: Boolean(customValidUrl && config.customApiKey && config.customModel),
      endpointHost: customValidUrl?.hostname,
      notes: 'Fallback adicional configurável via CUSTOM_AI_BASE_URL, CUSTOM_AI_API_KEY e CUSTOM_AI_MODEL.',
    },
  ];
}

export interface AiModelCallInput {
  systemInstruction: string;
  userPrompt: string;
  expectJson?: boolean;
  jsonSchema?: Record<string, unknown>;
  timeoutMs: number;
}

export interface AiModelCallOutput {
  text: string;
}

export type AiModelExecutor = (
  providerId: AiProviderId,
  model: string,
  input: AiModelCallInput,
  config: AiRouterConfig,
) => Promise<AiModelCallOutput>;

export class AiProviderError extends Error {
  readonly reason: AiFailureReason;
  readonly httpStatus?: number;

  constructor(reason: AiFailureReason, message: string, httpStatus?: number) {
    super(message);
    this.name = 'AiProviderError';
    this.reason = reason;
    this.httpStatus = httpStatus;
  }
}

export function safeParseJsonObjectStrict(raw: string): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'string') return null;
  let candidate = raw.trim();
  // Strip optional markdown JSON code fence emitted by some OpenAI-compatible models
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(candidate);
  if (fenceMatch) {
    candidate = fenceMatch[1].trim();
  }
  try {
    const parsed: unknown = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function extractNormalizedNumbers(text: string): number[] {
  const values: number[] = [];
  const regex = /(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const intPart = match[1].replace(/\./g, '');
    const decPart = match[2] ? `.${match[2]}` : '';
    const num = Number(`${intPart}${decPart}`);
    if (Number.isFinite(num)) values.push(num);
  }
  // Also collect dotted decimals like 125000.50 from JSON payloads
  const dotRegex = /\b\d+(?:\.\d{1,2})\b/g;
  while ((match = dotRegex.exec(text)) !== null) {
    const num = Number(match[0]);
    if (Number.isFinite(num)) values.push(num);
  }
  return values;
}

export interface GroundingValidationOptions {
  /** Texto integral das evidências e do contexto autorizado enviado ao modelo. */
  authorizedSourceText: string;
  /** Lista explícita de códigos de amostras válidas (ex.: ["A1", "A2"]). */
  allowedSampleCodes?: string[];
  /** Se true, bloqueia valores monetários R$ ausentes da fonte autorizada. */
  rejectUnlistedCurrency?: boolean;
}

export interface GroundingValidationResult {
  valid: boolean;
  issues: string[];
}

/**
 * Valida determinísticamente se a saída do modelo não fabricou valores monetários
 * nem códigos de amostras inexistentes nas evidências fornecidas.
 */
export function validateGroundedResponse(
  outputText: string,
  options: GroundingValidationOptions,
): GroundingValidationResult {
  const issues: string[] = [];
  const sourceNorm = (options.authorizedSourceText || '').toLowerCase();

  if (options.rejectUnlistedCurrency) {
    const sourceNums = extractNormalizedNumbers(options.authorizedSourceText || '');
    const brlRegex = /R\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?/gi;
    let m: RegExpExecArray | null;
    while ((m = brlRegex.exec(outputText)) !== null) {
      const intPart = m[1].replace(/\./g, '');
      const decPart = m[2] ? `.${m[2]}` : '';
      const val = Number(`${intPart}${decPart}`);
      if (!Number.isFinite(val) || val === 0) continue;
      const matchesSource = sourceNums.some((sn) => {
        if (sn === 0) return false;
        return Math.abs(sn - val) <= Math.max(1, Math.abs(sn) * 0.005);
      });
      if (!matchesSource) {
        issues.push(`Valor monetário não respaldado pelas evidências fornecidas: ${m[0].trim()}`);
      }
    }
  }

  if (options.allowedSampleCodes && options.allowedSampleCodes.length > 0) {
    const allowedSet = new Set(options.allowedSampleCodes.map((c) => c.trim().toUpperCase()));
    const codeRegex = /\b(?:AM|AMOSTRA)[-\s]?0*(\d{1,3})\b/gi;
    let m: RegExpExecArray | null;
    while ((m = codeRegex.exec(outputText)) !== null) {
      const rawToken = m[0].replace(/\s+/g, '').toUpperCase();
      const numeric = m[1];
      const matchesAny =
        allowedSet.has(rawToken) ||
        allowedSet.has(`A${numeric}`) ||
        allowedSet.has(`AM-${numeric}`) ||
        allowedSet.has(`AM-${numeric.padStart(2, '0')}`) ||
        Array.from(allowedSet).some((code) => code.endsWith(numeric) && sourceNorm.includes(code.toLowerCase()));
      if (!matchesAny) {
        issues.push(`Referência a amostra inexistente nas evidências: ${m[0].trim()}`);
      }
    }
  }

  return { valid: issues.length === 0, issues };
}

async function callOpenAiCompatibleChat(
  baseUrl: string,
  apiKey: string,
  model: string,
  input: AiModelCallInput,
): Promise<AiModelCallOutput> {
  const endpoint = validateSafeOutboundHttpsUrl(`${baseUrl}/chat/completions`);
  if (!endpoint) {
    throw new AiProviderError('network_error', 'URL do provedor de IA inválida ou bloqueada por política SSRF.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs);

  try {
    const bodyPayload: Record<string, unknown> = {
      model,
      messages: [
        { role: 'system', content: input.systemInstruction },
        { role: 'user', content: input.userPrompt },
      ],
      temperature: 0.1,
      max_tokens: 2048,
    };
    if (input.expectJson) {
      bodyPayload.response_format = { type: 'json_object' };
    }

    const res = await fetch(endpoint.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(bodyPayload),
      redirect: 'error',
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new AiProviderError('http_error', `HTTP ${res.status} retornado pelo provedor.`, res.status);
    }

    let data: {
      choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
    };
    try {
      data = (await res.json()) as typeof data;
    } catch {
      throw new AiProviderError('invalid_json', 'Resposta HTTP não contém JSON válido.');
    }

    const rawContent = data?.choices?.[0]?.message?.content;
    const text =
      typeof rawContent === 'string'
        ? rawContent.trim()
        : Array.isArray(rawContent)
          ? rawContent
              .map((part) => (part && typeof part.text === 'string' ? part.text : ''))
              .join('\n')
              .trim()
          : '';

    if (!text) {
      throw new AiProviderError('empty_response', 'Provedor retornou conteúdo vazio.');
    }
    return { text };
  } catch (err) {
    if (err instanceof AiProviderError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AiProviderError('timeout', `Tempo limite excedido (${input.timeoutMs}ms).`);
    }
    throw new AiProviderError('network_error', err instanceof Error ? err.message : 'Erro de rede.');
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiFallback(
  apiKey: string,
  model: string,
  input: AiModelCallInput,
): Promise<AiModelCallOutput> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    setTimeout(() => reject(new AiProviderError('timeout', `Tempo limite excedido (${input.timeoutMs}ms).`)), input.timeoutMs);
  });

  const callPromise = ai.interactions.create({
    model,
    system_instruction: input.systemInstruction,
    input: input.userPrompt,
    ...(input.expectJson && input.jsonSchema
      ? {
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: input.jsonSchema,
          },
        }
      : {}),
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  try {
    const interaction = await Promise.race([callPromise, timeoutPromise]);
    const text = interaction.output_text?.trim() || '';
    if (!text) {
      throw new AiProviderError('empty_response', 'Gemini retornou conteúdo vazio.');
    }
    return { text };
  } catch (err) {
    if (err instanceof AiProviderError) throw err;
    const msg = err instanceof Error ? err.message : 'Erro desconhecido no provedor Gemini.';
    throw new AiProviderError('http_error', msg);
  }
}

export const defaultAiModelExecutor: AiModelExecutor = async (providerId, model, input, config) => {
  switch (providerId) {
    case 'nvidia_nim_primary':
    case 'nvidia_nim_fast':
      if (!config.nvidiaApiKey) {
        throw new AiProviderError('not_configured', 'NVIDIA_API_KEY não configurada.');
      }
      return callOpenAiCompatibleChat(config.nvidiaBaseUrl, config.nvidiaApiKey, model, input);
    case 'gemini_secondary':
      if (!config.geminiApiKey) {
        throw new AiProviderError('not_configured', 'GEMINI_API_KEY não configurada.');
      }
      return callGeminiFallback(config.geminiApiKey, model, input);
    case 'custom_openai_compatible':
      if (!config.customBaseUrl || !config.customApiKey || !config.customModel) {
        throw new AiProviderError('not_configured', 'Provedor OpenAI-compatível adicional não configurado.');
      }
      return callOpenAiCompatibleChat(config.customBaseUrl, config.customApiKey, model, input);
  }
};

export interface AiRouterRequest {
  task: string;
  systemInstruction: string;
  userPrompt: string;
  /** Quando true, short-circuita com insufficient_evidence se evidenceCount === 0 (nunca chama fallback). */
  requireEvidence?: boolean;
  evidenceCount: number;
  evidenceIds?: string[];
  expectJson?: boolean;
  requiredJsonFields?: string[];
  jsonSchema?: Record<string, unknown>;
  groundingValidation?: GroundingValidationOptions;
  customValidator?: (text: string, parsedJson: Record<string, unknown> | null) => GroundingValidationResult;
  /** Ordem de execução explícita (padrão: Principal -> Rápido -> Gemini -> Adicional). */
  providerOrder?: AiProviderId[];
}

export interface AiRouterResult {
  status: AiExecutionStatus;
  text?: string;
  parsedJson?: Record<string, unknown>;
  selectedProviderId?: AiProviderId;
  selectedModel?: string;
  usedFallback: boolean;
  attempts: AiModelAttempt[];
  validationIssues: string[];
  errorMessage?: string;
}

const DEFAULT_PROVIDER_ORDER: AiProviderId[] = [
  'nvidia_nim_primary',
  'nvidia_nim_fast',
  'gemini_secondary',
  'custom_openai_compatible',
];

function resolveModelForProvider(providerId: AiProviderId, config: AiRouterConfig): string {
  switch (providerId) {
    case 'nvidia_nim_primary':
      return config.nvidiaPrimaryModel;
    case 'nvidia_nim_fast':
      return config.nvidiaFastModel;
    case 'gemini_secondary':
      return config.geminiModel;
    case 'custom_openai_compatible':
      return config.customModel || 'nao_configurado';
  }
}

function isProviderConfigured(providerId: AiProviderId, config: AiRouterConfig): boolean {
  switch (providerId) {
    case 'nvidia_nim_primary':
    case 'nvidia_nim_fast':
      return Boolean(config.nvidiaApiKey);
    case 'gemini_secondary':
      return Boolean(config.geminiApiKey);
    case 'custom_openai_compatible':
      return Boolean(
        config.customBaseUrl &&
          validateSafeOutboundHttpsUrl(config.customBaseUrl) &&
          config.customApiKey &&
          config.customModel,
      );
  }
}

/**
 * Executa a cadeia sequencial de modelos com validação estrita de contrato e evidência.
 * Regra inegociável: falta de evidência NÃO é falha de modelo — nenhum fallback é acionado.
 */
export async function runAiModelRouter(
  request: AiRouterRequest,
  options?: {
    config?: AiRouterConfig;
    executor?: AiModelExecutor;
  },
): Promise<AiRouterResult> {
  const config = options?.config ?? getAiRouterConfig();
  const executor = options?.executor ?? defaultAiModelExecutor;
  const order = request.providerOrder ?? DEFAULT_PROVIDER_ORDER;

  // Regra crítica: falta de evidência nunca aciona fallback de modelo.
  if (request.requireEvidence && request.evidenceCount <= 0) {
    return {
      status: 'insufficient_evidence',
      usedFallback: false,
      attempts: [],
      validationIssues: ['Nenhuma evidência persistida foi encontrada para fundamentar esta análise.'],
      errorMessage:
        'Evidências insuficientes no banco de dados. Execute uma nova pesquisa de mercado ou registre documentos antes de acionar a IA.',
    };
  }

  const attempts: AiModelAttempt[] = [];
  const allValidationIssues: string[] = [];
  let executedAttemptCount = 0;

  for (let i = 0; i < order.length; i++) {
    const providerId = order[i];
    const model = resolveModelForProvider(providerId, config);

    if (!isProviderConfigured(providerId, config)) {
      attempts.push({
        providerId,
        model,
        order: i + 1,
        status: 'skipped',
        failureReason: 'not_configured',
        elapsedMs: 0,
        detail: 'Credenciais não configuradas neste ambiente.',
      });
      continue;
    }

    executedAttemptCount++;
    const t0 = Date.now();
    try {
      const response = await executor(
        providerId,
        model,
        {
          systemInstruction: request.systemInstruction,
          userPrompt: request.userPrompt,
          expectJson: request.expectJson,
          jsonSchema: request.jsonSchema,
          timeoutMs: config.timeoutMs,
        },
        config,
      );

      const text = (response?.text ?? '').trim();
      if (!text) {
        attempts.push({
          providerId,
          model,
          order: i + 1,
          status: 'failed',
          failureReason: 'empty_response',
          elapsedMs: Date.now() - t0,
          detail: 'Resposta vazia.',
        });
        continue;
      }

      let parsedJson: Record<string, unknown> | undefined;
      if (request.expectJson) {
        const parsed = safeParseJsonObjectStrict(text);
        if (!parsed) {
          attempts.push({
            providerId,
            model,
            order: i + 1,
            status: 'failed',
            failureReason: 'invalid_json',
            elapsedMs: Date.now() - t0,
            detail: 'Saída não é um objeto JSON válido.',
          });
          continue;
        }
        if (request.requiredJsonFields && request.requiredJsonFields.length > 0) {
          const missing = request.requiredJsonFields.filter(
            (field) => !(field in parsed) || parsed[field] === undefined || parsed[field] === null,
          );
          if (missing.length > 0) {
            attempts.push({
              providerId,
              model,
              order: i + 1,
              status: 'failed',
              failureReason: 'missing_required_fields',
              elapsedMs: Date.now() - t0,
              detail: `Campos obrigatórios ausentes: ${missing.join(', ')}`,
            });
            continue;
          }
        }
        parsedJson = parsed;
      }

      if (request.groundingValidation) {
        const grounding = validateGroundedResponse(text, request.groundingValidation);
        if (!grounding.valid) {
          allValidationIssues.push(...grounding.issues);
          attempts.push({
            providerId,
            model,
            order: i + 1,
            status: 'failed',
            failureReason: 'validation_failed',
            elapsedMs: Date.now() - t0,
            detail: grounding.issues.slice(0, 2).join(' | ').slice(0, 240),
          });
          continue;
        }
      }

      if (request.customValidator) {
        const custom = request.customValidator(text, parsedJson ?? null);
        if (!custom.valid) {
          allValidationIssues.push(...custom.issues);
          attempts.push({
            providerId,
            model,
            order: i + 1,
            status: 'failed',
            failureReason: 'validation_failed',
            elapsedMs: Date.now() - t0,
            detail: custom.issues.slice(0, 2).join(' | ').slice(0, 240),
          });
          continue;
        }
      }

      attempts.push({
        providerId,
        model,
        order: i + 1,
        status: 'success',
        elapsedMs: Date.now() - t0,
      });

      return {
        status: 'success',
        text,
        parsedJson,
        selectedProviderId: providerId,
        selectedModel: model,
        usedFallback: i > 0,
        attempts,
        validationIssues: [],
      };
    } catch (err) {
      const failureReason: AiFailureReason =
        err instanceof AiProviderError ? err.reason : 'network_error';
      const httpStatus = err instanceof AiProviderError ? err.httpStatus : undefined;
      const detail = err instanceof Error ? err.message.slice(0, 220) : 'Falha técnica desconhecida.';
      attempts.push({
        providerId,
        model,
        order: i + 1,
        status: 'failed',
        failureReason,
        httpStatus,
        elapsedMs: Date.now() - t0,
        detail,
      });
    }
  }

  return {
    status: 'all_models_failed',
    usedFallback: executedAttemptCount > 1,
    attempts,
    validationIssues: Array.from(new Set(allValidationIssues)).slice(0, 20),
    errorMessage:
      executedAttemptCount === 0
        ? 'Nenhum provedor de IA está configurado neste ambiente. Os dados da pesquisa e do trabalho permanecem preservados.'
        : 'Todos os modelos configurados falharam ou foram rejeitados na validação. Os dados da pesquisa permanecem preservados.',
  };
}
