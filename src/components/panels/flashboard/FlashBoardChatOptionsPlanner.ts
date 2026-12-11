import { resolveKieChatModelId } from '../../../services/kieAi/chatModels';
import {
  DEFAULT_FLASHBOARD_OPENAI_REASONING_EFFORT,
  FLASHBOARD_CHAT_MODEL_OPTIONS,
  FLASHBOARD_CHAT_PROVIDERS,
  getFlashBoardChatCreditLabel,
  getOpenAiReasoningEffortOptions,
  isOpenAiReasoningEffortSupported,
  type FlashBoardChatModelOption,
  type FlashBoardChatProvider,
  type FlashBoardChatProviderOption,
  type FlashBoardOpenAiReasoningEffort,
} from '../../../services/flashboard/FlashBoardChatService';
import { t } from '../../../i18n';

interface BuildFlashBoardChatOptionsStateInput {
  chatModel: string;
  chatProvider: FlashBoardChatProvider;
  isChatting: boolean;
}

export interface FlashBoardChatOptionsState {
  activeChatModel?: FlashBoardChatModelOption;
  activeChatModelId: string;
  chatButtonLabel: string;
  chatChargeTitle?: string;
  chatCreditLabel: string | null;
  chatModelOptions: FlashBoardChatModelOption[];
  chatProviderLabel: string;
  chatProviderOptions: FlashBoardChatProviderOption[];
  chatReasoningEffortOptions: ReturnType<typeof getOpenAiReasoningEffortOptions>;
  chatReasoningSupported: boolean;
  chatTemperatureSupported: boolean;
}

export function buildFlashBoardChatModelOptions({
  chatProvider,
}: Pick<BuildFlashBoardChatOptionsStateInput, 'chatProvider'>): FlashBoardChatModelOption[] {
  return FLASHBOARD_CHAT_MODEL_OPTIONS[chatProvider];
}

export function buildFlashBoardChatOptionsState({
  chatModel,
  chatProvider,
  isChatting,
}: BuildFlashBoardChatOptionsStateInput): FlashBoardChatOptionsState {
  const chatModelOptions = buildFlashBoardChatModelOptions({ chatProvider });
  const activeChatModel = chatModelOptions.find((model) => model.id === chatModel) ?? chatModelOptions[0];
  const activeChatModelId = activeChatModel?.id ?? chatModel;
  const chatTemperatureSupported = activeChatModel?.supportsTemperature ?? chatProvider !== 'kie';
  const chatReasoningSupported = chatProvider === 'kie' && isOpenAiReasoningEffortSupported(activeChatModelId);
  const chatReasoningEffortOptions = chatReasoningSupported ? getOpenAiReasoningEffortOptions(activeChatModelId) : [];
  const chatProviderOptions = FLASHBOARD_CHAT_PROVIDERS;
  const chatProviderLabel = chatProviderOptions.find((provider) => provider.id === chatProvider)?.label ?? t('Chat');
  const chatCreditLabel = chatProvider === 'kie'
    ? getFlashBoardChatCreditLabel(activeChatModelId)
    : null;

  return {
    activeChatModel,
    activeChatModelId,
    chatButtonLabel: isChatting ? t('Stop') : t('Chat'),
    chatChargeTitle: chatCreditLabel
      ? t('{credits} of actual Kie.ai usage across the complete agent turn. An active turn can finish if the balance runs out; starting a new turn then requires credits.', { credits: chatCreditLabel })
      : undefined,
    chatCreditLabel,
    chatModelOptions,
    chatProviderLabel,
    chatProviderOptions,
    chatReasoningEffortOptions,
    chatReasoningSupported,
    chatTemperatureSupported,
  };
}

export function buildFlashBoardChatProviderDefaultModel(
  provider: FlashBoardChatProvider,
): string | undefined {
  return FLASHBOARD_CHAT_MODEL_OPTIONS[provider][0]?.id;
}

export function buildFlashBoardChatProviderFallback({
  chatProvider,
  chatProviderOptions,
}: {
  chatProvider: FlashBoardChatProvider;
  chatProviderOptions: FlashBoardChatProviderOption[];
}): FlashBoardChatProvider | undefined {
  return chatProviderOptions.some((provider) => provider.id === chatProvider)
    ? undefined
    : chatProviderOptions[0]?.id;
}

export function buildFlashBoardChatModelFallback({
  chatModel,
  chatModelOptions,
}: {
  chatModel: string;
  chatModelOptions: FlashBoardChatModelOption[];
}): string | undefined {
  if (chatModelOptions.length === 0 || chatModelOptions.some((model) => model.id === chatModel)) {
    return undefined;
  }
  // A retired model moves to its named successor; anything else unknown to the first option.
  const successor = resolveKieChatModelId(chatModel);
  return chatModelOptions.some((model) => model.id === successor)
    ? successor
    : chatModelOptions[0]?.id ?? chatModel;
}

export function buildFlashBoardChatReasoningFallback({
  chatReasoningEffortOptions,
  chatReasoningSupported,
  openAiReasoningEffort,
}: {
  chatReasoningEffortOptions: ReturnType<typeof getOpenAiReasoningEffortOptions>;
  chatReasoningSupported: boolean;
  openAiReasoningEffort: FlashBoardOpenAiReasoningEffort;
}): FlashBoardOpenAiReasoningEffort | undefined {
  return chatReasoningSupported
    && chatReasoningEffortOptions.length > 0
    && !chatReasoningEffortOptions.some((option) => option.id === openAiReasoningEffort)
    ? DEFAULT_FLASHBOARD_OPENAI_REASONING_EFFORT
    : undefined;
}
