import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react';
import {
  DEFAULT_FLASHBOARD_CHAT_MODEL,
  DEFAULT_FLASHBOARD_CHAT_TEMPERATURE,
  DEFAULT_FLASHBOARD_DECISION_POLICY,
  DEFAULT_FLASHBOARD_OPENAI_REASONING_EFFORT,
  sendFlashBoardChatMessage,
  type AgentActivityEvent,
  type FlashBoardChatAgentMode,
  type FlashBoardExecutedToolCall,
  type FlashBoardChatModelClass,
  type FlashBoardChatProvider,
  type FlashBoardOpenAiReasoningEffort,
  type DecisionPolicy,
  type KernelRunReport,
} from '../../../services/flashboard/FlashBoardChatService';
import { createAgentActivityEvent } from '../../../services/flashboard/FlashBoardChatActivity';
import { resetDirectCodexSession } from '../../../services/flashboard/FlashBoardDirectCodexTransport';
import { runAgentRequestScope } from '../../../services/aiTools/agentTransaction';
import { directModelProfileForAgentMode, isDirectChatAgentMode } from '../../../services/flashboard/FlashBoardDirectModelProfile';
import { getActiveRepositorySession } from '../../../services/project/repository/lifecycle/editorRepositoryLifecycle';
import {
  clearDirectCodexReloadSnapshot,
  hasDirectCodexReloadSnapshot,
} from '../../../services/flashboard/FlashBoardDirectCodexReloadResume';
import {
  cancelFlashBoardDirectChatRun,
  finishFlashBoardDirectChatRun,
  getFlashBoardDirectChatRunSnapshot,
  isFlashBoardDirectChatRunController,
  startFlashBoardDirectChatRun,
  subscribeFlashBoardDirectChatRun,
} from '../../../services/flashboard/FlashBoardDirectChatRun';
import {
  getHostedAgentCapabilityAvailability,
  resumeNormalPathAgentChat,
} from '../../../services/flashboard/FlashBoardHostedAgentTransport';
import { prepareFlashBoardChatVisualReferences } from '../../../services/flashboard/FlashBoardChatVisualReferences';
import { hasHostedAgentReloadSnapshot } from '../../../services/kernelClient/hostedAgent';
import { useAccountStore } from '../../../stores/accountStore';
import { useFlashBoardStore } from '../../../stores/flashboardStore';
import { useMediaStore } from '../../../stores/mediaStore';
import { useStoryboardStore } from '../../../stores/storyboardStore';
import { appendFlashBoardPromptHistoryEntry } from '../../../stores/flashboardStore/activeGenerationRecords';
import {
  buildStoryboardDecisionContinuationPrompt,
  createStoryboardDecisionRecord,
  validateStoryboardDecisionSelection,
  type StoryboardDecisionSelection,
} from '../../../services/storyboard/decisions';
import type {
  KernelActiveDecision,
  KernelDecisionPrompt,
} from '../../../services/storyboard/contracts';
import {
  buildFlashBoardChatModelFallback,
  buildFlashBoardChatOptionsState,
  buildFlashBoardChatProviderDefaultModel,
  buildFlashBoardChatProviderFallback,
  buildFlashBoardChatReasoningFallback,
} from './FlashBoardChatOptionsPlanner';
import type { FlashBoardChatMessage } from './FlashBoardChatOutput';
import { canCopyFlashBoardChatMessage } from './FlashBoardChatMessageCopy';
import {
  buildFlashBoardChatCompletionMessages,
  buildFlashBoardChatErrorMessages,
  buildFlashBoardChatOptimisticMessages,
  buildFlashBoardChatSendPlan,
  normalizeFlashBoardSubmittedPrompt,
} from './FlashBoardChatSendPlanner';
import {
  cancelFlashBoardBridgeChatMessage,
  registerFlashBoardBridgeChatHandler,
  registerFlashBoardBridgeChatModelClassHandler,
  registerFlashBoardBridgeChatResetHandler,
  reportFlashBoardBridgeChatModelClass,
  type FlashBoardBridgeChatResult,
} from '../../../services/flashboard/FlashBoardChatBridgeControl';
import {
  DEFAULT_FLASHBOARD_CHAT_AGENT_MODE,
  loadStoredFlashBoardChatAgentMode,
  resolveFlashBoardChatAgentMode,
  storeFlashBoardChatAgentMode,
} from './FlashBoardChatAgentMode';
import {
  availableFlashBoardChatAgentMode,
  isDirectModelProviderMissingError,
  flashBoardChatAgentModeUnavailableText,
  markFlashBoardChatAgentModeUnavailable,
  recordFlashBoardChatAgentModeWorked,
  useFlashBoardChatAgentUnavailability,
} from './FlashBoardChatAgentAvailability';
import { flashBoardChatAgentModeLabel } from './flashBoardChatAgentOptions';
import { msg } from '../../../i18n';
import { isDirectFallbackAccountSignedIn, sendWithDirectModelFallback } from './flashBoardDirectModelFallback';
import { createStreamingTextThrottle } from './nodeStreamDisplay';

