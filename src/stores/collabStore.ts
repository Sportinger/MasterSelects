import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import type { OverwrittenValue } from '../collab/operations/applyOperation';
import type { CollabMember, CollabRole } from '../collab/protocol';
import type { RoomView } from '../collab/room/RoomClient';

export type CollabConnection = 'offline' | 'joining' | 'live' | 'refused';
export interface CollabMessage { id: string; text: string; detail?: string; /** Own values someone replaced, to put back. */ restore?: OverwrittenValue[]; /** Opens the list of edits that did not end up as made. */ review?: boolean; /** Goes to this comment. */ comment?: string }
interface CollabStore {
  /** Room of the open project, null while it is not shared. */
  roomId: string | null;
  /** This server offers sharing. */
  available: boolean;
  /** The project is shared or open in several tabs. */
  together: boolean;
  connection: CollabConnection;
  /** The own person in the room. */
  member: CollabMember | null;
  /** Own edits the others do not have yet. */
  waiting: number;
  room: RoomView | null;
  /** The room runs on this computer for the local network; `open`: other devices can reach it. Null: the room is elsewhere. */
  lanRoom: { open: boolean; /** Closed to the network on purpose. */ paused: boolean } | null;
  /** Edits pass through the relay because the networks allow no direct line. */
  relayed: boolean;
  /** People who watch the programme picture of this device. */
  watchers: string[];
  /** The preview comes from the computer of this person, because media is missing here. `hidden`: their window is in the background and draws nothing. */
  remotePicture: { from: string; hidden: boolean } | null;
  /** What happened to own edits; nothing is taken back silently. */
  messages: CollabMessage[];
  /** Whether this device keeps the editor for networks without internet. */
  offlineEditor: 'no' | 'saving' | 'ready' | 'failed';
  dialog: 'share' | 'join' | null;
  invitation: string | null;
  setDialog: (dialog: 'share' | 'join' | null, invitation?: string | null) => void;
  dismissMessage: (id: string) => void;
}
export const COLLAB_IDLE = { roomId: null, connection: 'offline', member: null, waiting: 0, room: null, lanRoom: null, relayed: false, watchers: [], remotePicture: null, messages: [] } satisfies Partial<CollabStore>;
export const ROLE_LABELS: Record<CollabRole, string> = { view: 'Can view', comment: 'Can comment', edit: 'Can edit', manage: 'Can manage' };

/** Live state of the shared project for the interface. Nothing here is saved. */
export const useCollabStore = create<CollabStore>()(subscribeWithSelector(set => ({
  ...COLLAB_IDLE, together: false, available: false, offlineEditor: 'no', dialog: null, invitation: null,
  setDialog: (dialog, invitation = null) => set({ dialog, invitation }),
  dismissMessage: id => set(state => ({ messages: state.messages.filter(message => message.id !== id) })),
})));
