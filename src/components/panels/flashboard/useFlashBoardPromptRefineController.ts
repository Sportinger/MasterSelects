import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import {
  FLASHBOARD_PROMPT_REFINER_MODEL,
  parseSunoPromptRefinement,
  refineFlashBoardPromptHosted,
} from '../../../services/flashboard/FlashBoardPromptRefiner';
import type { CatalogEntry } from '../../../services/flashboard/types';
import { t } from '../../../i18n';
import {
  buildFlashBoardPromptRefineErrorRestoreUpdate,
  buildFlashBoardPromptRefineFinalUpdate,
  buildFlashBoardPromptRefineInput,
  buildFlashBoardPromptRefineUndoRestoreUpdate,
  hasFlashBoardPromptRefineInput,
  type FlashBoardPromptRefineFieldUpdate,
  type SunoPromptSnapshot,
} from './FlashBoardPromptRefinePlanner';

type FlashBoardPromptRefineInputOptions = Parameters<typeof buildFlashBoardPromptRefineInput>[0];

const MISSING_SUNO_INPUT_ERROR = t('Add lyrics, style, or a song idea first.');
const MISSING_PROMPT_INPUT_ERROR = t('Add a prompt or reference image first.');

interface UseFlashBoardPromptRefineControllerInput {
  aspectRatio: string;
  canUseHostedPromptRefiner: boolean;
  closePopover: () => void;
  duration: number;
  effectiveGenerateAudio: boolean;
  getMediaFile: FlashBoardPromptRefineInputOptions['getMediaFile'];
  hasHostedSession: boolean;
  hostedAIEnabled: boolean;
  imageSize: string;
  isAudioMode: boolean;
  isSunoMode: boolean;
  mode: string;
  multiShots: boolean;
  openAuthDialog: () => void;
  openPricingDialog: () => void;
  prompt: string;
  providerId: string;
  referenceBadges: FlashBoardPromptRefineInputOptions['referenceBadges'];
  selectedEntry?: CatalogEntry;
  service: CatalogEntry['service'];
  setPrompt: Dispatch<SetStateAction<string>>;
  setSunoCustomMode: Dispatch<SetStateAction<boolean>>;
  setSunoNegativeTags: Dispatch<SetStateAction<string>>;
  setSunoStyle: Dispatch<SetStateAction<string>>;
  sunoAudioWeight: number;
  sunoCustomMode: boolean;
  sunoInstrumental: boolean;
  sunoNegativeTags: string;
  sunoStyle: string;
  sunoStyleWeight: number;
  sunoVocalGender: string;
  sunoWeirdnessConstraint: number;
  version: string;
}

