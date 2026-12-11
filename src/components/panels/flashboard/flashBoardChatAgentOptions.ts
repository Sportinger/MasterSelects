import type { FlashBoardChatAgentMode } from '../../../services/flashboard/FlashBoardChatService';
import { msg } from '../../../i18n';

// Labels and titles stay English here (they also build the English fallback sentences sent with a chat
// answer); a surface shows them with t(option.label) / t(option.title).

export const FLASHBOARD_CHAT_AGENT_OPTIONS = [
  {
    id: 'standard',
    label: msg('Fast'),
    title: msg('Fast: the Direct workflow on DeepSeek V4.1 Flash.'),
  },
  {
    id: 'direct-medium',
    label: msg('Medium'),
    title: msg('Medium: the Direct workflow on GPT-5.6 Terra, medium reasoning, priority processing.'),
  },
  {
    id: 'direct',
    label: msg('Slow'),
    title: msg('Slow: the Direct workflow on GPT-5.6 Sol, high reasoning.'),
  },
] as const satisfies ReadonlyArray<{
  id: FlashBoardChatAgentMode;
  label: string;
  title: string;
}>;

export const FLASHBOARD_CHAT_AGENT_OPTION_COUNT = FLASHBOARD_CHAT_AGENT_OPTIONS.length;

export function flashBoardChatAgentModeLabel(mode: FlashBoardChatAgentMode): string {
  if (mode === 'logic') return msg('Logic');
  return FLASHBOARD_CHAT_AGENT_OPTIONS.find(option => option.id === mode)?.label ?? msg('Fast');
}
