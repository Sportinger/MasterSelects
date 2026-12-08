import { useEffect, useRef, useState, type FormEvent } from 'react';
import { getCollabName, readInvitation, setCollabName } from '../../services/collab/roomSocket';
import { keepInvitation } from '../../services/collab/pendingInvitation';
import { pickNewProjectParent, type NewProjectParent } from '../../services/project/core/ProjectCoreService';
import { isFsaPickerAvailable } from '../../services/project/core/projectRootAccess';
import { useAccountStore } from '../../stores/accountStore';
import { useCollabStore } from '../../stores/collabStore';
import { useEngineStore } from '../../stores/engineStore';
import { CollabDialog } from './CollabDialog';

export function JoinDialog({ link, onClose, onSignIn, onJoined }: { link: string; onClose: () => void; onSignIn: () => void; onJoined: () => void }) {
  // Only a clear answer counts: without one (offline) the attempt itself says what is wrong.
  const signedOut = useAccountStore(state => state.session?.authenticated === false), checkSignedIn = useAccountStore(state => state.checkSignedIn);
  const { available, features } = useCollabStore(), guests = features.includes('guests');
  const canPickFolder = isFsaPickerAvailable();
  const noPicture = useEngineStore(state => state.engineInitFailed) || !navigator.gpu;
  const [name, setName] = useState(getCollabName), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const [place, setPlace] = useState<'browser' | 'folder'>('browser'), folder = useRef<NewProjectParent | null>(null);
  const attempt = useRef<AbortController | null>(null);
  useEffect(() => () => attempt.current?.abort(), []);
  const join = async (event: FormEvent) => {
    event.preventDefault();
    const invitation = readInvitation(link);
    if (!invitation || busy) return;
    const controller = new AbortController(); attempt.current = controller;
    setBusy(true); setError(null); setCollabName(name);
    // First, because the browser only opens its folder dialog right after a click. A second attempt keeps the folder.
    if (place === 'folder' && !folder.current) {
      try { folder.current = await pickNewProjectParent({ throwOnFailure: true }); }
      catch (reason) { setError(`The folder could not be used: ${reason instanceof Error ? reason.message : String(reason)}`); }
      if (controller.signal.aborted) return;
      if (!folder.current) { attempt.current = null; setBusy(false); return; }
    }
    if (!invitation.lan && !guests) {
      // The session may have ended since the page was opened, and the room cannot tell the browser why it stays shut.
      const signedIn = await checkSignedIn();
      if (controller.signal.aborted) return;
      if (signedIn === false) { attempt.current = null; setBusy(false); return; }
    }
    try { await (await import('../../services/collab/editorCollab')).joinProject(invitation, controller.signal, place === 'folder' ? folder.current : null); attempt.current = null; onJoined(); }
    catch (reason) { if (!controller.signal.aborted) { setError(reason instanceof Error ? reason.message : String(reason)); setBusy(false); } }
  };
  const invitation = readInvitation(link);
  if (!invitation) return (
    <CollabDialog title="Join a shared project" onClose={onClose}>
      <p className="collab-error" role="alert">This link is not complete. The part behind # is missing or cut off. Ask for the whole link and open it again.</p>
    </CollabDialog>
  );
  const warning = noPicture && <p className="collab-error" role="note">This browser cannot show the picture, because WebGPU is not available here. The preview stays black; the timeline still works. For the picture, open the link in a current Chrome or Edge on a computer.</p>;
  const signIn = () => { keepInvitation(link); onSignIn(); };
  if (signedOut && available && !guests && !invitation.lan) return (
    <CollabDialog title="Join a shared project" onClose={onClose}>
      <p>Editing together needs an account. Sign in, and you continue here with this link.</p>
      {warning}
      <button type="button" data-autofocus className="collab-primary" onClick={signIn}>Sign in to join</button>
    </CollabDialog>
  );
  return (
    <CollabDialog title="Join a shared project" onClose={onClose}>
      <p>You get your own copy. It stays in sync with everyone else.</p>
      {warning}
      <form onSubmit={event => { void join(event); }}>
        <label>Your name, as others see it<input data-autofocus value={name} maxLength={60} required onChange={event => setName(event.target.value)} /></label>
        {canPickFolder && (
          <label>Keep your copy
            <select value={place} disabled={busy} onChange={event => { folder.current = null; setPlace(event.target.value as typeof place); }}>
              <option value="browser">In this browser</option>
              <option value="folder">In a folder you choose</option>
            </select>
          </label>
        )}
        <button type="submit" className="collab-primary" disabled={busy || !name.trim()}>{busy ? 'Joining…' : 'Join'}</button>
      </form>
      {signedOut && guests && !invitation.lan && !busy && <p className="collab-guest">You join as a guest. <button type="button" className="collab-link" onClick={signIn}>Sign in instead</button></p>}
      {error && <p className="collab-error" role="alert">{error}</p>}
    </CollabDialog>
  );
}