export function useFlashBoardPromptRefineController({
  aspectRatio,
  canUseHostedPromptRefiner,
  closePopover,
  duration,
  effectiveGenerateAudio,
  getMediaFile,
  hasHostedSession,
  hostedAIEnabled,
  imageSize,
  isAudioMode,
  isSunoMode,
  mode,
  multiShots,
  openAuthDialog,
  openPricingDialog,
  prompt,
  providerId,
  referenceBadges,
  selectedEntry,
  service,
  setPrompt,
  setSunoCustomMode,
  setSunoNegativeTags,
  setSunoStyle,
  sunoAudioWeight,
  sunoCustomMode,
  sunoInstrumental,
  sunoNegativeTags,
  sunoStyle,
  sunoStyleWeight,
  sunoVocalGender,
  sunoWeirdnessConstraint,
  version,
}: UseFlashBoardPromptRefineControllerInput) {
  const promptRefineAbortRef = useRef<AbortController | null>(null);
  const [isRefiningPrompt, setIsRefiningPrompt] = useState(false);
  const [promptRefineError, setPromptRefineError] = useState<string | null>(null);
  const [promptBeforeAiRewrite, setPromptBeforeAiRewrite] = useState<string | null>(null);
  const [sunoBeforeAiRewrite, setSunoBeforeAiRewrite] = useState<SunoPromptSnapshot | null>(null);

  const hasPromptRefineInput = hasFlashBoardPromptRefineInput({
    isSunoMode,
    prompt,
    referenceCount: referenceBadges.length,
    sunoNegativeTags,
    sunoStyle,
  });
  const promptRefineTitle = !canUseHostedPromptRefiner
    ? hasHostedSession
      ? t('Enable hosted credits to refine prompts')
      : t('Sign in to refine prompts with MasterSelects Cloud')
    : !hasPromptRefineInput
      ? isSunoMode
        ? t('Add lyrics, style, or a song idea first')
        : t('Add a prompt or reference image first')
      : isSunoMode
        ? t('Write Suno lyrics and style with Cloud {model}', { model: FLASHBOARD_PROMPT_REFINER_MODEL })
        : t('Refine prompt with Cloud {model}', { model: FLASHBOARD_PROMPT_REFINER_MODEL });

  useEffect(() => {
    // Only the "add input first" errors clear themselves once there is input.
    if (promptRefineError !== MISSING_SUNO_INPUT_ERROR && promptRefineError !== MISSING_PROMPT_INPUT_ERROR) {
      return;
    }

    if (hasPromptRefineInput) {
      setPromptRefineError(null);
    }
  }, [hasPromptRefineInput, promptRefineError]);

  const applyPromptRefineFieldUpdate = useCallback((update: FlashBoardPromptRefineFieldUpdate | null) => {
    if (!update) {
      return;
    }

    if (update.prompt !== undefined) setPrompt(update.prompt);
    if (update.sunoStyle !== undefined) setSunoStyle(update.sunoStyle);
    if (update.sunoNegativeTags !== undefined) setSunoNegativeTags(update.sunoNegativeTags);
    if (update.sunoCustomMode !== undefined) setSunoCustomMode(update.sunoCustomMode);
  }, [setPrompt, setSunoCustomMode, setSunoNegativeTags, setSunoStyle]);

  const clearPromptRefineError = useCallback(() => {
    setPromptRefineError(null);
  }, []);

  const clearPromptRefineState = useCallback(() => {
    setPromptBeforeAiRewrite(null);
    setSunoBeforeAiRewrite(null);
    setPromptRefineError(null);
  }, []);

  const handleDismissPromptBeforeAiRewrite = useCallback(() => {
    setPromptBeforeAiRewrite(null);
    setSunoBeforeAiRewrite(null);
  }, []);

  const handleRefinePrompt = useCallback(async () => {
    if (isAudioMode && !isSunoMode && selectedEntry?.promptRefinerProfile !== 'suno-sounds') {
      return;
    }

    closePopover();

    if (!canUseHostedPromptRefiner) {
      if (!hasHostedSession) {
        setPromptRefineError(t('Sign in to refine prompts with MasterSelects Cloud.'));
        openAuthDialog();
      } else if (!hostedAIEnabled) {
        setPromptRefineError(t('Enable hosted credits to refine prompts.'));
        openPricingDialog();
      }
      return;
    }

    if (!selectedEntry) {
      setPromptRefineError(t('Choose a generation model before refining the prompt.'));
      return;
    }

    if (!hasPromptRefineInput) {
      setPromptRefineError(isSunoMode ? MISSING_SUNO_INPUT_ERROR : MISSING_PROMPT_INPUT_ERROR);
      return;
    }

    setIsRefiningPrompt(true);
    setPromptRefineError(null);

    const previousPrompt = prompt;
    const previousSunoPrompt: SunoPromptSnapshot = {
      prompt,
      style: sunoStyle,
      negativeTags: sunoNegativeTags,
    };
    promptRefineAbortRef.current?.abort();
    const abortController = new AbortController();
    promptRefineAbortRef.current = abortController;
    setPromptBeforeAiRewrite(previousPrompt);
    setSunoBeforeAiRewrite(isSunoMode ? previousSunoPrompt : null);
    if (isSunoMode) setSunoCustomMode(true);

    try {
      const refinerInput = buildFlashBoardPromptRefineInput({
        prompt,
        entry: selectedEntry,
        service,
        providerId,
        version,
        mode,
        duration,
        aspectRatio,
        imageSize,
        generateAudio: effectiveGenerateAudio,
        getMediaFile,
        isSunoMode,
        multiShots,
        sunoStyle,
        sunoNegativeTags,
        sunoInstrumental,
        sunoCustomMode,
        sunoVocalGender,
        sunoStyleWeight,
        sunoWeirdnessConstraint,
        sunoAudioWeight,
        referenceBadges,
      });

      const refinedPrompt = await refineFlashBoardPromptHosted(refinerInput, {
        signal: abortController.signal,
      });

      applyPromptRefineFieldUpdate(buildFlashBoardPromptRefineFinalUpdate({
        isSunoMode,
        parsedSuno: isSunoMode ? parseSunoPromptRefinement(refinedPrompt) : undefined,
        refinedPrompt,
      }));
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }

      applyPromptRefineFieldUpdate(buildFlashBoardPromptRefineErrorRestoreUpdate({
        isSunoMode,
        previousPrompt,
        previousSunoPrompt,
        streamedPrompt: '',
        streamedSunoFields: false,
      }));
      setPromptRefineError(error instanceof Error ? error.message : t('Failed to refine prompt.'));
    } finally {
      if (promptRefineAbortRef.current === abortController) {
        promptRefineAbortRef.current = null;
      }
      setIsRefiningPrompt(false);
    }
  }, [
    applyPromptRefineFieldUpdate,
    aspectRatio,
    closePopover,
    canUseHostedPromptRefiner,
    duration,
    effectiveGenerateAudio,
    getMediaFile,
    hasHostedSession,
    hasPromptRefineInput,
    hostedAIEnabled,
    imageSize,
    isAudioMode,
    isSunoMode,
    mode,
    multiShots,
    openAuthDialog,
    openPricingDialog,
    prompt,
    providerId,
    referenceBadges,
    selectedEntry,
    service,
    setSunoCustomMode,
    sunoAudioWeight,
    sunoCustomMode,
    sunoInstrumental,
    sunoNegativeTags,
    sunoStyle,
    sunoStyleWeight,
    sunoVocalGender,
    sunoWeirdnessConstraint,
    version,
  ]);

  const handleRestorePromptBeforeAiRewrite = useCallback(() => {
    const restoreUpdate = buildFlashBoardPromptRefineUndoRestoreUpdate({
      isSunoMode,
      promptBeforeAiRewrite,
      sunoBeforeAiRewrite,
    });

    if (!restoreUpdate) {
      return;
    }

    promptRefineAbortRef.current?.abort();
    applyPromptRefineFieldUpdate(restoreUpdate);
    setPromptBeforeAiRewrite(null);
    setSunoBeforeAiRewrite(null);
    setPromptRefineError(null);
  }, [applyPromptRefineFieldUpdate, isSunoMode, promptBeforeAiRewrite, sunoBeforeAiRewrite]);

  useEffect(() => () => {
    promptRefineAbortRef.current?.abort();
  }, []);

  return {
    canRestorePrompt: promptBeforeAiRewrite !== null || sunoBeforeAiRewrite !== null,
    clearPromptRefineError,
    clearPromptRefineState,
    handleRefinePrompt,
    handleDismissPromptBeforeAiRewrite,
    handleRestorePromptBeforeAiRewrite,
    isRefiningPrompt,
    promptRefineError,
    promptBeforeAiRewrite: isSunoMode ? sunoBeforeAiRewrite?.prompt ?? null : promptBeforeAiRewrite,
    promptRefineTitle,
  };
}
