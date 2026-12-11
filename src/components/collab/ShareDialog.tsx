import { useState } from 'react';
import { IconDeviceDesktop } from '@tabler/icons-react';
import { announcedLater } from '../../collab/features';
import type { CollabRole } from '../../collab/protocol';
import { getActiveProject } from '../../services/collab/editorCollab';
import { otherDevices } from '../../services/collab/stage/renderDevice';
import { getCollabName, setCollabName } from '../../services/collab/roomSocket';
import { NativeHelperClient } from '../../services/nativeHelper/NativeHelperClient';
import { isFsaPickerAvailable } from '../../services/project/core/projectRootAccess';
import { pickNewProjectParent } from '../../services/project/core/ProjectCoreService';
import { isInBrowserStorage } from '../../services/project/permanentSave/moveProjectToFolder';
import { projectFileService } from '../../services/project/ProjectFileService';
import { getActiveRepositorySession } from '../../services/project/repository/lifecycle/editorRepositoryLifecycle';
import { useAccountStore } from '../../stores/accountStore';
import { ROLE_LABELS, useCollabStore } from '../../stores/collabStore';
import { featureLabel } from './collabLabels';
import { CloudStorageSection } from './CloudStorageSection';
import { CollabDialog } from './CollabDialog';
import { ShareInvite } from './ShareInvite';
import { SharePeople } from './SharePeople';
import { t } from '../../i18n';

const ROLES = Object.keys(ROLE_LABELS) as CollabRole[];
const collab = () => import('../../services/collab/editorCollab');
/** The devices `otherDevices` names ("Your other device", "Ann’s computer") as options of the picture choice. */
function fromDevice(name: string): string {
  if (name === 'Your other device') return t('From your other device');
  const owner = /^(.+)’s computer$/u.exec(name)?.[1];
  return owner ? t('From {name}’s computer', { name: owner }) : t('From {device}', { device: name.replace(/^Your/u, 'your') });
}

