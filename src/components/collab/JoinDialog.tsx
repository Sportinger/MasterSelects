import { useEffect, useRef, useState, type FormEvent } from 'react';
import { getCollabName, readInvitation, setCollabName } from '../../services/collab/roomSocket';
import { keepInvitation } from '../../services/collab/pendingInvitation';
import { pickNewProjectParent, type NewProjectParent } from '../../services/project/core/ProjectCoreService';
import { isFsaPickerAvailable } from '../../services/project/core/projectRootAccess';
import { isBrowserStorageUnavailableError } from '../../services/project/core/browserStorageFailure';
import { isBrowserStorageFallbackActive } from '../../services/project/core/browserStorageRoot';
import { useAccountStore } from '../../stores/accountStore';
import { useCollabStore } from '../../stores/collabStore';
import { useEngineStore } from '../../stores/engineStore';
import type { JoinLoad } from '../../services/collab/media/joinLoad';
import { formatBytes } from './formatBytes';
import { CollabDialog } from './CollabDialog';
import { isInAppBrowser } from './inAppBrowser';
import { OpenElsewhere } from './OpenElsewhere';
import { plural, t, tx } from '../../i18n';

/** Only some browsers, such as Chrome on Android, say which network they use. */
const onMobileData = (): boolean =>
  (navigator as Navigator & { connection?: { type?: string } }).connection?.type === 'cellular';

