import type { CollabInvite, CollabMember } from '../../../collab/protocol';
import { Room, type RoomConnection, type RoomRecord } from '../../../collab/room/Room';
import type { RoomClientMessage, RoomIdentity, RoomServerMessage } from '../../../collab/room/roomProtocol';
import { MemorySequencerStore } from '../../../collab/sequencer/MemorySequencerStore';
import { openHelperStreamConnection, type HelperConnection } from '../../liveStream/helperStreamClient';
import { useSettingsStore } from '../../../stores/settingsStore';
import { Logger } from '../../logger';
import { CLOSE_REFUSED, type RoomGreeting, type RoomLine } from '../roomLine';
import { readLanAccess, type LanAccess } from './lanLine';
import { t } from '../../../i18n';

const log = Logger.create('LanRoom');
const RETRY_MS = 3000,
  OPEN_MS = 5000,
  HIDDEN_ADDRESS = /[0-9a-f]{8}-[0-9a-f-]{27}\.local/gi;
/** Members and invitations of a room this computer runs. Kept with the project. */
export interface LanRoomState {
  directory: RoomRecord | null;
  members: CollabMember[];
  invites: CollabInvite[];
  /** Closed to the network by the person at this computer. */ paused?: true;
}
export interface LanRoomHooks {
  load(): Promise<LanRoomState | null>;
  save(state: LanRoomState): void;
  /** Null: devices in the network cannot reach the room right now. */ access(
    access: LanAccess | null,
    paused: boolean,
  ): void;
}
interface Device {
  /** Tells the helper that this device may stay. */ admitted?(): void;
  connection: RoomConnection;
  address: string | null;
  deviceId: string | null;
}
type HelperEvent = { type?: unknown; event?: unknown; peer?: number; address?: string; data?: string };

const hex = (bytes: ArrayBuffer): string =>
  [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
const sha256 = async (text: string): Promise<string> =>
  hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
/** Whoever has the link from the main computer may get any role: there is no account to check without internet. */
async function identify(roomId: string, { name, secret }: RoomGreeting): Promise<RoomIdentity | null> {
  if (typeof secret !== 'string' || secret.length < 32 || secret.length > 128) return null;
  return {
    memberId: `lan:${(await sha256(`${roomId}:${secret}`)).slice(0, 32)}`,
    name:
      String(name ?? '')
        .replace(/\p{C}/gu, '')
        .trim()
        .slice(0, 60) || 'Guest',
    kind: 'person',
  };
}

/** Asks the helper to open the room to the network. */
export async function openLanLine(roomId: string): Promise<{ helper: HelperConnection; access: LanAccess }> {
  let helper: HelperConnection;
  try {
    helper = await openHelperStreamConnection({ port: useSettingsStore.getState().nativeHelperPort });
  } catch {
    throw new Error(t('Sharing on this network needs the Native Helper on this computer. Start it and try again.'));
  }
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const fail = (message: string): void => {
      clearTimeout(timer);
      stop();
      helper.close();
      reject(new Error(message));
    };
    const timer = setTimeout(() => fail(t('The Native Helper did not answer. Restart it and try again.')), OPEN_MS);
    const stop = helper.onMessage(value => {
      const answer = value as Record<string, unknown> & { error?: { message?: unknown } };
      // A helper from before this feature cannot read the command, so its answer names no id.
      if (answer.ok === false && answer.id === '') {
        fail(t('Sharing on this network needs a newer Native Helper. Update it and try again.'));
        return;
      }
      if (answer.id !== id) return;
      const access = answer.ok === true ? readLanAccess(answer) : null;
      if (!access) {
        fail(
          answer.ok === true
            ? t('This computer is not connected to a network.')
            : t('The network line could not be opened: {reason}', { reason: String(answer.error?.message ?? t('unknown error')) }),
        );
        return;
      }
      clearTimeout(timer);
      stop();
      resolve({ helper, access });
    });
    helper.sendControl({ cmd: 'lan', id, action: 'open', room: roomId });
  });
}

