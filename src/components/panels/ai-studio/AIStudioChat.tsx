import { useCallback, useEffect, useRef, useState } from 'react';
import { useMenuDismiss } from '../../../hooks/useMenuDismiss';
import {
  type DecisionPolicy,
  type FlashBoardChatAgentMode,
} from '../../../services/flashboard/FlashBoardChatService';
import { setFlashBoardGuidedMode } from '../../../services/flashboard/FlashBoardGuidedMode';
import { useFlashBoardStore } from '../../../stores/flashboardStore';
import { useMediaStore } from '../../../stores/mediaStore';
import {
  PromptDictationButton,
  appendPromptDictationText,
} from '../../common/PromptDictationButton';
import { FlashBoardChatOutput } from '../flashboard/FlashBoardChatOutput';
import { FLASHBOARD_CHAT_AGENT_OPTIONS, flashBoardChatAgentModeLabel } from '../flashboard/flashBoardChatAgentOptions';
import { FlashBoardPromptBook } from '../flashboard/FlashBoardPromptBook';
import { useAgentSuggestionToggle } from '../flashboard/useAgentSuggestionToggle';
import { useFlashBoardChatController } from '../flashboard/useFlashBoardChatController';
import { useFlashBoardChatHistoryScroll } from '../flashboard/useFlashBoardChatHistoryScroll';
import { useFlashBoardComposerAccessState } from '../flashboard/useFlashBoardComposerAccessState';
import {
  AIStudioComposerBar,
  AIStudioPill,
  AIStudioPillRow,
  AIStudioPromptCapsule,
  AIStudioSplitButton,
} from './AIStudioComposerBar';
import { AIStudioMetaballStage } from './AIStudioMetaballStage';
import '../flashboard/FlashBoard.css';
import './AIStudioChat.css';
import { t } from '../../../i18n';

type ChatComposerMenu = 'model' | 'route' | null;

function agentModeLabel(mode: FlashBoardChatAgentMode): string {
  return t(flashBoardChatAgentModeLabel(mode));
}

