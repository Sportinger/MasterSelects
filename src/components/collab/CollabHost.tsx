import { useEffect } from 'react';
import { readInvitation } from '../../services/collab/roomSocket';
import { useCollabStore } from '../../stores/collabStore';
import { JoinDialog } from './JoinDialog';
import { ShareDialog } from './ShareDialog';
import './Collab.css';

const MESSAGE_MS = 8000;

/** Sharing dialogs, invitation links and messages about own edits. */
export function CollabHost({ onProjectOpened }: { onProjectOpened: () => void }) {
  const { dialog, invitation, messages, setDialog, dismissMessage } = useCollabStore();
  useEffect(() => {
    const read = () => {
      const { href } = window.location;
      if (!readInvitation(href)) return;
      // The secret must not stay in the address bar or the history.
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      setDialog('join', href);
    };
    read(); window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [setDialog]);
  const message = messages[0];
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => dismissMessage(message.id), MESSAGE_MS);
    return () => window.clearTimeout(timer);
  }, [message, dismissMessage]);
  return (
    <>
      {dialog === 'share' && <ShareDialog onClose={() => setDialog(null)} />}
      {dialog === 'join' && invitation && <JoinDialog key={invitation} link={invitation} onClose={() => setDialog(null)} onJoined={() => { setDialog(null); onProjectOpened(); }} />}
      {message && (
        <div className="collab-message" role="status" aria-live="polite">
          <span><strong>{message.text}</strong>{message.detail && <small>{message.detail}</small>}</span>
          {messages.length > 1 && <span className="collab-message-count">{messages.length - 1} more</span>}
          {message.restore && <button type="button" className="collab-message-action" onClick={() => { const { restore } = message; dismissMessage(message.id); void import('../../services/collab/editorCollab').then(({ restoreOwnValues }) => restoreOwnValues(restore!)); }}>Use mine</button>}
          <button type="button" onClick={() => dismissMessage(message.id)} aria-label="Dismiss">×</button>
        </div>
      )}
    </>
  );
}