export function ShareDialog({ onClose }: { onClose: () => void }) {
  const {
    roomId,
    room,
    member,
    connection,
    relayed,
    watchers,
    available,
    features,
    lanRoom,
    offlineEditor,
    deviceId,
    pictureFrom,
  } = useCollabStore();
  const signedIn = useAccountStore(state => state.session?.authenticated === true),
    openAuthDialog = useAccountStore(state => state.openAuthDialog),
    openPricingDialog = useAccountStore(state => state.openPricingDialog);
  const [name, setName] = useState(getCollabName),
    [where, setWhere] = useState<'internet' | 'network'>(available ? 'internet' : 'network'),
    [role, setRole] = useState<CollabRole>('edit');
  const [link, setLink] = useState<string | null>(null),
    [copied, setCopied] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };
  const [moving, setMoving] = useState<string | null>(null),
    [moved, setMoved] = useState<string | null>(null);
  // Joining puts the copy into the browser unless a folder is chosen; cleared website data would remove it.
  const move = () =>
    run(async () => {
      const folder = await pickNewProjectParent({ throwOnFailure: true });
      if (!folder) return;
      setMoving(t('Moving your copy…'));
      try {
        setMoved(await projectFileService.moveToFolder(folder, files => setMoving(t('Moving your copy… {count} files', { count: files }))));
      } finally {
        setMoving(null);
      }
    });
  const lan = lanRoom !== null,
    helper = features.includes('network') && NativeHelperClient.supportsLan();
  const later = announcedLater(features).map(featureLabel);
  const inWork = later.length > 0 && <p className="ms-menu-note collab-later">{t('In the works: {features}.', { features: later.join(', ') })}</p>;
  const failure = error && (
    <p className="ms-menu-message is-error" role="alert">
      {error}
    </p>
  );
  const invited = ROLES.filter(option => features.includes('review') || option === 'edit' || option === 'manage');
  if (moving)
    return (
      <CollabDialog title={t('Move to a folder')} onClose={() => {}} look="menu">
        <p className="ms-menu-message" role="status">{moving}</p>
        <p className="ms-menu-note">{t('Keep this tab open. You are connected again afterwards.')}</p>
      </CollabDialog>
    );
  if (!roomId)
    return (
      <CollabDialog title={t('Edit together')} onClose={onClose} look="menu">
        {available && helper && (
          <div className="ms-share-access" role="radiogroup" aria-label={t('Where to share')}>
            {(['internet', 'network'] as const).map(option => (
              <label key={option} className="ms-share-choice" data-checked={option === where}>
                <input type="radio" name="ms-share-where" value={option} checked={option === where} onChange={() => setWhere(option)} />
                {option === 'internet' ? t('Over the internet') : t('In this network only, works without internet')}
              </label>
            ))}
          </div>
        )}
        <p className="ms-menu-sub">
          {t('Others open your project through a link and edit it with you at the same time.')}{' '}
          {where === 'network'
            ? t('It runs on this computer while the project is open here; nobody needs an account.')
            : t('It runs between your devices while one of you has it open, and is encrypted so that only people with a link can read it.')}{' '}
          {t('Older MasterSelects versions can no longer open a shared project.')}
        </p>
        {signedIn || where === 'network' ? (
          <form
            className="ms-share-form"
            onSubmit={event => {
              event.preventDefault();
              void run(async () => {
                setCollabName(name);
                await (await collab()).shareProject(where);
              });
            }}
          >
            <label className="ms-menu-kicker" htmlFor="ms-share-name">
              {t('Your name, as others see it')}
            </label>
            <div className="ms-menu-row is-stacking">
              <input
                id="ms-share-name"
                className="ms-menu-field"
                data-autofocus
                value={name}
                maxLength={60}
                required
                onChange={event => setName(event.target.value)}
              />
              <button type="submit" className="ms-menu-primary" disabled={busy || !name.trim()}>
                {busy ? t('Sharing…') : t('Share project')}
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            data-autofocus
            className="ms-menu-primary ms-menu-wide"
            onClick={() => {
              onClose();
              openAuthDialog();
            }}
          >
            {t('Sign in to share')}
          </button>
        )}
        {inWork}
        {failure}
      </CollabDialog>
    );
  const online = new Set(room?.peers.map(peer => peer.memberId)),
    manages = member?.role === 'manage' && room?.online === true;
  // The tab that speaks for this device receives the picture.
  const devices =
    getActiveProject()?.remotePicture && (member?.role === 'edit' || member?.role === 'manage')
      ? otherDevices({ room, member, deviceId })
      : [];
  const invite = () =>
    run(async () => {
      const created = await (await collab()).inviteToProject(role);
      setLink(created);
      // Without clipboard access the link stays selectable in the field.
      setCopied(
        await navigator.clipboard.writeText(created).then(
          () => true,
          () => false,
        ),
      );
    });
  const notices: { text: string; alert?: boolean }[] = [];
  if (connection === 'refused')
    notices.push({
      alert: true,
      text: !signedIn && !lan
        ? t('You no longer have access to the shared project. Your copy stays on this device. If you joined with an account, sign in and reload the page.')
        : t('You no longer have access to the shared project. Your copy stays on this device.'),
    });
  if (connection === 'reload')
    notices.push({ text: t('Reload the page to go on editing with the others. Your edits are kept and sent after the reload.') });
  if (connection === 'offline')
    notices.push({ text: t('Not connected. Keep editing; your changes are sent when someone with the project is reachable.') });
  if (lanRoom && !lanRoom.open && !lanRoom.paused)
    notices.push({ alert: true, text: t('Other devices cannot reach this project. Start the Native Helper on this computer.') });
  if (relayed)
    notices.push({
      text: t('Connected through the MasterSelects relay, because your networks allow no direct line. Edits stay encrypted on the way.'),
    });
  if (watchers.length > 0) notices.push({ text: t('Watching your preview now: {names}', { names: watchers.join(', ') }) });
  if (room?.relay === 'limit')
    notices.push({
      alert: true,
      text: t('This project has used up its relay traffic for this month. People in other networks may not reach you until next month.'),
    });
  return (
    <CollabDialog title={t('People in this project')} onClose={onClose} look="menu" wide>
      {notices.map(notice => (
        <p key={notice.text} className={notice.alert ? 'ms-menu-message is-error' : 'ms-menu-message'} role={notice.alert ? 'alert' : undefined}>
          {notice.text}
        </p>
      ))}
      {lanRoom && (
        <div className="ms-menu-glass ms-share-line">
          <span className="ms-menu-sub">
            {lanRoom.paused
              ? t('Closed: no device in the network can connect.')
              : lanRoom.open
                ? t('Open to devices with a link.')
                : t('Waiting for the Native Helper.')}{' '}
            {offlineEditor === 'saving'
              ? t('Keeping the editor on this device for use without internet…')
              : offlineEditor === 'failed'
                ? t('The editor could not be kept on this device. Without internet, do not reload it.')
                : t('Runs on this computer for your network.')}
            {offlineEditor === 'ready' && (
              <> {t('The editor also opens here without internet. Other devices need to open their link once while they have internet.')}</>
            )}
          </span>
          <button
            type="button"
            className="ms-menu-secondary"
            role="switch"
            aria-checked={!lanRoom.paused}
            onClick={event => {
              if (event.detail > 0) event.currentTarget.blur();
              void collab().then(({ pauseLan }) => pauseLan(!lanRoom.paused));
            }}
          >
            {lanRoom.paused ? t('Open to network') : t('Close to network')}
          </button>
        </div>
      )}
      <div className="ms-share-columns">
        {manages && (
          <ShareInvite
            roles={invited}
            role={role}
            onRole={next => {
              setRole(next);
              setLink(null);
            }}
            link={link}
            copied={copied}
            busy={busy}
            closed={lanRoom?.open === false}
            lan={lan}
            guests={features.includes('guests')}
            onInvite={() => {
              void invite();
            }}
          />
        )}
        <SharePeople
          members={room?.members ?? []}
          online={online}
          me={member?.memberId ?? null}
          manages={manages}
          guestsEdit={features.includes('guests')}
          onRole={(memberId, next) => {
            setLink(null);
            void collab().then(({ manageRoom }) => manageRoom({ type: 'member-role', memberId, role: next }));
          }}
        />
      </div>
      {features.includes('cloud') && signedIn && !lan && roomId && (
        <CloudStorageSection
          roomId={roomId}
          me={member?.memberId ?? null}
          managers={room?.members.filter(person => person.role === 'manage') ?? []}
          // The plans open over the editor, so this window closes first.
          onShowPlans={() => {
            onClose();
            openPricingDialog();
          }}
        />
      )}
      {moved ? (
        <p className="ms-menu-message is-success" role="status">{t('Your copy is now in the folder “{folder}”.', { folder: moved })}</p>
      ) : (
        isFsaPickerAvailable() &&
        isInBrowserStorage(getActiveRepositorySession()) && (
          <div className="ms-menu-glass ms-share-line">
            <span className="ms-menu-sub">
              <IconDeviceDesktop size={16} stroke={1.8} aria-hidden="true" /> {t('Your copy is kept in this browser.')}
            </span>
            <button
              type="button"
              className="ms-menu-secondary"
              disabled={busy}
              onClick={() => {
                void move();
              }}
            >
              {t('Move to a folder')}
            </button>
          </div>
        )
      )}
      {devices.length > 0 && (
        <div className="ms-menu-glass ms-share-line">
          <label className="ms-menu-sub" htmlFor="ms-share-picture">
            {t('Preview picture')}
          </label>
          <select
            id="ms-share-picture"
            className="ms-share-select"
            value={pictureFrom ?? ''}
            onChange={event => useCollabStore.setState({ pictureFrom: event.target.value || null })}
          >
            <option value="">{t('From this device')}</option>
            {devices.map(device => (
              <option key={device.id} value={device.id}>
                {fromDevice(device.name)}
              </option>
            ))}
          </select>
        </div>
      )}
      {inWork}
      {failure}
    </CollabDialog>
  );
}