/**
 * Runs the room of a project for the local network. It is the same room as in the cloud; the helper only carries
 * its messages, because a page cannot accept connections.
 */
export class LanRoom {
  private readonly roomId: string;
  private readonly hooks: LanRoomHooks;
  private readonly store = new MemorySequencerStore();
  private readonly room: Room;
  private readonly devices = new Set<Device>();
  private readonly ready: Promise<void>;
  private directory: RoomRecord | null = null;
  private saved = '';
  private access: LanAccess | null = null;
  private helper: HelperConnection | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;
  private paused = false;
  constructor(roomId: string, hooks: LanRoomHooks) {
    this.roomId = roomId;
    this.hooks = hooks;
    this.room = new Room(
      {
        read: () => this.directory,
        save: record => {
          this.directory = record;
        },
      },
      this.store,
      at => {
        setTimeout(
          () => {
            if (!this.closed) {
              this.room.elect();
              this.keep();
            }
          },
          at - Date.now() + 1,
        );
      },
    );
    this.ready = hooks.load().then(state => {
      if (!state) return;
      this.directory = state.directory;
      this.paused = state.paused === true;
      for (const member of state.members) this.store.saveMember(member);
      for (const invite of state.invites) this.store.saveInvite(invite);
      this.saved = JSON.stringify(state);
    });
    void this.ready.then(() => {
      if (this.paused) hooks.access(null, true);
      else void this.open();
    });
  }
  /** Ends or resumes the access of other devices. Their copies stay with them. */
  setPaused(paused: boolean): void {
    if (this.closed || this.paused === paused) return;
    this.paused = paused;
    this.keep();
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (paused) {
      this.helper?.close();
      this.hooks.access(null, true);
    } else {
      this.hooks.access(null, false);
      void this.open();
    }
  }
  close(): void {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.helper?.close();
    this.helper = null;
  }
  /** The line of the project on this computer, which owns the room. */
  dial = (greeting: RoomGreeting): RoomLine => {
    const line: RoomLine = {
      onopen: null,
      onmessage: null,
      onclose: null,
      send: data => {
        const message = JSON.parse(data) as RoomClientMessage;
        queueMicrotask(() => this.receive(device, message));
      },
      close: () => this.leave(device),
    };
    const device = this.device(
      null,
      data => queueMicrotask(() => line.onmessage?.({ data })),
      () => line.onclose?.({ code: CLOSE_REFUSED }),
    );
    void this.ready.then(async () => {
      const identity = await identify(this.roomId, greeting);
      if (this.closed || !identity) return;
      // Another browser on this computer, or cleared site data: whoever has the project folder owns its room.
      if (
        !this.room.create(identity) &&
        this.store.members().find(member => member.memberId === identity.memberId)?.role !== 'manage'
      )
        this.store.saveMember({
          memberId: identity.memberId,
          name: identity.name,
          kind: identity.kind,
          role: 'manage',
        });
      this.admit(device, identity, null);
      line.onopen?.();
    });
    return line;
  };

