import { DEFAULT_FLASHBOARD_PROVIDER_ID } from '../../../stores/flashboardStore/defaults';
import { useFlashBoardStore } from '../../../stores/flashboardStore';
import { hasHostedAiSession, useAccountStore } from '../../../stores/accountStore';
import { FlashBoardComposer } from '../flashboard/FlashBoardComposer';
import { MediaDownloadComposer } from './MediaDownloadComposer';
import { MediaAIGenerationQueue } from './MediaAIGenerationQueue';
import '../flashboard/FlashBoard.css';
import { t } from '../../../i18n';

const MEDIA_GENERATIVE_SERVICES: Array<'cloud'> = ['cloud'];

interface MediaAIGenerativeTrayExpandedProps {
  initialChatPrompt?: string;
  mode: 'generate' | 'chat' | 'download';
  onCollapse: () => void;
}

function getHostedInitialProviderId(service: string | undefined, providerId: string | undefined): string {
  void service;
  return providerId ?? DEFAULT_FLASHBOARD_PROVIDER_ID;
}

export function MediaAIGenerativeTrayExpanded({
  initialChatPrompt,
  mode,
  onCollapse,
}: MediaAIGenerativeTrayExpandedProps) {
  const accountSession = useAccountStore((state) => state.session);
  const hostedAIEnabled = useAccountStore((state) => state.hostedAIEnabled);
  const flashBoardComposer = useFlashBoardStore((state) => state.composer);
  const useHostedDefaults = hasHostedAiSession(accountSession) && hostedAIEnabled;
  const initialProviderId = getHostedInitialProviderId(
    flashBoardComposer.service,
    flashBoardComposer.providerId,
  );

  return (
    <>
      <MediaAIGenerationQueue />
      <button
        className="media-ai-tray-collapse"
        type="button"
        onClick={onCollapse}
        title={t('Collapse AI prompt')}
      >
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M4 6h8" />
        </svg>
      </button>
      {mode === 'download' ? (
        <MediaDownloadComposer />
      ) : (
        <FlashBoardComposer
          initialProviderId={initialProviderId}
          initialService="cloud"
          initialVersion={useHostedDefaults ? 'latest' : flashBoardComposer.version}
          initialMode={mode}
          initialChatPrompt={initialChatPrompt}
          allowedServices={MEDIA_GENERATIVE_SERVICES}
        />
      )}
    </>
  );
}
