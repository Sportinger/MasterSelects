import { KIE_CHAT_MODELS, getKieChatModelContract, type KieChatModelContract } from '../kieAi/chatModels';
import type { FlashBoardChatModelOption, FlashBoardChatProvider, FlashBoardChatProviderOption, FlashBoardOpenAiReasoningEffort } from './FlashBoardChatTypes';

export const FLASHBOARD_CHAT_PROVIDERS: FlashBoardChatProviderOption[] = [
  { id: 'kie', label: 'AI' },
];

const KIE_GPT_REASONING_EFFORTS: FlashBoardOpenAiReasoningEffort[] = ['low', 'medium', 'high', 'xhigh'];

function toPickerLabel(contract: KieChatModelContract): string {
  const label = contract.label.replace(/^GPT /, '').replace(/^Claude /, '');
  return contract.supportsTools ? label : `${label} (chat only)`;
}

export const FLASHBOARD_CHAT_MODEL_OPTIONS: Record<FlashBoardChatProvider, FlashBoardChatModelOption[]> = {
  kie: KIE_CHAT_MODELS.map((contract): FlashBoardChatModelOption => ({
    id: contract.id,
    kieProtocol: contract.protocol,
    label: toPickerLabel(contract),
    provider: 'kie',
    supportsTemperature: contract.supportsTemperature,
    supportsTools: contract.supportsTools,
    ...(contract.supportsReasoning
      ? { supportsReasoningEffort: true, reasoningEfforts: KIE_GPT_REASONING_EFFORTS }
      : {}),
  })),
};

export const DEFAULT_FLASHBOARD_CHAT_PROVIDER: FlashBoardChatProvider = 'kie';
export const DEFAULT_FLASHBOARD_CHAT_MODEL = 'gpt-5-6-terra';
export const DEFAULT_FLASHBOARD_OPENAI_REASONING_EFFORT: FlashBoardOpenAiReasoningEffort = 'medium';
export const FLASHBOARD_OPENAI_REASONING_EFFORT_OPTIONS: Array<{
  id: FlashBoardOpenAiReasoningEffort;
  label: string;
}> = [
  { id: 'none', label: 'None' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'xhigh', label: 'XHigh' },
];
export const DEFAULT_FLASHBOARD_CHAT_TEMPERATURE = 0.7;
export const FLASHBOARD_CHAT_MAX_PROVIDER_TOOLS = 128;
/** Output tokens per provider round. 2048 truncated long plans mid-list. */
export const FLASHBOARD_CHAT_MAX_OUTPUT_TOKENS = 32_000;
/**
 * Hosted models get the full tool result. The old 8,000-char cap replaced the
 * whole payload with a sliced prefix, which forced the model to re-read the
 * same timeline in overlapping slices and cost it clip ids mid-list. Hosted
 * context windows are large enough to carry the real thing.
 */
export const FLASHBOARD_CHAT_MAX_TOOL_RESULT_CHARS = Number.POSITIVE_INFINITY;
export function getFlashBoardChatCreditCost(model: string): number {
  return getKieChatModelContract(model)?.fallbackRoundCredits ?? 5;
}

export function getFlashBoardChatCreditLabel(_model: string): string {
  return 'usage × 6';
}

export function clampTemperature(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_FLASHBOARD_CHAT_TEMPERATURE;
  }

  return Math.max(0, Math.min(2, Math.round(value * 10) / 10));
}

export function isTemperatureSupported(provider: FlashBoardChatProvider, model: string): boolean {
  const option = FLASHBOARD_CHAT_MODEL_OPTIONS[provider].find((candidate) => candidate.id === model);
  return option?.supportsTemperature ?? false;
}

export function isOpenAiReasoningEffortSupported(model: string): boolean {
  const option = FLASHBOARD_CHAT_MODEL_OPTIONS.kie.find((candidate) => candidate.id === model);
  if (option) {
    return option.supportsReasoningEffort === true && (option.reasoningEfforts?.length ?? 0) > 0;
  }

  return model.startsWith('gpt-5') || model.startsWith('o3') || model.startsWith('o4');
}

export function getOpenAiReasoningEffortOptions(model: string): Array<{
  id: FlashBoardOpenAiReasoningEffort;
  label: string;
}> {
  const option = FLASHBOARD_CHAT_MODEL_OPTIONS.kie.find((candidate) => candidate.id === model);
  const supportedEfforts = option?.reasoningEfforts ?? (
    isOpenAiReasoningEffortSupported(model) ? KIE_GPT_REASONING_EFFORTS : []
  );

  return FLASHBOARD_OPENAI_REASONING_EFFORT_OPTIONS.filter((effort) => supportedEfforts.includes(effort.id));
}

export function normalizeOpenAiReasoningEffort(
  model: string,
  effort: FlashBoardOpenAiReasoningEffort | undefined,
): FlashBoardOpenAiReasoningEffort {
  const supportedEfforts = getOpenAiReasoningEffortOptions(model).map((option) => option.id);
  return effort && supportedEfforts.includes(effort)
    ? effort
    : DEFAULT_FLASHBOARD_OPENAI_REASONING_EFFORT;
}
