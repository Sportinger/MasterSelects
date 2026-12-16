import {
  KIE_CHAT_MODELS,
  getKieChatModelContract,
  type KieChatModelContract,
  type KieChatProtocol,
} from '../../../src/services/kieAi/chatModels';
import type { Env } from '../env';

const KIE_CHAT_BASE_URL = 'https://api.kie.ai';
const KIE_CHAT_MAX_TOOLS = 128;

export type { KieChatProtocol };

export interface KieChatModelCapability {
  id: string;
  label: string;
  protocol: KieChatProtocol;
  supportsReasoning: boolean;
  supportsTemperature: boolean;
  supportsTools: boolean;
}

export interface HostedKieChatRequest {
  auditInput: unknown;
  messageCount: number;
  model: string;
  protocol: KieChatProtocol;
  providerBody: Record<string, unknown>;
  stream: boolean;
}

function toCapability(contract: KieChatModelContract): KieChatModelCapability {
  return {
    id: contract.id,
    label: contract.label,
    protocol: contract.protocol,
    supportsReasoning: contract.supportsReasoning,
    supportsTemperature: contract.supportsTemperature,
    supportsTools: contract.supportsTools,
  };
}

const RESPONSE_BODY_KEYS = [
  'include',
  'input',
  'instructions',
  'max_output_tokens',
  'reasoning',
  'store',
  'text',
  'tool_choice',
  'tools',
] as const;

const CLAUDE_BODY_KEYS = [
  'max_tokens',
  'messages',
  'system',
  'temperature',
  'thinkingFlag',
  'tool_choice',
  'tools',
  'top_p',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function copyDefinedFields(
  source: Record<string, unknown>,
  keys: readonly string[],
): Record<string, unknown> {
  const target: Record<string, unknown> = {};
  for (const key of keys) {
    if (source[key] !== undefined) {
      target[key] = source[key];
    }
  }
  return target;
}

function capProviderTools(body: Record<string, unknown>): void {
  if (Array.isArray(body.tools) && body.tools.length > KIE_CHAT_MAX_TOOLS) {
    body.tools = body.tools.slice(0, KIE_CHAT_MAX_TOOLS);
  }
}

function getKieAiKey(env: Env): string {
  const apiKey = env.KIEAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('KIEAI_API_KEY is not configured');
  }
  return apiKey;
}

function readProviderError(payload: unknown, status: number): string {
  if (isRecord(payload)) {
    if (typeof payload.message === 'string' && payload.message.trim()) {
      return payload.message;
    }
    if (typeof payload.msg === 'string' && payload.msg.trim()) {
      return payload.msg;
    }
    if (typeof payload.error === 'string' && payload.error.trim()) {
      return payload.error;
    }
    if (isRecord(payload.error) && typeof payload.error.message === 'string') {
      return payload.error.message;
    }
  }
  return `Kie.ai chat request failed with status ${status}`;
}

/** Retired model ids resolve to their successor (for example gpt-5-5 → gpt-6-1-sol). */
export function getKieChatModelCapability(model: string): KieChatModelCapability | null {
  const contract = getKieChatModelContract(model);
  return contract ? toCapability(contract) : null;
}

export function getKieChatCapabilities(): KieChatModelCapability[] {
  return KIE_CHAT_MODELS.map(toCapability);
}

export function normalizeHostedKieChatRequest(body: unknown): HostedKieChatRequest | null {
  if (!isRecord(body) || typeof body.model !== 'string') {
    return null;
  }

  const spec = getKieChatModelContract(body.model.trim());
  if (!spec || (body.protocol !== undefined && body.protocol !== spec.protocol)) {
    return null;
  }
  const model = spec.id;

  if (spec.protocol === 'openai-responses') {
    if (!Array.isArray(body.input) || body.input.length === 0) {
      return null;
    }
    const providerBody = copyDefinedFields(body, RESPONSE_BODY_KEYS);
    providerBody.model = model;
    providerBody.stream = false;
    capProviderTools(providerBody);
    return {
      auditInput: {
        input: providerBody.input,
        instructions: providerBody.instructions,
      },
      messageCount: body.input.length,
      model,
      protocol: spec.protocol,
      providerBody,
      stream: body.stream === true,
    };
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return null;
  }
  const providerBody = copyDefinedFields(body, CLAUDE_BODY_KEYS);
  providerBody.model = model;
  providerBody.stream = false;
  capProviderTools(providerBody);
  if (!spec.supportsTools) {
    delete providerBody.tools;
    delete providerBody.tool_choice;
  }
  return {
    auditInput: {
      messages: providerBody.messages,
      system: providerBody.system,
    },
    messageCount: body.messages.length,
    model,
    protocol: spec.protocol,
    providerBody,
    stream: body.stream === true,
  };
}

export async function runHostedKieChatCompletion(
  env: Env,
  request: HostedKieChatRequest,
): Promise<unknown> {
  const spec = getKieChatModelContract(request.model);
  if (!spec) {
    throw new Error(`Unsupported Kie.ai chat model: ${request.model}`);
  }

  const response = await fetch(`${KIE_CHAT_BASE_URL}${spec.endpoint}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getKieAiKey(env)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(request.providerBody),
  });
  const responseText = await response.text();
  let payload: unknown = null;

  try {
    payload = responseText ? JSON.parse(responseText) : null;
  } catch {
    payload = {
      error: {
        message: responseText.slice(0, 500),
      },
    };
  }

  if (!response.ok) {
    throw new Error(readProviderError(payload, response.status));
  }
  // Kie may answer HTTP 200 with `{ code, msg }` (for example code 410 for a retired model).
  if (isRecord(payload) && typeof payload.code === 'number' && payload.code >= 400) {
    throw new Error(readProviderError(payload, payload.code));
  }
  return payload;
}
