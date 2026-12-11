import { useEffect } from 'react';
import { showComment } from '../../services/collab/comments';
import { fetchSharingStatus, isBrokenInvitation, readInvitation } from '../../services/collab/roomSocket';
import { forgetInvitation, keptInvitation } from '../../services/collab/pendingInvitation';
import { useAccountStore } from '../../stores/accountStore';
import { useCollabStore } from '../../stores/collabStore';
import { useDockStore } from '../../stores/dockStore';
import { useEditReviewStore } from '../../stores/editReviewStore';
import { JoinDialog } from './JoinDialog';
import { RenderRequests } from './RenderRequests';
import { PresenceOverlay } from './PresenceOverlay';
import { ShowOutputCover } from './ShowControls';
import { ShareDialog } from './ShareDialog';
import { SharingAnnouncement } from './SharingAnnouncement';
import './Collab.css';
import { t } from '../../i18n';

const MESSAGE_MS = 8000;

/** Sharing dialogs, invitation links and messages about own edits. */
export function CollabHost({
  onProjectOpened,
  quiet,
}: {
  onProjectOpened: () => void;
  /** A project is open and nothing else asks for attention. */ quiet: boolean;
}) {
  const { dialog, invitation, messages, setDialog, dismissMessage } = useCollabStore();
  useEffect(() => {
    const read = () => {
      const { href } = window.location;
      if (!readInvitation(href) && !isBrokenInvitation(href)) return;
      const search = new URLSearchParams(window.location.search);
      search.delete('join');
      // The secret must not stay in the address bar or the history.
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + (search.size ? `?${search}` : ''),
      );
      forgetInvitation();
      setDialog('join', href); // the newest link counts
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [setDialog]);
  const signedIn = useAccountStore(state => state.session?.authenticated === true),
    closeAccount = useAccountStore(state => state.closeDialog),
    openAuthDialog = useAccountStore(state => state.openAuthDialog);
  // Back from signing in, here or in the tab that the sign-in mail opened.
  useEffect(() => {
    const kept = signedIn ? keptInvitation() : null;
    if (kept) {
      closeAccount();
      setDialog('join', kept);
    }
  }, [signedIn, closeAccount, setDialog]);
  useEffect(() => {
    void fetchSharingStatus().then(status => useCollabStore.setState(status));
    void import('../../services/collab/lan/offlineEditor').then(({ refreshOfflineEditor }) => refreshOfflineEditor());
  }, []);
  const connected = useCollabStore(state => state.together);
  useEffect(() => {
    if (!connected) return;
    let stop: (() => void) | null = null,
      ended = false;
    void Promise.all([
      import('../../services/collab/presence'),
      import('../../services/collab/media/sharedMedia'),
      import('../../services/collab/chat'),
    ]).then(([{ startPresence }, { startSharedMedia }, { startChat }]) => {
      if (ended) return;
      const ends = [startPresence(), startSharedMedia(), startChat()];
      stop = () => ends.forEach(end => end());
    });
    return () => {
      ended = true;
      stop?.();
    };
  }, [connected]);
  const roomId = useCollabStore(state => state.roomId),
    openReview = useEditReviewStore(state => state.open);
  useEffect(() => {
    if (roomId) openReview(roomId);
  }, [roomId, openReview]);
  const message = messages[0];
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => dismissMessage(message.id), MESSAGE_MS);
    return () => window.clearTimeout(timer);
  }, [message, dismissMessage]);
  return (
    <>
      <SharingAnnouncement quiet={quiet} />
      {connected && <PresenceOverlay />}
      {connected && <ShowOutputCover />}
      {dialog === 'share' && <ShareDialog onClose={() => setDialog(null)} />}
      {dialog === 'join' && invitation && (
        <JoinDialog
          key={invitation}
          link={invitation}
          onClose={() => {
            forgetInvitation();
            setDialog(null);
          }}
          onSignIn={() => {
            setDialog(null);
            openAuthDialog();
          }}
          onJoined={() => {
            forgetInvitation();
            setDialog(null);
            onProjectOpened();
          }}
        />
      )}
      <div className="collab-messages">
        <RenderRequests />
        {message && (
          <div className="collab-message" role="status" aria-live="polite">
            <span>
              <strong>{message.text}</strong>
              {message.detail && <small>{message.detail}</small>}
            </span>
            {messages.length > 1 && <span className="collab-message-count">{t('{count} more', { count: messages.length - 1 })}</span>}
            {message.restore && (
              <button
                type="button"
                className="collab-message-action"
                onClick={() => {
                  const { restore } = message;
                  dismissMessage(message.id);
                  void import('../../services/collab/editorCollab').then(({ restoreOwnValues }) =>
                    restoreOwnValues(restore!),
                  );
                }}
              >
                {t('Use mine')}
              </button>
            )}
            {message.comment && (
              <button
                type="button"
                className="collab-message-action"
                onClick={() => {
                  dismissMessage(message.id);
                  void showComment(message.comment!);
                }}
              >
                {t('Show')}
              </button>
            )}
            {message.review && (
              <button
                type="button"
                className="collab-message-action"
                onClick={() => {
                  dismissMessage(message.id);
                  useEditReviewStore.setState({ view: 'review' });
                  useDockStore.getState().activatePanelType('history');
                }}
              >
                {t('Show list')}
              </button>
            )}
            {message.reload && (
              <button type="button" className="collab-message-action" onClick={() => location.reload()}>
                {t('Reload')}
              </button>
            )}
            <button type="button" onClick={() => dismissMessage(message.id)} aria-label={t('Dismiss')}>
              ×
            </button>
          </div>
        )}
      </div>
    </>
  );
}
