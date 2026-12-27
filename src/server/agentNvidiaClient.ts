import { safeParseJsonObjectStrict } from './aiRouter.ts';
import { validateSafeOutboundHttpsUrl } from './marketResearch.ts';

export const NVIDIA_DEFAULT_BASE_URL = 'https://integrate.api.nvidia.com/v1';
export const NVIDIA_PRIMARY_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
export const NVIDIA_FAST_MODEL = 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';

export interface NvidiaGatewayResult {
  status: 'success' | 'not_configured' | 'failed';
  text?: string;
  parsedJson?: Record<string, unknown>;
  model?: string;
  usedFastFallback: boolean;
  elapsedMs: number;
  error?: string;
}

export interface NvidiaProviderInfo {
  provider: 'nvidia_nim';
  configured: boolean;
  primaryModel: string;
  fastModel: string;
  endpointHost: string;
  geminiFallbackEnabled: false;
}

export function getNvidiaProviderInfo(env: NodeJS.ProcessEnv = process.env): NvidiaProviderInfo {
  const baseUrl = (env.NVIDIA_BASE_URL?.trim() || NVIDIA_DEFAULT_BASE_URL).replace(/\/+$/, '');
  let host = 'integrate.api.nvidia.com';
  try {
    host = new URL(baseUrl).hostname;
  } catch {
    // keep default
  }
  return {
    provider: 'nvidia_nim',
    configured: Boolean(env.NVIDIA_API_KEY?.trim()),
    primaryModel: env.NVIDIA_PRIMARY_MODEL?.trim() || NVIDIA_PRIMARY_MODEL,
    fastModel: env.NVIDIA_FAST_FALLBACK_MODEL?.trim() || NVIDIA_FAST_MODEL,
    endpointHost: host,
    geminiFallbackEnabled: false,
  };
}

/**
 * Gateway centralizado EXCLUSIVAMENTE NVIDIA NIM / Nemotron para o sistema multiagente.
 * Regra inegociável: não introduz Gemini como fallback.
 */
export async function callNvidiaAgentModel(params: {
  systemInstruction: string;
  userPrompt: string;
  expectJson?: boolean;
  timeoutMs?: number;
  maxTokens?: number;
  images?: Array<{ dataUrl: string; detail?: 'low' | 'high' }>;
  env?: NodeJS.ProcessEnv;
}): Promise<NvidiaGatewayResult> {
  const env = params.env ?? process.env;
  const apiKey = env.NVIDIA_API_KEY?.trim();
  const baseUrl = (env.NVIDIA_BASE_URL?.trim() || NVIDIA_DEFAULT_BASE_URL).replace(/\/+$/, '');
  const primaryModel = env.NVIDIA_PRIMARY_MODEL?.trim() || NVIDIA_PRIMARY_MODEL;
  const fastModel = env.NVIDIA_FAST_FALLBACK_MODEL?.trim() || NVIDIA_FAST_MODEL;
  const timeoutMs = Math.max(4_000, Math.min(50_000, params.timeoutMs ?? 24_000));

  const t0 = Date.now();
  if (!apiKey) {
    return {
      status: 'not_configured',
      usedFastFallback: false,
      elapsedMs: Date.now() - t0,
      error: 'NVIDIA_API_KEY não configurada neste ambiente do servidor.',
    };
  }

  const endpoint = validateSafeOutboundHttpsUrl(`${baseUrl}/chat/completions`);
  if (!endpoint) {
    return {
      status: 'failed',
      usedFastFallback: false,
      elapsedMs: Date.now() - t0,
      error: 'Endpoint NVIDIA NIM bloqueado pela política de saída HTTPS.',
    };
  }

  const modelsToTry = [primaryModel, ...(fastModel && fastModel !== primaryModel ? [fastModel] : [])];
  let lastError = 'Falha ao consultar NVIDIA NIM.';

  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const bodyPayload: Record<string, unknown> = {
        model,
        messages: [
          { role: 'system', content: params.systemInstruction },
          {
            role: 'user',
            content: params.images?.length
              ? [
                  { type: 'text', text: params.userPrompt },
                  ...params.images.map((image) => ({
                    type: 'image_url',
                    image_url: { url: image.dataUrl, ...(image.detail ? { detail: image.detail } : {}) },
                  })),
                ]
              : params.userPrompt,
          },
        ],
        temperature: 0.15,
        max_tokens: params.maxTokens ?? 2048,
        stream: false,
        chat_template_kwargs: { enable_thinking: false },
      };
      if (params.expectJson) {
        bodyPayload.response_format = { type: 'json_object' };
      }

      const res = await fetch(endpoint.toString(), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(bodyPayload),
        redirect: 'error',
        signal: controller.signal,
      });

      if (!res.ok) {
        lastError = `NVIDIA NIM HTTP ${res.status} (${model}).`;
        continue;
      }

      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
      };
      const raw = payload.choices?.[0]?.message?.content;
      const text =
        typeof raw === 'string'
          ? raw.trim()
          : Array.isArray(raw)
            ? raw.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('\n').trim()
            : '';

      if (!text) {
        lastError = `NVIDIA NIM retornou resposta vazia (${model}).`;
        continue;
      }

      if (params.expectJson) {
        const parsed = safeParseJsonObjectStrict(text);
        if (!parsed) {
          lastError = `NVIDIA NIM retornou JSON inválido (${model}).`;
          continue;
        }
        return {
          status: 'success',
          text,
          parsedJson: parsed,
          model,
          usedFastFallback: i > 0,
          elapsedMs: Date.now() - t0,
        };
      }

      return {
        status: 'success',
        text,
        model,
        usedFastFallback: i > 0,
        elapsedMs: Date.now() - t0,
      };
    } catch (err) {
      lastError =
        err instanceof Error && err.name === 'AbortError'
          ? `Tempo limite excedido no NVIDIA NIM (${model}).`
          : err instanceof Error
            ? err.message.slice(0, 200)
            : 'Erro desconhecido no gateway NVIDIA NIM.';
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    status: 'failed',
    usedFastFallback: modelsToTry.length > 1,
    elapsedMs: Date.now() - t0,
    error: lastError,
  };
}
