import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';

import { TAP_TO_LOAD, useCollabStore, useMediaNote } from '../../../stores/collabStore';
import { useMediaStore } from '../../../stores/mediaStore';
import { t } from '../../../i18n';

type ReconnectState = 'idle' | 'reconnecting' | 'restored' | 'unavailable';

interface MediaReconnectButtonProps {
  mediaFileId: string;
  variant?: 'inline' | 'overlay';
}

const RESET_DELAY_MS = 2200;

export function MediaReconnectButton({
  mediaFileId,
  variant = 'inline',
}: MediaReconnectButtonProps) {
  const reloadFile = useMediaStore((store) => store.reloadFile);
  // In a shared project the file may still come from another device.
  const note = useMediaNote(mediaFileId);
  const [state, setState] = useState<ReconnectState>('idle');
  const resetTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => () => {
    mountedRef.current = false;
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
  }, []);

  const stopPointerPropagation = (event: PointerEvent<HTMLButtonElement>) => {
    event.stopPropagation();
  };

  const stopMousePropagation = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
  };

  const resetLater = () => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = window.setTimeout(() => {
      setState('idle');
      resetTimerRef.current = null;
    }, RESET_DELAY_MS);
  };

  const handleReconnect = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (state === 'reconnecting') return;
    if (note?.preview || note?.label === TAP_TO_LOAD) {
      event.currentTarget.blur();
      if (note.label !== TAP_TO_LOAD) useCollabStore.setState((store) => ({ messages: [...store.messages, { id: crypto.randomUUID(), text: t(note.label), detail: note.detail }] }));
      void import('../../../services/collab/media/sharedMedia').then(({ fetchOriginal }) => fetchOriginal(mediaFileId));
      return;
    }

    setState('reconnecting');
    try {
      const restored = await reloadFile(mediaFileId);
      if (!mountedRef.current) return;
      setState(restored ? 'restored' : 'unavailable');
      // Touch devices show no tooltip.
      if (!restored && note) useCollabStore.setState((store) => ({ messages: [...store.messages, { id: crypto.randomUUID(), text: t(note.label), detail: note.detail }] }));
    } catch {
      if (!mountedRef.current) return;
      setState('unavailable');
    }
    resetLater();
  };

  const label = state === 'reconnecting'
    ? t('Reconnecting…')
    : state === 'restored'
      ? t('Reconnected')
      : state === 'unavailable'
        ? t('Unavailable')
        // Note labels are translated where they are made, except the msg()-marked ones (TAP_TO_LOAD, loading).
        : note ? t(note.label) : t('Reconnect');
  const title = note ? note.detail : state === 'unavailable'
    ? t('Saved file access is unavailable. Use Relink in the Media panel to locate the file.')
    : t('Reconnect using saved file access (no file picker)');

  return (
    <button
      type="button"
      className={`media-reconnect-button ${variant === 'overlay' ? 'overlay' : 'inline'} ${state}${note ? ' noted' : ''}`}
      aria-label={t('{action} media file', { action: label })}
      title={title}
      disabled={state === 'reconnecting'}
      onClick={handleReconnect}
      onPointerDown={stopPointerPropagation}
      onMouseDown={stopMousePropagation}
      onDoubleClick={stopMousePropagation}
    >
      <svg className="media-reconnect-button-icon" viewBox="0 0 16 16" aria-hidden="true">
        {state === 'restored' ? (
          <path d="M3 8.4 6.2 11.5 13 4.5" />
        ) : (
          <>
            <path d="M12.8 7A5 5 0 0 0 4 4.2" />
            <path d="M3.2 4.2H7V8" />
            <path d="M3.2 9A5 5 0 0 0 12 11.8" />
            <path d="M12.8 11.8H9V8" />
          </>
        )}
      </svg>
      <span className="media-reconnect-button-label">{label}</span>
    </button>
  );
}
