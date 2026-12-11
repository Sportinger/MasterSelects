import type { RefObject } from 'react';
import type {
  FlashBoardChatAgentMode,
} from '../../../services/flashboard/FlashBoardChatService';
import { FLASHBOARD_CHAT_AGENT_OPTIONS, flashBoardChatAgentModeLabel } from './flashBoardChatAgentOptions';
import { useAgentSuggestionToggle } from './useAgentSuggestionToggle';
import { flashBoardChatAgentModeUnavailableText, useFlashBoardChatAgentUnavailability } from './FlashBoardChatAgentAvailability';
import { t } from '../../../i18n';

type ChatControlsPopover = 'chatModelClass';
type RenderedPopover = string | null;

interface FlashBoardChatControlsProps {
  activePopover: RenderedPopover;
  chatAgentMode: FlashBoardChatAgentMode;
  chatError: string | null;
  chatPrompt: string;
  hasChatMessages: boolean;
  isChatting: boolean;
  popoverHostClassName: string;
  popoverRef: RefObject<HTMLDivElement | null>;
  renderedPopover: RenderedPopover;
  onChatAgentModeSelect: (agentMode: FlashBoardChatAgentMode) => void;
  onClearChatHistory: () => void;
  onClosePopover: (popover: ChatControlsPopover) => void;
  onOpenPromptBook: () => void;
  onOpenPopover: (popover: ChatControlsPopover) => void;
}

export function FlashBoardChatControls({
  activePopover,
  chatAgentMode,
  chatError,
  chatPrompt,
  hasChatMessages,
  isChatting,
  popoverHostClassName,
  popoverRef,
  renderedPopover,
  onChatAgentModeSelect,
  onClearChatHistory,
  onClosePopover,
  onOpenPromptBook,
  onOpenPopover,
}: FlashBoardChatControlsProps) {
  const suggestion = useAgentSuggestionToggle();
  const unavailability = useFlashBoardChatAgentUnavailability();
  return (
    <div className="fb-control-stack fb-chat-control-stack">
      <div className={popoverHostClassName} ref={popoverRef}>
        <button
          className={`fb-pill fb-chat-model-pill ${activePopover === 'chatModelClass' ? 'active' : ''}`}
          type="button"
          onClick={() => onOpenPopover('chatModelClass')}
          title={t('Model: {model}', { model: t(flashBoardChatAgentModeLabel(chatAgentMode)) })}
          aria-label={t('Model: {model}', { model: t(flashBoardChatAgentModeLabel(chatAgentMode)) })}
          aria-haspopup="menu"
          aria-expanded={activePopover === 'chatModelClass'}
          disabled={isChatting}
        >
          <span className="fb-pill-label">{t(flashBoardChatAgentModeLabel(chatAgentMode))}</span>
        </button>
        {suggestion && <button
          className={`fb-pill ${suggestion.props['aria-pressed'] ? 'active' : ''}`}
          type="button"
          disabled={isChatting}
          {...suggestion.props}
        >
          <span className="fb-pill-label">{suggestion.label}</span>
        </button>}
        <button
          className="fb-pill fb-prompt-book-pill"
          type="button"
          onClick={onOpenPromptBook}
          title={t('Open chat Prompt Book')}
        >
          <span className="fb-pill-label">{t('Prompt Book')}</span>
        </button>
        <button
          className="fb-pill fb-chat-clear-pill"
          type="button"
          onClick={onClearChatHistory}
          disabled={!hasChatMessages && !chatPrompt && !chatError}
          title={t('Clear chat history and start a new chat')}
        >
          <span className="fb-pill-label">{t('New')}</span>
        </button>

        {renderedPopover === 'chatModelClass' && (
          <div className="fb-popover" role="menu" aria-label={t('Chat model route')}>
            <div className="fb-popover-title">{t('Model')}</div>
            <div className="fb-popover-pills">
              {FLASHBOARD_CHAT_AGENT_OPTIONS.map((option) => {
                // A greyed choice stays clickable: the click shows why it cannot be used.
                const unavailableReason = unavailability[option.id];
                return (
                  <button
                    key={option.id}
                    className={`fb-popover-pill ${chatAgentMode === option.id ? 'active' : ''} ${unavailableReason === undefined ? '' : 'is-disabled'}`}
                    type="button"
                    role="menuitemradio"
                    aria-checked={chatAgentMode === option.id}
                    aria-disabled={unavailableReason === undefined ? undefined : true}
                    data-mode={option.id}
                    onClick={() => {
                      onChatAgentModeSelect(option.id);
                      onClosePopover('chatModelClass');
                    }}
                    disabled={isChatting}
                    title={flashBoardChatAgentModeUnavailableText(option.id) ?? t(option.title)}
                  >
                    <span className="fb-popover-pill-label">{t(option.label)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
