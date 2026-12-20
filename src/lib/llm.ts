/**
 * Provider-Independent Server-Side LLM Client
 * Primary cloud provider: Groq (OpenAI-compatible Chat Completions API)
 * Also supports OpenAI and Google Gemini via environment configuration.
 * Falls back cleanly when unconfigured, timed out, rate-limited, or invalid JSON is returned.
 */

import { z } from 'zod';
import { logEvent } from './logger';

export type LlmProviderName = 'groq' | 'openai' | 'gemini' | 'mock';

export interface LlmConfig {
  provider: LlmProviderName;
  apiKey: string;
  model: string;
  baseUrl: string;
  timeoutMs: number;
  maxRetries: number;
}

export interface StructuredLlmCallOptions<T> {
  systemPrompt: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  temperature?: number;
  maxTokens?: number;
}

export interface StructuredLlmResult<T> {
  ok: true;
  data: T;
  provider: LlmProviderName;
  model: string;
}

export interface StructuredLlmError {
  ok: false;
  reason: 'unconfigured' | 'timeout' | 'rate_limited' | 'http_error' | 'invalid_json' | 'schema_mismatch' | 'network_error';
  message: string;
}

const DEFAULT_MODELS: Record<LlmProviderName, string> = {
  groq: 'openai/gpt-oss-20b',
  openai: 'gpt-4o-mini',
  gemini: 'gemini-1.5-flash',
  mock: 'deterministic-local-v1',
};

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const OPENAI_API_URL = 'https://api.openai.com/v1/chat/completions';

function cleanEnvValue(value: string | undefined): string {
  if (!value) return '';
  return value.trim().replace(/^["']+|["']+$/g, '').trim();
}

export function resolveLlmConfig(env: NodeJS.ProcessEnv = process.env): LlmConfig {
  const rawProvider = cleanEnvValue(env.AI_PROVIDER).toLowerCase();
  const groqKey = cleanEnvValue(env.GROQ_API_KEY);
  const genericKey = cleanEnvValue(env.AI_API_KEY);

  let provider: LlmProviderName = 'mock';
  if (rawProvider === 'groq' || rawProvider.includes('groq') || (!rawProvider && groqKey)) {
    provider = 'groq';
  } else if (rawProvider === 'openai') {
    provider = 'openai';
  } else if (rawProvider === 'gemini') {
    provider = 'gemini';
  } else if (rawProvider !== 'mock' && groqKey) {
    provider = 'groq';
  }

  const apiKey = provider === 'groq' ? groqKey || genericKey : genericKey;
  const model = cleanEnvValue(env.AI_MODEL_NAME) || DEFAULT_MODELS[provider];
  const baseUrl =
    cleanEnvValue(env.AI_BASE_URL) ||
    (provider === 'groq' ? GROQ_API_URL : provider === 'openai' ? OPENAI_API_URL : '');

  const timeoutMs = Math.max(2000, Number(cleanEnvValue(env.AI_TIMEOUT_MS) || 20000));
  const maxRetries = Math.max(0, Math.min(4, Number(cleanEnvValue(env.AI_MAX_RETRIES) || 2)));

  return { provider, apiKey, model, baseUrl, timeoutMs, maxRetries };
}

export function isLlmConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  const cfg = resolveLlmConfig(env);
  return cfg.provider !== 'mock' && cfg.apiKey.length > 0;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return trimmed;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export async function callStructuredLlm<T>(
  options: StructuredLlmCallOptions<T>,
  overrideConfig?: LlmConfig
): Promise<StructuredLlmResult<T> | StructuredLlmError> {
  const cfg = overrideConfig ?? resolveLlmConfig();

  if (cfg.provider === 'mock' || !cfg.apiKey) {
    return {
      ok: false,
      reason: 'unconfigured',
      message: 'No external LLM API key configured; falling back to deterministic local engine.',
    };
  }

  let attempt = 0;
  let lastError: StructuredLlmError = {
    ok: false,
    reason: 'network_error',
    message: 'LLM request did not execute.',
  };

  while (attempt <= cfg.maxRetries) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);

    try {
      let rawText = '';

      if (cfg.provider === 'groq' || cfg.provider === 'openai') {
        const res = await fetch(cfg.baseUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${cfg.apiKey}`,
          },
          body: JSON.stringify({
            model: cfg.model,
            temperature: options.temperature ?? 0.1,
            max_tokens: options.maxTokens ?? 2048,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: options.systemPrompt },
              { role: 'user', content: options.userPrompt },
            ],
          }),
          signal: controller.signal,
        });

        clearTimeout(timer);

        if (res.status === 429) {
          lastError = { ok: false, reason: 'rate_limited', message: `${cfg.provider} rate limit (HTTP 429)` };
          if (attempt < cfg.maxRetries) {
            await sleep(400 * Math.pow(2, attempt));
            attempt++;
            continue;
          }
          return lastError;
        }

        if (!res.ok) {
          lastError = { ok: false, reason: 'http_error', message: `${cfg.provider} returned HTTP ${res.status}` };
          if (res.status >= 500 && attempt < cfg.maxRetries) {
            await sleep(300 * Math.pow(2, attempt));
            attempt++;
            continue;
          }
          return lastError;
        }

        const body = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        rawText = body.choices?.[0]?.message?.content ?? '';
      } else if (cfg.provider === 'gemini') {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: options.systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: options.userPrompt }] }],
            generationConfig: {
              temperature: options.temperature ?? 0.1,
              maxOutputTokens: options.maxTokens ?? 2048,
              responseMimeType: 'application/json',
            },
          }),
          signal: controller.signal,
        });

        clearTimeout(timer);

        if (res.status === 429) {
          lastError = { ok: false, reason: 'rate_limited', message: 'gemini rate limit (HTTP 429)' };
          if (attempt < cfg.maxRetries) {
            await sleep(400 * Math.pow(2, attempt));
            attempt++;
            continue;
          }
          return lastError;
        }

        if (!res.ok) {
          lastError = { ok: false, reason: 'http_error', message: `gemini returned HTTP ${res.status}` };
          if (res.status >= 500 && attempt < cfg.maxRetries) {
            await sleep(300 * Math.pow(2, attempt));
            attempt++;
            continue;
          }
          return lastError;
        }

        const body = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        rawText = body.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(extractJsonObject(rawText));
      } catch {
        return {
          ok: false,
          reason: 'invalid_json',
          message: `${cfg.provider} returned non-JSON content.`,
        };
      }

      const validated = options.schema.safeParse(parsedJson);
      if (!validated.success) {
        return {
          ok: false,
          reason: 'schema_mismatch',
          message: `${cfg.provider} JSON did not match expected schema.`,
        };
      }

      logEvent('info', 'llm_structured_call_ok', {
        provider: cfg.provider,
        model: cfg.model,
        attempt: attempt + 1,
      });

      return {
        ok: true,
        data: validated.data,
        provider: cfg.provider,
        model: cfg.model,
      };
    } catch (error) {
      clearTimeout(timer);
      const isAbort = error instanceof Error && error.name === 'AbortError';
      lastError = {
        ok: false,
        reason: isAbort ? 'timeout' : 'network_error',
        message: isAbort ? `${cfg.provider} request timed out after ${cfg.timeoutMs}ms` : 'Network error calling LLM provider.',
      };
      if (attempt < cfg.maxRetries) {
        await sleep(300 * Math.pow(2, attempt));
        attempt++;
        continue;
      }
      return lastError;
    }
  }

  return lastError;
}