export function JoinDialog({
  link,
  onClose,
  onSignIn,
  onJoined,
}: {
  link: string;
  onClose: () => void;
  onSignIn: () => void;
  onJoined: () => void;
}) {
  // Only a clear answer counts: without one (offline) the attempt itself says what is wrong.
  const signedOut = useAccountStore(state => state.session?.authenticated === false),
    checkSignedIn = useAccountStore(state => state.checkSignedIn);
  const { available, features } = useCollabStore(),
    guests = features.includes('guests');
  const canPickFolder = isFsaPickerAvailable();
  const noPicture = useEngineStore(state => state.engineInitFailed) || !navigator.gpu;
  const [name, setName] = useState(getCollabName),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null);
  const [place, setPlace] = useState<'browser' | 'folder'>('browser'),
    folder = useRef<NewProjectParent | null>(null);
  const [noStorage, setNoStorage] = useState(false);
  const attempt = useRef<AbortController | null>(null);
  useEffect(() => () => attempt.current?.abort(), []);
  const [load, setLoad] = useState<JoinLoad | null>(null),
    decide = useRef<((folder: NewProjectParent | null) => void) | null>(null);
  const choose = (next: JoinLoad) =>
    new Promise<NewProjectParent | null>(resolve => {
      decide.current = resolve;
      setLoad(next);
      setBusy(false);
    });
  const join = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    if (place === 'folder' && !folder.current) {
      try {
        folder.current = await pickNewProjectParent({ throwOnFailure: true });
      } catch (reason) {
        setError(t('The folder could not be used: {reason}', { reason: reason instanceof Error ? reason.message : String(reason) }));
      }
      if (!folder.current) {
        setBusy(false);
        return;
      }
    }
    decide.current?.(place === 'folder' ? folder.current : null);
  };
  const connect = async (event: FormEvent) => {
    event.preventDefault();
    const invitation = readInvitation(link);
    if (!invitation || busy) return;
    const controller = new AbortController();
    attempt.current = controller;
    setBusy(true);
    setError(null);
    setCollabName(name);
    if (!invitation.lan && !guests) {
      // The session may have ended since the page was opened, and the room cannot tell the browser why it stays shut.
      const signedIn = await checkSignedIn();
      if (controller.signal.aborted) return;
      if (signedIn === false) {
        attempt.current = null;
        setBusy(false);
        return;
      }
    }
    try {
      // Before anyone sees this person join: without a folder to choose, the copy needs browser storage.
      if (!canPickFolder)
        await (await import('../../services/project/core/browserStorageRescue')).proveBrowserStorage();
      if (controller.signal.aborted) return;
      await (await import('../../services/collab/joinProject')).joinProject(invitation, controller.signal, choose);
      attempt.current = null;
      onJoined();
    } catch (reason) {
      if (!controller.signal.aborted) {
        if (isBrowserStorageUnavailableError(reason)) setNoStorage(true);
        setError(reason instanceof Error ? reason.message : String(reason));
        setLoad(null);
        setBusy(false);
      }
    }
  };
  const invitation = readInvitation(link);
  if (!invitation)
    return (
      <CollabDialog title={t('Join a shared project')} onClose={onClose}>
        <p className="collab-error" role="alert">
          {t('This link is not complete. The part behind # is missing or cut off. Ask for the whole link and open it again.')}
        </p>
      </CollabDialog>
    );
  if (noStorage)
    return (
      <CollabDialog title={t('Join a shared project')} onClose={onClose}>
        <p className="collab-error" role="alert">
          {isInAppBrowser()
            ? t('This in-app browser cannot keep a project. Open the link in Chrome or Safari.')
            : t('This browser cannot keep a project here. Private windows, browsers inside apps and a full device can cause this. Open the link in a normal Chrome or Safari window.')}
        </p>
        <OpenElsewhere link={link} />
      </CollabDialog>
    );
  const warning = noPicture && (
    <p className="collab-error" role="note">
      {t('This browser cannot show the picture, because WebGPU is not available here. The preview stays black; the timeline still works. For the picture, open the link in a current Chrome or Edge on a computer.')}
    </p>
  );
  const signIn = () => {
    keepInvitation(link);
    onSignIn();
  };
  if (signedOut && available && !guests && !invitation.lan)
    return (
      <CollabDialog title={t('Join a shared project')} onClose={onClose}>
        <p>{t('Editing together needs an account. Sign in, and you continue here with this link.')}</p>
        {warning}
        <button type="button" data-autofocus className="collab-primary" onClick={signIn}>
          {t('Sign in to join')}
        </button>
      </CollabDialog>
    );
  if (load)
    return (
      <CollabDialog title={t('Join a shared project')} onClose={onClose}>
        <form
          onSubmit={event => {
            void join(event);
          }}
        >
          <div className="collab-load">
            <span>
              <strong>{load.files}</strong>
              {plural(load.files, 'file', 'files')}
            </span>
            {load.now > 0 && (
              <span>
                <strong>
                  {load.about && '~'}
                  {formatBytes(load.now)}
                </strong>
                {load.originals ? t('original files') : tx('size to load', 'now')}
              </span>
            )}
            {load.playing > 0 && (
              <span>
                <strong>~{formatBytes(load.playing)}</strong>
                {t('while playing')}
              </span>
            )}
          </div>
          {load.projectOnly && <small>{t('Only the edit, history, comments and media references are stored. Relink missing originals locally.')}</small>}
          {onMobileData() && <small>{t('You are on mobile data.')}</small>}
          {canPickFolder && (
            <label>
              {t('Keep your copy')}
              <select
                value={place}
                disabled={busy}
                onChange={event => {
                  folder.current = null;
                  setPlace(event.target.value as typeof place);
                }}
              >
                <option value="browser">{t('In this browser')}</option>
                <option value="folder">{t('In a folder you choose')}</option>
              </select>
            </label>
          )}
          <button type="submit" autoFocus className="collab-primary" disabled={busy}>
            {busy ? t('Joining…') : t('Join')}
          </button>
        </form>
        {place === 'browser' && isBrowserStorageFallbackActive() && !busy && (
          <>
            <p className="collab-error" role="note">
              {t('Your copy is not kept on this device: it can be gone when you close this window. To keep it, open the link in a normal Chrome or Safari window.')}
            </p>
            <OpenElsewhere link={link} />
          </>
        )}
        {error && (
          <p className="collab-error" role="alert">
            {error}
          </p>
        )}
      </CollabDialog>
    );
  return (
    <CollabDialog title={t('Join a shared project')} onClose={onClose}>
      <p>{t('You get your own copy. It stays in sync with everyone else.')}</p>
      {warning}
      <form
        onSubmit={event => {
          void connect(event);
        }}
      >
        <label>
          {t('Your name, as others see it')}
          <input data-autofocus value={name} maxLength={60} required onChange={event => setName(event.target.value)} />
        </label>
        <button type="submit" className="collab-primary" disabled={busy || !name.trim()}>
          {busy ? t('Connecting…') : t('Continue')}
        </button>
      </form>
      {signedOut && guests && !invitation.lan && !busy && (
        <p className="collab-guest">
          {t('You join as a guest.')}{' '}
          <button type="button" className="collab-link" onClick={signIn}>
            {t('Sign in instead')}
          </button>
        </p>
      )}
      {error && (
        <p className="collab-error" role="alert">
          {error}
        </p>
      )}
    </CollabDialog>
  );
}