export function AIStudioChat() {
  const promptHistory = useFlashBoardStore((state) => state.promptHistory);
  const generationRecords = useFlashBoardStore((state) => state.activeGenerationRecords);
  const mediaFiles = useMediaStore((state) => state.files);
  const [promptBookOpen, setPromptBookOpen] = useState(false);
  const [activeMenu, setActiveMenu] = useState<ChatComposerMenu>(null);
  const [copiedPromptBookEntryId, setCopiedPromptBookEntryId] = useState<string | null>(null);
  const copiedPromptBookResetRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const chatPromptRef = useRef('');
  const composerRef = useRef<HTMLDivElement | null>(null);
  const closePopover = useCallback(() => setActiveMenu(null), []);
  const toggleMenu = useCallback((menu: NonNullable<ChatComposerMenu>) => {
    setActiveMenu((current) => current === menu ? null : menu);
  }, []);
  // Escape closes the model or path menu and returns focus to its button.
  useMenuDismiss(activeMenu !== null, closePopover, composerRef);
  const {
    hasHostedSession,
    hostedAIEnabled,
    openAuthDialog,
    openPricingDialog,
  } = useFlashBoardComposerAccessState();
  const {
    chatAgentMode,
    chatButtonLabel,
    chatChargeTitle,
    chatError,
    chatMessages,
    chatPrompt,
    copiedChatMessageId,
    decisionPolicy,
    handleChatAgentModeSelect,
    handleChatButtonClick,
    handleChatInputKeyDown,
    handleChatMessageDoubleClick,
    handleChatPromptChange,
    handleClearChatHistory,
    handleDecisionPolicyChange,
    handleStoryboardDecisionSubmit,
    isChatting,
    showChatCloudActions,
  } = useFlashBoardChatController({
    closePopover,
    hasHostedSession,
    hostedAIEnabled,
    initialMode: 'chat',
    openAuthDialog,
    openPricingDialog,
  });
  const chatHistoryRef = useFlashBoardChatHistoryScroll({ chatError, chatMessages });
  const storySelected = decisionPolicy !== 'automatic';
  const suggestion = useAgentSuggestionToggle();
  const automaticPathLabel = import.meta.env.DEV ? 'Direkt' : t('Auto');
  chatPromptRef.current = chatPrompt;

  useEffect(() => {
    const animationFrameId = window.requestAnimationFrame(() => {
      const history = chatHistoryRef.current;
      if (history) history.scrollTop = history.scrollHeight;
    });
    return () => window.cancelAnimationFrame(animationFrameId);
  }, [chatError, chatHistoryRef, chatMessages]);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = '0px';
    input.style.height = `${Math.min(132, input.scrollHeight)}px`;
  }, [chatPrompt]);

  useEffect(() => () => {
    if (copiedPromptBookResetRef.current !== null) {
      window.clearTimeout(copiedPromptBookResetRef.current);
    }
  }, []);

  const handlePromptBookCopy = (prompt: string, entryId: string) => {
    if (!navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(prompt).then(() => {
      setCopiedPromptBookEntryId(entryId);
      if (copiedPromptBookResetRef.current !== null) {
        window.clearTimeout(copiedPromptBookResetRef.current);
      }
      copiedPromptBookResetRef.current = window.setTimeout(() => {
        setCopiedPromptBookEntryId(null);
        copiedPromptBookResetRef.current = null;
      }, 1200);
    });
  };

  const selectAgentMode = (mode: FlashBoardChatAgentMode) => {
    handleChatAgentModeSelect(mode);
    closePopover();
  };

  const selectRoute = (policy: DecisionPolicy) => {
    setFlashBoardGuidedMode(policy !== 'automatic');
    handleDecisionPolicyChange(policy);
    closePopover();
  };

  const startChat = () => {
    setFlashBoardGuidedMode(storySelected);
    void handleChatButtonClick();
  };

  const appendDictation = useCallback((transcript: string) => {
    const nextPrompt = appendPromptDictationText(chatPromptRef.current, transcript);
    chatPromptRef.current = nextPrompt;
    handleChatPromptChange(nextPrompt);
    inputRef.current?.focus();
  }, [handleChatPromptChange]);

  return (
    <>
      <AIStudioMetaballStage
        showTileScale={false}
        content={(
          <section className="ai-studio-chat" aria-label={t('AI chat')}>
            <div className="ai-studio-chat-history">
              <FlashBoardChatOutput
                chatError={chatError}
                chatHistoryRef={chatHistoryRef}
                copiedChatMessageId={copiedChatMessageId}
                messages={chatMessages}
                isChatting={isChatting}
                showChatCloudActions={showChatCloudActions}
                onAuthClick={openAuthDialog}
                onDecisionSubmit={handleStoryboardDecisionSubmit}
                onMessageDoubleClick={handleChatMessageDoubleClick}
                onPricingClick={openPricingDialog}
              />
            </div>
          </section>
        )}
        controls={(
          <AIStudioComposerBar className="ai-studio-chat-control-bar" contentRef={composerRef}>
            <AIStudioPillRow>
              <AIStudioPill
                aria-expanded={activeMenu === 'model'}
                aria-haspopup="menu"
                className={activeMenu === 'model' ? 'active' : ''}
                disabled={isChatting}
                onClick={() => toggleMenu('model')}
                aria-label={t('Model: {model}', { model: agentModeLabel(chatAgentMode) })}
                title={t('Model: {model}', { model: agentModeLabel(chatAgentMode) })}
              >
                {agentModeLabel(chatAgentMode)}
              </AIStudioPill>
              {suggestion && <AIStudioPill className={suggestion.props['aria-pressed'] ? 'active' : ''} disabled={isChatting} {...suggestion.props}>
                {suggestion.label}
              </AIStudioPill>}
              <AIStudioPill onClick={() => setPromptBookOpen(true)} title={t('Open chat Prompt Book')}>
                {t('Prompt Book')}
              </AIStudioPill>
              <AIStudioPill
                disabled={!chatMessages.length && !chatPrompt && !chatError}
                onClick={handleClearChatHistory}
                title={t('Clear chat history and start a new chat')}
              >
                {t('New')}
              </AIStudioPill>
            </AIStudioPillRow>

            <AIStudioPromptCapsule>
              <span aria-hidden="true">
                <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.45">
                  <path d="M5.5 12.5 13 5" />
                  <path d="m10.8 3.2 2 2" />
                  <path d="M2.8 1.6 3.3 3l1.5.5-1.5.5-.5 1.4L2.3 4 1 3.5 2.3 3l.5-1.4Z" />
                </svg>
              </span>
              <textarea
                aria-label={t('Chat message')}
                onChange={(event) => {
                  chatPromptRef.current = event.currentTarget.value;
                  handleChatPromptChange(event.currentTarget.value);
                }}
                onKeyDown={handleChatInputKeyDown}
                placeholder={t('Ask AI anything…')}
                ref={inputRef}
                rows={1}
                value={chatPrompt}
              />
              <PromptDictationButton onTranscript={appendDictation} />
            </AIStudioPromptCapsule>

            <AIStudioSplitButton>
              <div className="ai-studio-chat-route-choice">
                <button
                  aria-expanded={activeMenu === 'route'}
                  aria-haspopup="menu"
                  disabled={isChatting}
                  onClick={() => toggleMenu('route')}
                  title={t('Choose the path for the current prompt')}
                  type="button"
                >
                  <span>{storySelected ? t('Story') : automaticPathLabel}</span>
                  <span aria-hidden="true">⌄</span>
                </button>
                {activeMenu === 'route' && (
                  <div className="ai-studio-chat-route-menu" role="menu" aria-label={t('Prompt path')}>
                    <button
                      aria-checked={!storySelected}
                      className={!storySelected ? 'active' : ''}
                      onClick={() => selectRoute('automatic')}
                      role="menuitemradio"
                      type="button"
                    >
                      {automaticPathLabel}
                    </button>
                    <button
                      aria-checked={storySelected}
                      className={storySelected ? 'active' : ''}
                      onClick={() => selectRoute('milestones')}
                      role="menuitemradio"
                      type="button"
                    >
                      {t('Story')}
                    </button>
                  </div>
                )}
              </div>
              <button
                onClick={startChat}
                title={chatChargeTitle ?? t('Send chat message')}
                type="button"
              >
                <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d="M3.4 3.5h9.2a1.8 1.8 0 0 1 1.8 1.8v4.4a1.8 1.8 0 0 1-1.8 1.8H7.2L3.6 14v-2.5h-.2a1.8 1.8 0 0 1-1.8-1.8V5.3a1.8 1.8 0 0 1 1.8-1.8Z" />
                  <path d="M5 6.5h6M5 8.9h4" />
                </svg>
                <span>{chatButtonLabel}</span>
              </button>
            </AIStudioSplitButton>

            {activeMenu === 'model' && (
              <div className="ai-studio-control-popover ai-studio-chat-model-menu" role="menu" aria-label={t('Chat model route')}>
                <div className="ai-studio-control-popover-title">{t('Model')}</div>
                <div className="ai-studio-control-popover-options">
                  {FLASHBOARD_CHAT_AGENT_OPTIONS.map((option) => {
                    return (
                      <button
                        aria-checked={chatAgentMode === option.id}
                        className={chatAgentMode === option.id ? 'active' : ''}
                        disabled={isChatting}
                        key={option.id}
                        onClick={() => selectAgentMode(option.id)}
                        role="menuitemradio"
                        title={t(option.title)}
                        type="button"
                      >
                        <span>{t(option.label)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </AIStudioComposerBar>
        )}
      />

      {promptBookOpen && (
        <FlashBoardPromptBook
          chatMessages={chatMessages}
          copiedEntryId={copiedPromptBookEntryId}
          entries={promptHistory}
          generationRecords={generationRecords}
          initialKind="chat"
          mediaFiles={mediaFiles}
          onClose={() => setPromptBookOpen(false)}
          onCopy={handlePromptBookCopy}
        />
      )}
    </>
  );
}
