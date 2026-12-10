/**
 * Hermes Agent client for the SmartStock aggregate analytics interpreter.
 */

import { randomUUID } from 'node:crypto';
import type { HermesConfig } from './config.js';
import { buildInsightPrompt } from './prompts.js';
import { validateAiInsightResponse } from './validator.js';
import { INSIGHT_SECTION_KEYS, type AiInsightContent, type SafeInsightPayload } from './types.js';

const INSIGHT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    interpretations: {
      type: 'object',
      properties: Object.fromEntries(INSIGHT_SECTION_KEYS.map((key) => [key, { type: 'string' }])),
      required: [...INSIGHT_SECTION_KEYS],
      additionalProperties: false,
    },
    recommendations: { type: 'array', items: { type: 'string' } },
    risks: { type: 'array', items: { type: 'string' } },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
  },
  required: ['summary', 'interpretations', 'recommendations', 'risks', 'confidence'],
  additionalProperties: false,
} as const;

type FetchLike = typeof fetch;

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [first, second] = parts;
  return first === 10
    || first === 127
    || (first === 172 && second >= 16 && second <= 31)
    || (first === 192 && second === 168);
}

function assertSafeBaseUrl(baseUrl: string): URL {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error('Hermes API base URL must be a valid URL');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('Hermes API base URL must not include credentials, query parameters, or fragments');
  }
  if (url.protocol === 'https:') return url;
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (url.protocol === 'http:' && (hostname === 'localhost' || hostname === '::1' || isPrivateIpv4(hostname))) return url;
  throw new Error('Hermes API must use HTTPS or a loopback/private HTTP address');
}

function parseMessageContent(data: unknown): unknown {
  const content = (data as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') return null;
  try {
    return JSON.parse(content);
  } catch {
    return null;
  }
}

export async function callHermesInsight(
  payload: SafeInsightPayload | Record<string, unknown>,
  config: Required<HermesConfig>,
  fetchImpl: FetchLike = fetch,
): Promise<AiInsightContent> {
  const baseUrl = assertSafeBaseUrl(config.baseUrl);
  const endpoint = new URL('chat/completions', `${baseUrl.toString().replace(/\/+$/, '')}/`).toString();
  const body = {
    model: config.model,
    messages: [
      {
        role: 'system',
        content: `Interpret only the aggregate SmartStock analytics supplied in the request. Speak plainly to a shop owner with everyday words, short sentences, and practical advice. Explain selected date-range bases, separate units and movement directions, the current inventory snapshot, the selected movement period and cutoff, and forecast coverage. Explain that an estimate unavailable for insufficient history or missing unit classification is not zero demand. Do not invent facts or identifying details, combine unlike units, request records, or call tools. Recorded receipt costs reflect priced receipts only, exclude unpriced receipts, and are not a complete acquisition-expenditure total. Inventory values based on reference selling prices are estimates, not actual procurement or acquisition expenditures. Return only valid JSON with exactly these top-level keys: summary, interpretations, recommendations, risks, confidence. The interpretations object must contain exactly these keys and no others: ${INSIGHT_SECTION_KEYS.join(', ')}. Each interpretation must be a non-empty string no longer than 500 characters.`,
      },
      { role: 'user', content: buildInsightPrompt(payload as SafeInsightPayload) },
    ],
    temperature: 0.2,
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'smartstock_analytics_insight', strict: true, schema: INSIGHT_RESPONSE_SCHEMA },
    },
    tools: [],
    tool_choice: 'none',
  };
  const idempotencyKey = randomUUID();

  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${config.apiKey}`,
      'idempotency-key': `smartstock-${idempotencyKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`Hermes API request failed with status ${response.status}`);
  const validated = validateAiInsightResponse(parseMessageContent(await response.json()));
  if (!validated) throw new Error('Hermes API response failed validation');
  return validated;
}