interface UseFlashBoardChatControllerInput {
  closePopover: () => void;
  hasHostedSession: boolean;
  hostedAIEnabled: boolean;
  initialChatPrompt?: string;
  initialMode: 'generate' | 'chat';
  openAuthDialog: () => void;
  openPricingDialog: () => void;
}

interface SubmitChatPromptOptions {
  activeDecision?: KernelActiveDecision;
  decisionSelection?: StoryboardDecisionSelection;
  forceSend?: boolean;
  preproductionRunId?: string;
  prompt?: string;
  requestedAgentMode?: Extract<FlashBoardChatAgentMode, 'logic'>;
  requestedModelClass?: FlashBoardChatModelClass;
}

function createFlashBoardChatMessageId(role: FlashBoardChatMessage['role']): string {
  return `${role}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** The pending text while another chat model takes over; marked English data, shown with t(). */
function tryingAgentModeText(mode: FlashBoardChatAgentMode): string {
  switch (flashBoardChatAgentModeLabel(mode)) {
    case 'Fast': return msg('Trying Fast…');
    case 'Medium': return msg('Trying Medium…');
    case 'Slow': return msg('Trying Slow…');
    default: return `Trying ${flashBoardChatAgentModeLabel(mode)}…`;
  }
}

export function useFlashBoardChatController({
  closePopover,
  hasHostedSession,
  hostedAIEnabled,
  initialChatPrompt,
  initialMode,
  openAuthDialog,
  openPricingDialog,
}: UseFlashBoardChatControllerInput) {
  const storedDraftPrompt = useFlashBoardStore((state) => state.composer.draftPrompt);
  const chatWorkspaceId = useFlashBoardStore((state) => state.activeAIWorkspaceId);
  const setWorkspaceChatMessages = useFlashBoardStore((state) => state.setWorkspaceChatMessages);
  const setChatMessages = useCallback((
    updater: FlashBoardChatMessage[] | ((current: FlashBoardChatMessage[]) => FlashBoardChatMessage[]),
  ) => {
    setWorkspaceChatMessages(chatWorkspaceId, updater);
  }, [chatWorkspaceId, setWorkspaceChatMessages]);
  const updateComposer = useFlashBoardStore((state) => state.updateComposer);
  const chatAbortRef = useRef<AbortController | null>(null);
  const resumedHostedTurnIdsRef = useRef(new Set<string>());
  const copiedChatResetTimeoutRef = useRef<number | null>(null);
  const chatAgentModeExplicitlySelectedRef = useRef(loadStoredFlashBoardChatAgentMode() !== null);
  const [chatPanelOpen, setChatPanelOpen] = useState(initialMode === 'chat');
  const [chatPrompt, setChatPrompt] = useState(initialChatPrompt ?? storedDraftPrompt ?? '');
  const [chatProvider, setChatProvider] = useState<FlashBoardChatProvider>('kie');
  const [chatAgentMode, setChatAgentMode] = useState<FlashBoardChatAgentMode>(
    () => availableFlashBoardChatAgentMode(loadStoredFlashBoardChatAgentMode() ?? DEFAULT_FLASHBOARD_CHAT_AGENT_MODE),
  );
  const chatAgentUnavailability = useFlashBoardChatAgentUnavailability();
  const [chatModelClass, setChatModelClass] = useState<FlashBoardChatModelClass>('fast');
  const [availableChatAgentModes, setAvailableChatAgentModes] = useState<
    readonly FlashBoardChatAgentMode[]
  >(['standard']);
  const [availableChatModelClasses, setAvailableChatModelClasses] = useState<
    readonly FlashBoardChatModelClass[]
  >([]);
  const [chatModelClassAvailabilityStatus, setChatModelClassAvailabilityStatus] = useState<
    'idle' | 'loading' | 'ready' | 'unavailable'
  >('idle');
  const [chatModelClassAvailabilityRetry, setChatModelClassAvailabilityRetry] = useState(0);
  const [chatModel, setChatModelState] = useState(DEFAULT_FLASHBOARD_CHAT_MODEL);
  const [chatTemperature, setChatTemperature] = useState(DEFAULT_FLASHBOARD_CHAT_TEMPERATURE);
  const [openAiReasoningEffort, setOpenAiReasoningEffort] = useState<FlashBoardOpenAiReasoningEffort>(
    DEFAULT_FLASHBOARD_OPENAI_REASONING_EFFORT,
  );
  const chatIntent = 'execute' as const;
  const [decisionPolicy, setDecisionPolicy] = useState<DecisionPolicy>(
    DEFAULT_FLASHBOARD_DECISION_POLICY,
  );
  const chatMessages = useFlashBoardStore((state) => state.chatMessages);
  const directConversationRef = useFlashBoardStore((state) => (
    state.aiWorkspaces.find((workspace) => workspace.id === chatWorkspaceId)
      ?.chatConversationRef ?? null
  ));
  const storyboardDecisions = useStoryboardStore((state) => state.decisions);
  const markStoryboardDecisionStale = useStoryboardStore(
    (state) => state.markDecisionStale,
  );
  const putStoryboardDecision = useStoryboardStore((state) => state.putDecision);
  const resolveStoryboardDecision = useStoryboardStore(
    (state) => state.resolveDecision,
  );
  const [copiedChatMessageId, setCopiedChatMessageId] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [localIsChatting, setIsChatting] = useState(false);
  const directChatRunning = useSyncExternalStore(
    subscribeFlashBoardDirectChatRun,
    () => directConversationRef !== null
      && getFlashBoardDirectChatRunSnapshot(directConversationRef),
    () => false,
  );
  const isChatting = localIsChatting || (isDirectChatAgentMode(chatAgentMode) && directChatRunning);
  const chatOptionsState = useMemo(() => buildFlashBoardChatOptionsState({
    chatModel,
    chatProvider,
    isChatting,
  }), [chatModel, chatProvider, isChatting]);
  const {
    activeChatModelId,
    chatModelOptions,
    chatProviderOptions,
    chatReasoningEffortOptions,
    chatReasoningSupported,
  } = chatOptionsState;
  const canUseHostedChat = Boolean(chatProvider === 'kie' && hasHostedSession && hostedAIEnabled);
  const directFallbackSignedIn = useAccountStore((state) => isDirectFallbackAccountSignedIn(state.session));
  // A guest session may also be asked to sign in (another Direct model needs an account).
  const showChatCloudActions = Boolean(chatError && !directFallbackSignedIn && /sign in/i.test(chatError));

  useEffect(() => {
    // A read-only project rejects every write; the draft stays in local state there.
    if (getActiveRepositorySession()?.opening.writable === false) return;
    updateComposer({ draftPrompt: chatPrompt });
  }, [chatPrompt, updateComposer]);

  useEffect(() => {
    if (!chatPanelOpen) {
      setAvailableChatAgentModes(['standard']);
      setAvailableChatModelClasses([]);
      setChatModelClassAvailabilityStatus('idle');
      return;
    }
    if (!canUseHostedChat) {
      // A persisted Fast/Medium/Slow choice survives sign-out and reloads; an in-session pick made
      // while storage is unavailable must not be forgotten here either.
      if (loadStoredFlashBoardChatAgentMode() !== null) chatAgentModeExplicitlySelectedRef.current = true;
      setAvailableChatAgentModes(['standard']);
      setAvailableChatModelClasses([]);
      setChatModelClassAvailabilityStatus('idle');
      return;
    }

    const abortController = new AbortController();
    let cancelled = false;
    let retryTimer: number | null = null;
    setChatModelClassAvailabilityStatus('loading');
    void getHostedAgentCapabilityAvailability({ signal: abortController.signal }).then(
      ({ agentModes, modelClasses }) => {
        if (cancelled) return;
        setAvailableChatAgentModes(agentModes);
        setChatAgentMode((currentAgentMode) => availableFlashBoardChatAgentMode(resolveFlashBoardChatAgentMode({
          availableAgentModes: agentModes,
          currentAgentMode,
          explicitlySelected: chatAgentModeExplicitlySelectedRef.current,
        })));
        setAvailableChatModelClasses(modelClasses);
        setChatModelClassAvailabilityStatus(modelClasses.length > 0 ? 'ready' : 'unavailable');
        setChatModelClass((modelClass) => (
          modelClasses.includes(modelClass) ? modelClass : 'fast'
        ));
        if (modelClasses.length === 0) {
          retryTimer = window.setTimeout(() => {
            if (!cancelled) setChatModelClassAvailabilityRetry((value) => value + 1);
          }, 2_000);
        }
      },
      (error: unknown) => {
        if (cancelled || (error instanceof DOMException && error.name === 'AbortError')) return;
        setAvailableChatAgentModes(['standard']);
        setAvailableChatModelClasses([]);
        setChatModelClassAvailabilityStatus('unavailable');
        retryTimer = window.setTimeout(() => {
          if (!cancelled) setChatModelClassAvailabilityRetry((value) => value + 1);
        }, 2_000);
      },
    );
    return () => {
      cancelled = true;
      abortController.abort();
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [canUseHostedChat, chatModelClassAvailabilityRetry, chatPanelOpen]);

  useEffect(() => {
    const fallbackModel = buildFlashBoardChatModelFallback({ chatModel, chatModelOptions });
    if (fallbackModel) {
      setChatModelState(fallbackModel);
    }
  }, [chatModel, chatModelOptions]);

  useEffect(() => {
    setChatPanelOpen(initialMode === 'chat');
    setChatError(null);
  }, [initialMode]);

  useEffect(() => {
    const fallbackReasoningEffort = buildFlashBoardChatReasoningFallback({
      chatReasoningEffortOptions,
      chatReasoningSupported,
      openAiReasoningEffort,
    });
    if (fallbackReasoningEffort) setOpenAiReasoningEffort(fallbackReasoningEffort);
  }, [chatReasoningEffortOptions, chatReasoningSupported, openAiReasoningEffort]);

  const handleChatProviderSelect = useCallback((provider: FlashBoardChatProvider) => {
    setChatProvider(provider);
    setChatError(null);

    const nextDefaultModel = buildFlashBoardChatProviderDefaultModel(provider);

    if (nextDefaultModel) {
      setChatModelState(nextDefaultModel);
    }
  }, []);

  const handleChatModelSelect = useCallback((model: string) => {
    setChatModelState(model);
  }, []);

  const handleChatModelClassSelect = useCallback((modelClass: FlashBoardChatModelClass) => {
    if (isChatting) return;
    if (!availableChatModelClasses.includes(modelClass)) {
      setChatError(msg('Auto model switching is currently unavailable.'));
      return;
    }
    setChatModelClass(modelClass);
    setChatError(null);
  }, [availableChatModelClasses, isChatting]);

  const handleChatAgentModeSelect = useCallback((agentMode: FlashBoardChatAgentMode) => {
    if (isChatting) return;
    const unavailableReason = chatAgentUnavailability[agentMode];
    if (unavailableReason !== undefined) {
      // A greyed choice explains itself instead of being selected (shown only, so in the interface language).
      setChatError(flashBoardChatAgentModeUnavailableText(agentMode) ?? unavailableReason);
      return;
    }
    chatAgentModeExplicitlySelectedRef.current = true;
    storeFlashBoardChatAgentMode(agentMode);
    setChatAgentMode(agentMode);
    setChatError(null);
  }, [chatAgentUnavailability, isChatting]);

  useEffect(() => {
    // A choice that just turned out to be unavailable (in this view or another chat surface) gives way
    // to the last working one, or Slow. Nothing is resent; the fallback becomes the remembered choice
    // so a reload does not start on the failing model again.
    if (chatAgentUnavailability[chatAgentMode] === undefined) return;
    const fallback = availableFlashBoardChatAgentMode(chatAgentMode);
    chatAgentModeExplicitlySelectedRef.current = true;
    storeFlashBoardChatAgentMode(fallback);
    setChatAgentMode(fallback);
  }, [chatAgentMode, chatAgentUnavailability]);

  const handleDecisionPolicyChange = useCallback((policy: DecisionPolicy) => {
    if (isChatting) return;
    setDecisionPolicy(policy);
    setChatError(null);
  }, [isChatting]);

  useEffect(() => {
    const fallbackProvider = buildFlashBoardChatProviderFallback({ chatProvider, chatProviderOptions });
    if (fallbackProvider) {
      handleChatProviderSelect(fallbackProvider);
    }
  }, [chatProvider, chatProviderOptions, handleChatProviderSelect]);

  const submitChatPrompt = useCallback(async (
    options?: SubmitChatPromptOptions,
  ): Promise<FlashBoardBridgeChatResult> => {
    closePopover();

    const effectiveChatPrompt = normalizeFlashBoardSubmittedPrompt(options?.prompt ?? chatPrompt);
    const effectiveChatProvider = chatProvider;
    const effectiveChatAgentMode = chatAgentMode;
    const effectiveChatModelClass = options?.requestedModelClass ?? chatModelClass;
    if (
      canUseHostedChat
      && effectiveChatAgentMode === 'logic'
      && !availableChatAgentModes.includes('logic')
    ) {
      const error = msg('Logic is reconnecting to the hosted agent. Please retry in a moment.');
      setChatError(error);
      return { status: 'rejected', success: false, error };
    }
    if (
      effectiveChatProvider === 'kie'
      && !isDirectChatAgentMode(effectiveChatAgentMode)
      && effectiveChatModelClass !== 'fast'
      && !availableChatModelClasses.includes(effectiveChatModelClass)
    ) {
      const error = effectiveChatModelClass === 'slow'
        ? msg('Slow is reconnecting to Auto. Please retry in a moment.')
        : msg('Very Fast is reconnecting to Auto. Please retry in a moment.');
      setChatError(error);
      return { status: 'rejected', success: false, error };
    }
    const chatSendPlan = buildFlashBoardChatSendPlan({
      activeChatModelId,
      canUseHostedChat,
      chatAgentMode: effectiveChatAgentMode,
      // Forward only a server-advertised Normal Path model class.
      chatModelClass: availableChatModelClasses.includes(effectiveChatModelClass)
        ? effectiveChatModelClass
        : undefined,
      chatMessages,
      chatPanelOpen: options?.forceSend ? true : chatPanelOpen,
      planThreeEnabled: false,
      chatProvider: effectiveChatProvider,
      chatTemperature,
      chatIntent,
      decisionPolicy,
      conversationRef: directConversationRef ?? undefined,
      effectiveChatPrompt,
      hasHostedSession,
      hostedAIEnabled,
      isChatting,
      openAiReasoningEffort,
    });

    if (chatSendPlan.action === 'openPanel') {
      setChatPanelOpen(true);
      setChatError(null);
      return { status: 'rejected', success: false, error: 'The chat panel was opened.' };
    }

    if (chatSendPlan.action === 'abort') {
      if (
        isDirectChatAgentMode(effectiveChatAgentMode)
        && directConversationRef !== null
        && cancelFlashBoardDirectChatRun(directConversationRef)
      ) {
        return { status: 'stopped', success: false, error: msg('Chat stopped.') };
      }
      chatAbortRef.current?.abort();
      return { status: 'stopped', success: false, error: msg('Chat stopped.') };
    }

    if (chatSendPlan.action === 'error') {
      setChatError(chatSendPlan.errorMessage);
      if (chatSendPlan.dialogTarget === 'auth') openAuthDialog();
      if (chatSendPlan.dialogTarget === 'pricing') openPricingDialog();
      return { status: 'rejected', success: false, error: chatSendPlan.errorMessage };
    }

    const abortController = isDirectChatAgentMode(effectiveChatAgentMode)
      ? directConversationRef === null
        ? null
        : startFlashBoardDirectChatRun(directConversationRef)
      : new AbortController();
    if (abortController === null) {
      const error = directConversationRef === null
        ? msg('The active Direct conversation is unavailable.')
        : msg('A Direct task is already running.');
      setChatError(error);
      return { status: 'rejected', success: false, error };
    }
    if (!isDirectChatAgentMode(effectiveChatAgentMode)) chatAbortRef.current?.abort();
    chatAbortRef.current = abortController;
    const userMessageId = createFlashBoardChatMessageId('user');
    const assistantMessageId = createFlashBoardChatMessageId('assistant');
    const optimisticMessages = buildFlashBoardChatOptimisticMessages({
      assistantMessageId,
      ...(isDirectChatAgentMode(effectiveChatAgentMode) && directConversationRef !== null
        ? { conversationRef: directConversationRef }
        : {}),
      userMessageId,
      userPrompt: effectiveChatPrompt,
    });

    setIsChatting(true);
    setChatError(null);
    setChatPrompt('');
    setChatMessages((current) => [
      ...current,
      ...optimisticMessages,
    ]);
    appendFlashBoardPromptHistoryEntry({ kind: 'chat', prompt: effectiveChatPrompt });

    try {
      const executedToolCalls: FlashBoardExecutedToolCall[] = [];
      let kernelReport: KernelRunReport | undefined;
      let kernelDecision: KernelDecisionPrompt | undefined;
      let streamedResponse = '';
      const updatePending = (patch: Partial<FlashBoardChatMessage>) => {
        setChatMessages((current) => current.map((message) => (
          message.id === assistantMessageId && message.isPending
            ? { ...message, ...patch }
            : message
        )));
      };
      const streamedTextUpdate = createStreamingTextThrottle(() => updatePending({
        isStreaming: true,
        kernelProgress: undefined,
        text: streamedResponse,
      }));
      const appendActivity = (event: AgentActivityEvent | null) => {
        if (!event) return;
        setChatMessages((current) => current.map((message) => (
          message.id === assistantMessageId && message.isPending
            ? {
                ...message,
                activityEvents: [
                  ...(message.activityEvents ?? []).filter((candidate) => candidate.id !== event.id),
                  event,
                ].slice(-100),
              }
            : message
        )));
      };
      const visualReferences = chatSendPlan.request.provider === 'kie'
        ? await prepareFlashBoardChatVisualReferences({
            composer: useFlashBoardStore.getState().composer,
            mediaFiles: useMediaStore.getState().files,
            signal: abortController.signal,
          })
        : [];
      // A model the server cannot run moves the same request once to the next available choice.
      const answered = await sendWithDirectModelFallback({
        agentMode: effectiveChatAgentMode,
        canMoveOn: () => executedToolCalls.length === 0 && !abortController.signal.aborted,
        signedIn: directFallbackSignedIn,
        onMoveOn: (_from, to) => updatePending({ text: tryingAgentModeText(to) }),
        send: (agentMode) => sendFlashBoardChatMessage({
          ...chatSendPlan.request,
          ...(agentMode === effectiveChatAgentMode
            ? {}
            : { directModelProfile: directModelProfileForAgentMode(agentMode) ?? 'codex' }),
          ...(options?.preproductionRunId === undefined
            ? {}
            : { preproductionRunId: options.preproductionRunId }),
          ...(options?.requestedAgentMode === undefined
            ? {}
            : { requestedAgentMode: options.requestedAgentMode }),
          ...(visualReferences.length === 0 ? {} : { visualReferences }),
          ...(chatSendPlan.request.provider === 'kie' && chatSendPlan.request.hostedAvailable
            ? {
                idempotencyKey: `flashboard-chat-turn:${assistantMessageId}`,
                resumeMessageId: assistantMessageId,
              }
            : {}),
          ...(options?.activeDecision === undefined
            ? {}
            : { activeDecision: options.activeDecision }),
          onActivityEvent: appendActivity,
          onExecutedToolCalls: (toolCalls) => {
            executedToolCalls.push(...toolCalls);
            updatePending({ toolCalls: [...executedToolCalls] });
          },
          onKernelProgress: (progress) => {
            updatePending({ kernelProgress: progress, text: progress.label });
            appendActivity(createAgentActivityEvent(assistantMessageId, {
              kind: 'progress',
              label: progress.detail
                ? `${progress.label}: ${progress.detail}`
                : progress.label,
              ...(progress.current === undefined ? {} : { current: progress.current }),
              ...(progress.total === undefined ? {} : { total: progress.total }),
            }));
          },
          onKernelReport: (report) => {
            kernelReport = report;
          },
          onKernelDecision: (decision) => {
            kernelDecision = decision;
          },
          onPhase: (phase) => {
            updatePending(phase === 'kernel'
              ? { text: msg('Starting kernel…') }
              : { text: msg('AI thinking…'), kernelProgress: undefined });
          },
          onTextDelta: (delta) => {
            if (!delta) return;
            streamedResponse += delta;
            streamedTextUpdate.schedule();
          },
          signal: abortController.signal,
        }),
      });
      const response = answered.notice ? `${answered.notice}\n\n${answered.response}` : answered.response;
      streamedTextUpdate.cancel();
      if (options?.decisionSelection) {
        if (kernelReport?.decline?.reason === 'staleDecision') {
          markStoryboardDecisionStale(
            options.decisionSelection.decisionId,
          );
        } else if (
          kernelReport?.outcome !== 'declined'
          && kernelReport?.outcome !== 'failed'
        ) {
          try {
            resolveStoryboardDecision(options.decisionSelection);
          } catch {
            markStoryboardDecisionStale(
              options.decisionSelection.decisionId,
            );
          }
        }
      }
      let decisionId: string | undefined;
      if (kernelDecision) {
        const decision = createStoryboardDecisionRecord(kernelDecision, {
          ...(options?.decisionSelection === undefined
            ? {}
            : { parentDecisionId: options.decisionSelection.decisionId }),
        });
        putStoryboardDecision(decision);
        decisionId = decision.id;
      }
      setChatMessages((current) => buildFlashBoardChatCompletionMessages(
        current,
        assistantMessageId,
        response,
        undefined,
        executedToolCalls,
        kernelReport,
        decisionId,
      ));
      if (isDirectChatAgentMode(answered.agentMode)) recordFlashBoardChatAgentModeWorked(answered.agentMode);
      return {
        assistantMessageId,
        ...(kernelReport?.outcome === undefined ? {} : { kernelOutcome: kernelReport.outcome }),
        status: 'completed',
        success: true,
      };
    } catch (error) {
      const recoverableDirect = isDirectChatAgentMode(effectiveChatAgentMode)
        && !abortController.signal.aborted
        && hasDirectCodexReloadSnapshot(assistantMessageId);
      if (recoverableDirect) {
        setChatMessages((current) => current.map((message) => (
          message.id === assistantMessageId && message.isPending
            ? {
                ...message,
                isError: undefined,
                text: message.isStreaming && message.text
                  ? message.text
                  : msg('Reconnecting to Codex…'),
              }
            : message
        )));
        return {
          assistantMessageId,
          error: msg('Reconnecting to Codex…'),
          status: 'rejected',
          success: false,
        };
      }
      if (isDirectChatAgentMode(effectiveChatAgentMode)) {
        clearDirectCodexReloadSnapshot(assistantMessageId);
      }
      const rawErrorMessage = abortController.signal.aborted
        ? msg('Chat stopped.')
        : error instanceof Error ? error.message : msg('Chat request failed.');
      // The server lacks this model's provider: say so plainly and grey the choice for the session.
      const errorMessage = !abortController.signal.aborted
        && isDirectChatAgentMode(effectiveChatAgentMode)
        && isDirectModelProviderMissingError(rawErrorMessage)
        ? markFlashBoardChatAgentModeUnavailable(effectiveChatAgentMode, rawErrorMessage)
        : rawErrorMessage;
      setChatMessages((current) => buildFlashBoardChatErrorMessages(current, assistantMessageId, errorMessage));
      return {
        assistantMessageId,
        error: errorMessage,
        status: abortController.signal.aborted ? 'stopped' : 'rejected',
        success: false,
      };
    } finally {
      if (isDirectChatAgentMode(effectiveChatAgentMode)) {
        finishFlashBoardDirectChatRun(abortController);
      }
      if (chatAbortRef.current === abortController) {
        chatAbortRef.current = null;
        setIsChatting(false);
      }
    }
  }, [
    activeChatModelId,
    chatMessages,
    chatPanelOpen,
    chatPrompt,
    chatProvider,
    chatTemperature,
    chatIntent,
    decisionPolicy,
    directConversationRef,
    closePopover,
    canUseHostedChat,
    availableChatAgentModes,
    availableChatModelClasses,
    chatAgentMode,
    chatModelClass,
    hostedAIEnabled,
    directFallbackSignedIn,
    hasHostedSession,
    isChatting,
    markStoryboardDecisionStale,
    openAiReasoningEffort,
    openAuthDialog,
    openPricingDialog,
    putStoryboardDecision,
    resolveStoryboardDecision,
    setChatMessages,
  ]);

  useEffect(() => registerFlashBoardBridgeChatHandler(({
    preproductionRunId,
    prompt,
    requestedAgentMode,
    requestedModelClass,
  }) => {
    setChatPanelOpen(true);
    if (requestedModelClass !== undefined) {
      setChatProvider('kie');
      setChatModelClass(requestedModelClass);
    }
    return submitChatPrompt({
      forceSend: true,
      ...(preproductionRunId === undefined ? {} : { preproductionRunId }),
      prompt,
      ...(requestedAgentMode === undefined ? {} : { requestedAgentMode }),
      ...(requestedModelClass === undefined ? {} : { requestedModelClass }),
    });
  }), [submitChatPrompt]);

  useEffect(() => registerFlashBoardBridgeChatModelClassHandler(async (modelClass) => {
    setChatPanelOpen(true);
    setChatProvider('kie');
    setChatModelClass(modelClass);
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    return { modelClass, success: true };
  }), []);

  useEffect(() => {
    reportFlashBoardBridgeChatModelClass(chatModelClass);
  }, [chatModelClass]);

  useEffect(() => {
    // Reloaded Direct (Fast/Medium/Slow) turns resume in the always-mounted FlashBoardRuntimeHost
    // (useFlashBoardDirectChatReloadResume); this view resumes only hosted Normal Path turns.
    if (isChatting || !canUseHostedChat) return;
    const pendingMessage = chatMessages.find((message) => (
      message.role === 'assistant'
      && message.isPending === true
      && !hasDirectCodexReloadSnapshot(message.id)
      && hasHostedAgentReloadSnapshot(message.id)
      && !resumedHostedTurnIdsRef.current.has(message.id)
    ));
    if (!pendingMessage) return;

    resumedHostedTurnIdsRef.current.add(pendingMessage.id);
    const abortController = new AbortController();
    chatAbortRef.current = abortController;
    const executedToolCalls: FlashBoardExecutedToolCall[] = [
      ...(pendingMessage.toolCalls ?? []),
    ];
    let streamedResponse = pendingMessage.isStreaming ? pendingMessage.text : '';
    const updatePending = (patch: Partial<FlashBoardChatMessage>) => {
      setChatMessages((current) => current.map((message) => (
        message.id === pendingMessage.id && message.isPending
          ? { ...message, ...patch }
          : message
      )));
    };
    // A late flush is harmless: only the still-pending message is ever patched.
    const streamedTextUpdate = createStreamingTextThrottle(() => updatePending({
      isStreaming: true,
      kernelProgress: undefined,
      text: streamedResponse,
    }));
    const appendActivity = (event: AgentActivityEvent | null) => {
      if (!event) return;
      setChatMessages((current) => current.map((message) => (
        message.id === pendingMessage.id && message.isPending
          ? {
              ...message,
              activityEvents: [
                ...(message.activityEvents ?? []).filter((candidate) => candidate.id !== event.id),
                event,
              ].slice(-100),
            }
          : message
      )));
    };

    setIsChatting(true);
    setChatError(null);
    updatePending({ isError: undefined, text: msg('Reconnecting to kernel…') });

    if (streamedResponse) {
      updatePending({ isStreaming: true, text: streamedResponse });
    }

    // The resumed tool calls stay one Undo step, like the original send (runAgentRequestScope).
    void runAgentRequestScope(pendingMessage.id, () => resumeNormalPathAgentChat({
      assistantMessageId: pendingMessage.id,
      request: {
        activityRunId: pendingMessage.id,
        hostedAvailable: true,
        model: activeChatModelId,
        onActivityEvent: appendActivity,
        onExecutedToolCalls: (toolCalls) => {
          executedToolCalls.push(...toolCalls);
          updatePending({ toolCalls: [...executedToolCalls] });
        },
        onPhase: (phase) => {
          if (streamedResponse) return;
          updatePending({
            kernelProgress: undefined,
            text: phase === 'kernel' ? msg('Reconnecting to kernel…') : msg('AI thinking…'),
          });
        },
        onTextDelta: (delta) => {
          if (!delta) return;
          streamedResponse += delta;
          streamedTextUpdate.schedule();
        },
        prompt: 'Resume the active hosted-agent turn.',
        provider: 'kie',
        resumeMessageId: pendingMessage.id,
        signal: abortController.signal,
        temperature: chatTemperature,
        toolExecutionMode: 'normal',
      },
    })).then((response) => {
      if (response === null) {
        throw new Error(msg('The hosted-agent turn can no longer be resumed.'));
      }
      setChatMessages((current) => buildFlashBoardChatCompletionMessages(
        current,
        pendingMessage.id,
        response,
        undefined,
        executedToolCalls,
      ));
    }).catch((error) => {
      const errorMessage = abortController.signal.aborted
        ? msg('Chat stopped.')
        : error instanceof Error ? error.message : msg('Chat resume failed.');
      setChatMessages((current) => buildFlashBoardChatErrorMessages(
        current,
        pendingMessage.id,
        errorMessage,
      ));
    }).finally(() => {
      if (chatAbortRef.current === abortController) {
        chatAbortRef.current = null;
        setIsChatting(false);
      }
    });
  }, [
    activeChatModelId,
    canUseHostedChat,
    chatMessages,
    chatTemperature,
    isChatting,
    setChatMessages,
  ]);

  const handleStoryboardDecisionSubmit = useCallback((
    selection: StoryboardDecisionSelection,
  ) => {
    if (isChatting) return;
    const decision = storyboardDecisions[selection.decisionId];
    if (!decision) {
      setChatError(msg('This decision is no longer available.'));
      return;
    }
    const validation = validateStoryboardDecisionSelection(decision, selection);
    if (!validation.ok) {
      if (validation.stale) {
        markStoryboardDecisionStale(decision.id);
      }
      setChatError(validation.reason);
      return;
    }

    setChatError(null);
    void submitChatPrompt({
      activeDecision: {
        decisionId: validation.selection.decisionId,
        optionIds: validation.selection.optionIds,
        ...(validation.selection.freeform === undefined
          ? {}
          : { freeform: validation.selection.freeform }),
      },
      decisionSelection: validation.selection,
      prompt: buildStoryboardDecisionContinuationPrompt(
        decision,
        validation.selection,
      ),
    });
  }, [
    isChatting,
    markStoryboardDecisionStale,
    storyboardDecisions,
    submitChatPrompt,
  ]);

  const handleChatButtonClick = useCallback(async () => {
    if (cancelFlashBoardBridgeChatMessage()) return;
    await submitChatPrompt();
  }, [submitChatPrompt]);

  const handleClearChatHistory = useCallback(() => {
    closePopover();
    cancelFlashBoardBridgeChatMessage();
    if (directConversationRef !== null) {
      cancelFlashBoardDirectChatRun(directConversationRef);
      resetDirectCodexSession(directConversationRef);
    }
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    if (copiedChatResetTimeoutRef.current !== null) {
      window.clearTimeout(copiedChatResetTimeoutRef.current);
      copiedChatResetTimeoutRef.current = null;
    }
    setChatMessages([]);
    setChatPrompt('');
    setChatError(null);
    setCopiedChatMessageId(null);
    setIsChatting(false);
  }, [closePopover, directConversationRef, setChatMessages]);

  useEffect(() => registerFlashBoardBridgeChatResetHandler(async () => {
    handleClearChatHistory();
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    return { success: true };
  }), [handleClearChatHistory]);

  const handleChatMessageDoubleClick = useCallback((message: FlashBoardChatMessage) => {
    if (!canCopyFlashBoardChatMessage(message)) {
      return;
    }

    if (!navigator.clipboard?.writeText) {
      setChatError(msg('Clipboard is unavailable in this browser.'));
      return;
    }

    void navigator.clipboard.writeText(message.text).then(() => {
      setCopiedChatMessageId(message.id);
      if (copiedChatResetTimeoutRef.current !== null) {
        window.clearTimeout(copiedChatResetTimeoutRef.current);
      }
      copiedChatResetTimeoutRef.current = window.setTimeout(() => {
        setCopiedChatMessageId(null);
        copiedChatResetTimeoutRef.current = null;
      }, 1100);
    }).catch(() => {
      setChatError(msg('Could not copy message.'));
    });
  }, []);

  const handleChatInputKeyDown = useCallback((event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) {
      return;
    }

    if (event.ctrlKey || event.metaKey) {
      return;
    }

    event.preventDefault();
    void handleChatButtonClick();
  }, [handleChatButtonClick]);

  const handleChatPromptChange = useCallback((value: string) => {
    setChatPrompt(value);
    setChatError(null);
  }, []);

  const handleClearChatPrompt = useCallback(() => {
    setChatPrompt('');
    setChatError(null);
  }, []);

  const clearChatError = useCallback(() => {
    setChatError(null);
  }, []);

  useEffect(() => () => {
    if (!isFlashBoardDirectChatRunController(chatAbortRef.current)) {
      chatAbortRef.current?.abort();
    }
    if (copiedChatResetTimeoutRef.current !== null) {
      window.clearTimeout(copiedChatResetTimeoutRef.current);
    }
  }, []);

  return {
    ...chatOptionsState,
    availableChatAgentModes,
    chatError,
    chatAgentMode,
    chatAgentUnavailability,
    chatModelClass,
    chatModelClassAvailabilityStatus,
    chatMessages,
    chatPanelOpen,
    chatPrompt,
    chatProvider,
    chatTemperature,
    availableChatModelClasses,
    clearChatError,
    copiedChatMessageId,
    handleChatButtonClick,
    handleChatAgentModeSelect,
    handleChatModelClassSelect,
    handleChatInputKeyDown,
    handleChatMessageDoubleClick,
    handleDecisionPolicyChange,
    handleChatProviderSelect,
    handleChatPromptChange,
    handleStoryboardDecisionSubmit,
    handleClearChatHistory,
    handleClearChatPrompt,
    isChatting,
    openAiReasoningEffort,
    decisionPolicy,
    setChatModel: handleChatModelSelect,
    setChatTemperature,
    setOpenAiReasoningEffort,
    showChatCloudActions,
  };
}
