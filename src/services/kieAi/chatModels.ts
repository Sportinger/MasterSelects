/**
 * Kie.ai chat models the editor offers, checked 2026-12-11 against docs.kie.ai/market/claude/*,
 * market/chat/*, market/grok/* and the price list (kie.ai/pricing).
 * Shared by the hosted chat route and the chat model picker.
 */
export type KieChatProtocol = 'claude-messages' | 'openai-responses';

export interface KieChatModelContract {
  id: string;
  label: string;
  protocol: KieChatProtocol;
  endpoint: '/claude/v1/messages' | '/codex/v1/responses' | '/grok/v1/responses';
  supportsReasoning: boolean;
  supportsTemperature: boolean;
  supportsTools: boolean;
  /**
   * Hosted credits for one round when Kie returns no `credits_consumed`
   * (relative to Kie's per-token price; exact usage × 6 is charged otherwise).
   */
  fallbackRoundCredits: number;
}

const responses = (
  id: string,
  label: string,
  fallbackRoundCredits: number,
  endpoint: KieChatModelContract['endpoint'] = '/codex/v1/responses',
): KieChatModelContract => ({
  endpoint,
  fallbackRoundCredits,
  id,
  label,
  protocol: 'openai-responses',
  supportsReasoning: true,
  supportsTemperature: false,
  supportsTools: true,
});

const claude = (id: string, label: string, fallbackRoundCredits: number, supportsTools = true): KieChatModelContract => ({
  endpoint: '/claude/v1/messages',
  fallbackRoundCredits,
  id,
  label,
  protocol: 'claude-messages',
  supportsReasoning: false,
  supportsTemperature: true,
  supportsTools,
});

/** Picker order: default first, then GPT, Claude, Grok. */
export const KIE_CHAT_MODELS: readonly KieChatModelContract[] = [
  responses('gpt-5-6-terra', 'GPT 5.6 Terra', 5),
  responses('gpt-5-6-luna', 'GPT 5.6 Luna', 3),
  responses('gpt-5-6-sol', 'GPT 5.6 Sol', 8),
  responses('gpt-6-1-terra', 'GPT 6.1 Terra', 3),
  responses('gpt-6-1-sol', 'GPT 6.1 Sol', 5),
  responses('gpt-6-2-sol', 'GPT 6.2 Sol', 5),
  responses('gpt-6-2-astra', 'GPT 6.2 Astra', 10),
  claude('claude-opus-5-5', 'Claude Opus 5.5', 8),
  claude('claude-sonnet-5-5', 'Claude Sonnet 5.5', 5),
  claude('claude-haiku-5-5', 'Claude Haiku 5.5', 3),
  claude('claude-fable-5', 'Claude Fable 5', 10, false),
  responses('grok-4-7', 'Grok 4.7', 5, '/grok/v1/responses'),
];

/**
 * Chat models Kie retired (code 410) or that newer, cheaper models replace.
 * Stored settings and running conversations keep working on the successor.
 */
export const RETIRED_KIE_CHAT_MODELS: Readonly<Record<string, string>> = {
  'gpt-5-5': 'gpt-6-1-sol',
  'gpt-5-4': 'gpt-6-1-sol',
  'claude-opus-4-8': 'claude-opus-5-5',
  'claude-sonnet-5': 'claude-sonnet-5-5',
};

export function resolveKieChatModelId(model: string): string {
  return RETIRED_KIE_CHAT_MODELS[model] ?? model;
}

export function getKieChatModelContract(model: string): KieChatModelContract | undefined {
  const id = resolveKieChatModelId(model);
  return KIE_CHAT_MODELS.find((candidate) => candidate.id === id);
}
