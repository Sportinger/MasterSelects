import { useState } from 'react';
import { announcedLater, COLLAB_FEATURES } from '../../collab/features';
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
import { CloudStorageSection } from './CloudStorageSection';
import { CollabDialog } from './CollabDialog';
import { InviteCode } from './InviteCode';

const ROLES = Object.keys(ROLE_LABELS) as CollabRole[];
const collab = () => import('../../services/collab/editorCollab');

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
    openAuthDialog = useAccountStore(state => state.openAuthDialog);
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
      setMoving('Moving your copy…');
      try {
        setMoved(await projectFileService.moveToFolder(folder, files => setMoving(`Moving your copy… ${files} files`)));
      } finally {
        setMoving(null);
      }
    });
  const lan = lanRoom !== null,
    helper = features.includes('network') && NativeHelperClient.supportsLan();
  const later = announcedLater(features).map(feature => COLLAB_FEATURES[feature]);
  const inWork = later.length > 0 && (
    <p className="collab-later">
      <small>In the works: {later.join(', ')}.</small>
    </p>
  );
  const invited = ROLES.filter(option => features.includes('review') || option === 'edit' || option === 'manage');
  if (moving)
    return (
      <CollabDialog title="Move to a folder" onClose={() => {}}>
        <p role="status">{moving}</p>
        <p>Keep this tab open. You are connected again afterwards.</p>
      </CollabDialog>
    );
  if (!roomId)
    return (
      <CollabDialog title="Edit together" onClose={onClose}>
        {available && helper && (
          <select
            aria-label="Where to share"
            value={where}
            onChange={event => setWhere(event.target.value as typeof where)}
          >
            <option value="internet">Over the internet</option>
            <option value="network">In this network only, works without internet</option>
          </select>
        )}
        <p>
          Others open your project through a link and edit it with you at the same time.{' '}
          {where === 'network'
            ? 'It runs on this computer while the project is open here; nobody needs an account.'
            : 'It runs between your devices while one of you has it open, and is encrypted so that only people with a link can read it.'}{' '}
          Older MasterSelects versions can no longer open a shared project.
        </p>
        {signedIn || where === 'network' ? (
          <form
            onSubmit={event => {
              event.preventDefault();
              void run(async () => {
                setCollabName(name);
                await (await collab()).shareProject(where);
              });
            }}
          >
            <label>
              Your name, as others see it
              <input
                data-autofocus
                value={name}
                maxLength={60}
                required
                onChange={event => setName(event.target.value)}
              />
            </label>
            <button type="submit" className="collab-primary" disabled={busy || !name.trim()}>
              {busy ? 'Sharing…' : 'Share project'}
            </button>
          </form>
        ) : (
          <button
            type="button"
            data-autofocus
            className="collab-primary"
            onClick={() => {
              onClose();
              openAuthDialog();
            }}
          >
            Sign in to share
          </button>
        )}
        {inWork}
        {error && (
          <p className="collab-error" role="alert">
            {error}
          </p>
        )}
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
  return (
    <CollabDialog title="People in this project" onClose={onClose}>
      {connection === 'refused' && (
        <p className="collab-error" role="alert">
          You no longer have access to the shared project. Your copy stays on this device.
          {!signedIn && !lan && ' If you joined with an account, sign in and reload the page.'}
        </p>
      )}
      {connection === 'offline' && (
        <p>Not connected. Keep editing; your changes are sent when someone with the project is reachable.</p>
      )}
      {lanRoom && !lanRoom.open && !lanRoom.paused && (
        <p className="collab-error" role="alert">
          Other devices cannot reach this project. Start the Native Helper on this computer.
        </p>
      )}
      {lanRoom && (
        <div className="collab-network">
          <span>
            {lanRoom.paused
              ? 'Closed: no device in the network can connect.'
              : lanRoom.open
                ? 'Open to devices with a link.'
                : 'Waiting for the Native Helper.'}
          </span>
          <button
            type="button"
            className="collab-primary"
            onClick={() => {
              void collab().then(({ pauseLan }) => pauseLan(!lanRoom.paused));
            }}
          >
            {lanRoom.paused ? 'Open to network' : 'Close to network'}
          </button>
        </div>
      )}
      {lan && (
        <p>
          {offlineEditor === 'saving'
            ? 'Keeping the editor on this device for use without internet…'
            : offlineEditor === 'failed'
              ? 'The editor could not be kept on this device. Without internet, do not reload it.'
              : 'Runs on this computer for your network.'}
          {offlineEditor === 'ready' &&
            ' The editor also opens here without internet. Other devices need to open their link once while they have internet.'}
        </p>
      )}
      {relayed && (
        <p>
          Connected through the MasterSelects relay, because your networks allow no direct line. Edits stay encrypted on
          the way.
        </p>
      )}
      {watchers.length > 0 && <p>Watching your preview now: {watchers.join(', ')}</p>}
      {room?.relay === 'limit' && (
        <p className="collab-error">
          This project has used up its relay traffic for this month. People in other networks may not reach you until
          next month.
        </p>
      )}
      <ul className="collab-people">
        {room?.members.map(person => (
          <li key={person.memberId}>
            <span
              className="collab-dot"
              data-online={online.has(person.memberId)}
              title={online.has(person.memberId) ? 'Here now' : 'Away'}
            />
            <span className="collab-name">
              {person.name}
              {person.memberId === member?.memberId && ' (you)'}
              {person.guest && ' · guest'}
            </span>
            {manages && person.memberId !== member?.memberId ? (
              <select
                aria-label={`Access of ${person.name}`}
                value={person.role}
                onChange={event => {
                  const next = event.target.value;
                  setLink(null);
                  void collab().then(({ manageRoom }) =>
                    manageRoom({
                      type: 'member-role',
                      memberId: person.memberId,
                      role: next === 'remove' ? null : (next as CollabRole),
                    }),
                  );
                }}
              >
                {ROLES.filter(
                  option =>
                    !person.guest ||
                    option === person.role ||
                    option === 'view' ||
                    option === 'comment' ||
                    (option === 'edit' && features.includes('guests')),
                ).map(option => (
                  <option key={option} value={option}>
                    {ROLE_LABELS[option]}
                  </option>
                ))}
                <option value="remove">Remove</option>
              </select>
            ) : (
              <span className="collab-role">{ROLE_LABELS[person.role]}</span>
            )}
          </li>
        ))}
      </ul>
      {features.includes('cloud') && signedIn && !lan && roomId && (
        <CloudStorageSection
          roomId={roomId}
          me={member?.memberId ?? null}
          managers={room?.members.filter(person => person.role === 'manage') ?? []}
        />
      )}
      {manages && room.members.length > 1 && (
        <p>
          <small>Removing someone or lowering their access also ends the open links that would let them back in.</small>
        </p>
      )}
      {moved ? (
        <p role="status">Your copy is now in the folder “{moved}”.</p>
      ) : (
        isFsaPickerAvailable() &&
        isInBrowserStorage(getActiveRepositorySession()) && (
          <div className="collab-network">
            <span>Your copy is kept in this browser.</span>
            <button
              type="button"
              className="collab-primary"
              disabled={busy}
              onClick={() => {
                void move();
              }}
            >
              Move to a folder
            </button>
          </div>
        )
      )}
      {devices.length > 0 && (
        <label className="collab-picture">
          Preview picture
          <select
            value={pictureFrom ?? ''}
            onChange={event => useCollabStore.setState({ pictureFrom: event.target.value || null })}
          >
            <option value="">From this device</option>
            {devices.map(device => (
              <option key={device.id} value={device.id}>
                From {device.name.replace(/^Your/u, 'your')}
              </option>
            ))}
          </select>
        </label>
      )}
      {manages && (
        <div className="collab-invite">
          <select
            aria-label="Access for the invitation"
            value={role}
            onChange={event => {
              setRole(event.target.value as CollabRole);
              setLink(null);
            }}
          >
            {invited.map(option => (
              <option key={option} value={option}>
                {ROLE_LABELS[option]}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-autofocus
            className="collab-primary"
            disabled={busy || lanRoom?.open === false}
            onClick={() => {
              void invite();
            }}
          >
            Create link
          </button>
          {link && (
            <input readOnly value={link} aria-label="Invitation link" onFocus={event => event.target.select()} />
          )}
          {link && lan && <InviteCode link={link} />}
          <small>
            {link
              ? `${copied ? 'Copied. ' : ''}Works for 30 days.`
              : role === 'view' || role === 'comment'
                ? 'Opens a page with your live preview and the comments. Works without an account.'
                : lan
                  ? 'For devices in this network. Works without an account.'
                  : !features.includes('guests')
                    ? 'Needs a MasterSelects account.'
                    : role === 'manage'
                      ? 'Managing needs an account; without one people can edit.'
                      : 'Works without an account: anyone with the link can edit.'}
          </small>
        </div>
      )}
      {inWork}
      {error && (
        <p className="collab-error" role="alert">
          {error}
        </p>
      )}
    </CollabDialog>
  );
}
