import { useEffect, useRef, useState, type FormEvent } from 'react';
import { getCollabName, readInvitation, setCollabName } from '../../services/collab/roomSocket';
import { CollabDialog } from './CollabDialog';

export function JoinDialog({ link, onClose, onJoined }: { link: string; onClose: () => void; onJoined: () => void }) {
  const [name, setName] = useState(getCollabName), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const attempt = useRef<AbortController | null>(null);
  useEffect(() => () => attempt.current?.abort(), []);
  const join = async (event: FormEvent) => {
    event.preventDefault();
    const invitation = readInvitation(link);
    if (!invitation || busy) return;
    const controller = new AbortController(); attempt.current = controller;
    setBusy(true); setError(null); setCollabName(name);
    try { await (await import('../../services/collab/editorCollab')).joinProject(invitation, controller.signal); attempt.current = null; onJoined(); }
    catch (reason) { if (!controller.signal.aborted) { setError(reason instanceof Error ? reason.message : String(reason)); setBusy(false); } }
  };
  if (!readInvitation(link)) return (
    <CollabDialog title="Join a shared project" onClose={onClose}>
      <p className="collab-error" role="alert">This link is not complete. The part behind # is missing or cut off. Ask for the whole link and open it again.</p>
    </CollabDialog>
  );
  return (
    <CollabDialog title="Join a shared project" onClose={onClose}>
      <p>You get your own copy in this browser. It stays in sync with everyone else.</p>
      <form onSubmit={event => { void join(event); }}>
        <label>Your name, as others see it<input data-autofocus value={name} maxLength={60} required onChange={event => setName(event.target.value)} /></label>
        <button type="submit" className="collab-primary" disabled={busy || !name.trim()}>{busy ? 'Joining…' : 'Join'}</button>
      </form>
      {error && <p className="collab-error" role="alert">{error}</p>}
    </CollabDialog>
  );
}