  private async open(): Promise<void> {
    this.timer = null;
    try {
      const { helper, access } = await openLanLine(this.roomId);
      if (this.closed || this.paused || this.helper) {
        helper.close();
        return;
      }
      this.helper = helper;
      this.access = access;
      this.hooks.access(access, false);
      const devices = new Map<number, Device & { waiting: Promise<void> }>();
      const lost = (): void => {
        if (this.helper !== helper) return;
        this.helper = null;
        this.access = null;
        this.hooks.access(null, this.paused);
        for (const device of devices.values()) this.leave(device);
        this.later();
      };
      helper.onClose(lost);
      helper.onMessage(value => {
        const { type, event, peer, address, data } = value as HelperEvent;
        if (type !== 'lan') return;
        // Another tab took over the project and with it the room.
        if (event === 'replaced') {
          this.closed = true;
          this.hooks.access(null, false);
          helper.close();
          return;
        }
        if (peer === undefined) return;
        if (event === 'open') {
          const tell = (command: object): void => {
            try {
              helper.sendControl({ cmd: 'lan', id: 'tell', peer, ...command });
            } catch {
              /* closing; its close event follows */
            }
          };
          const device = this.device(
            address ?? null,
            text => tell({ action: 'send', data: text }),
            () => tell({ action: 'drop' }),
          );
          devices.set(
            peer,
            Object.assign(device, { waiting: Promise.resolve(), admitted: () => tell({ action: 'admit' }) }),
          );
          return;
        }
        const device = devices.get(peer);
        if (!device) return;
        if (event === 'closed') {
          devices.delete(peer);
          device.waiting = device.waiting.then(() => this.leave(device));
          return;
        }
        // In order: the greeting is checked asynchronously and the next message may already be here.
        if (event === 'message' && data)
          device.waiting = device.waiting
            .then(() => this.heard(device, data))
            .catch(error => {
              log.warn('A device in the network sent something unreadable', error);
              device.connection.close('format');
            });
      });
    } catch (error) {
      log.info('The network cannot reach this project yet', error);
      this.hooks.access(null, this.paused);
      this.later();
    }
  }
  private later(): void {
    if (!this.closed && !this.paused)
      this.timer ??= setTimeout(() => {
        void this.open();
      }, RETRY_MS);
  }
  private async heard(device: Device, data: string): Promise<void> {
    const message = JSON.parse(data) as RoomClientMessage | RoomGreeting;
    if ('type' in message) {
      this.receive(device, message);
      return;
    }
    if (this.devices.has(device)) return;
    const identity = await identify(this.roomId, message);
    if (!identity || !this.admit(device, identity, message.invite ? await sha256(message.invite) : null)) {
      device.connection.send({ type: 'refused', code: 'membership' });
      device.connection.close('membership');
    }
  }
  private admit(device: Device, identity: RoomIdentity, invite: string | null): boolean {
    this.devices.add(device);
    const admitted = this.room.connect(device.connection, identity, invite);
    if (admitted) {
      device.admitted?.();
      device.connection.send({ type: 'ice', iceServers: [], relay: 'unavailable', expiresAt: null });
    } else this.devices.delete(device);
    this.keep();
    return admitted;
  }
  private receive(device: Device, message: RoomClientMessage): void {
    if (this.closed || !this.devices.has(device)) return;
    if (message.type === 'join') device.deviceId = message.deviceId;
    this.room.receive(device.connection, message);
    this.keep();
  }
  private leave(device: Device): void {
    if (this.devices.delete(device)) {
      this.room.disconnect(device.connection);
      this.keep();
    }
  }
  private device(address: string | null, send: (text: string) => void, close: () => void): Device {
    const device: Device = {
      address,
      deviceId: null,
      connection: { send: message => send(this.withAddress(message, device)), close },
    };
    return device;
  }
  /** Browsers hide their address behind a name that many networks do not resolve. The helper has seen the real one. */
  private withAddress(message: RoomServerMessage, receiver: Device): string {
    const text = JSON.stringify(message);
    if (message.type !== 'signal') return text;
    const sender = [...this.devices].find(device => device.deviceId === message.from),
      address = sender && (sender.address ?? nearest(this.access?.addresses ?? [], receiver.address));
    return address ? text.replace(HIDDEN_ADDRESS, address) : text;
  }
  private keep(): void {
    const state: LanRoomState = {
        directory: this.directory,
        members: this.store.members(),
        invites: this.store.invites(),
        ...(this.paused ? { paused: true as const } : {}),
      },
      text = JSON.stringify(state);
    if (this.closed || text === this.saved) return;
    this.saved = text;
    this.hooks.save(JSON.parse(text) as LanRoomState);
  }
}
/** The own address in the network the other device is in. */
export function nearest(addresses: readonly string[], other: string | null): string | undefined {
  const common = (address: string): number => {
    const parts = address.split('.'),
      wanted = (other ?? '').split('.');
    let same = 0;
    while (same < 4 && parts[same] === wanted[same]) same += 1;
    return same;
  };
  return addresses.toSorted((a, b) => common(b) - common(a))[0];
}
