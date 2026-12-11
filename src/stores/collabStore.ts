import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import type { OverwrittenValue } from '../collab/operations/applyOperation';
import { readCollabFeatures, type CollabFeature } from '../collab/features';
import type { CollabMember, CollabRole } from '../collab/protocol';
import type { RoomView } from '../collab/room/RoomClient';
import { formatNumber, msg, t } from '../i18n';

/** `refused`: no access (any more); `reload`: the room runs other rules, and a reload goes on with them. */
export type CollabConnection = 'offline' | 'joining' | 'live' | 'refused' | 'reload';
export interface CollabMessage {
  id: string;
  text: string;
  detail?: string;
  /** Own values someone replaced, to put back. */ restore?: OverwrittenValue[];
  /** Opens the list of edits that did not end up as made. */ review?: boolean;
  /** Goes to this comment. */ comment?: string;
  /** About the open project, not the room: stays when sharing starts or stops. */ project?: boolean;
  /** Offers to reload the page (the room moved to rules this editor has to start again with). */ reload?: boolean;
}
/** This computer works for another device. `percent`: of an export. */
export interface Rendering {
  device: string;
  name: string;
  kind: 'picture' | 'export';
  percent: number | null;
}
/** Someone wants this computer to work for them. */
export interface RenderQuestion {
  id: string;
  name: string;
  kind: Rendering['kind'];
  guest: boolean;
}
/** Why shared media is not here yet: a short label for the item and a sentence with what helps. */
/** `preview`: a preview stands in for the file meanwhile. */
export interface MediaNote {
  label: string;
  detail: string;
  preview?: boolean;
}
export const TAP_TO_LOAD = msg('Tap to load');
/** Shared media on its way right now. `total` is null where nobody knows it, as for previews that come piece by piece. `media`: id in the project. */
export interface MediaTransfer {
  id: string;
  direction: 'in' | 'out';
  device: string;
  kind: 'preview' | 'original' | 'export' | 'data';
  media: string | null;
  done: number;
  total: number | null;
  perSecond: number;
  relayed: boolean;
}
interface CollabStore {
  /** Room of the open project, null while it is not shared. */
  roomId: string | null;
  /** This server offers sharing. */
  available: boolean;
  /** Parts of working together that this server has switched on. */
  features: CollabFeature[];
  /** This account has been told that sharing is there; null without an account. */
  announced: boolean | null;
  /** The project is shared or open in several tabs. */
  together: boolean;
  /** Its room merges typing in the same text (text rules); false where the text typed last wins. */
  typingTogether: boolean;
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
  /** The preview comes from this computer ("Ann’s computer"), because media is missing here or it was chosen. `hidden`: their window is in the background and draws nothing. */
  remotePicture: { from: string; hidden: boolean } | null;
  /** This device in the room. */ deviceId: string | null;
  /** Device whose picture the preview shows by choice, although the media is here; for a phone beside a strong computer. */
  pictureFrom: string | null;
  /** Device chosen for video exports, 'here' for this one; null: where the files are. */
  exportOn: string | null;
  /** By media id. */
  mediaNotes: Record<string, MediaNote>;
  /** Missing files that were linked on this device, not received: only here can somebody find them. */
  ownMissing: string[];
  renderQuestions: RenderQuestion[];
  rendering: Rendering[];
  /** Empty while no media moves. */
  transfers: MediaTransfer[];
  /** What happened to own edits; nothing is taken back silently. */
  messages: CollabMessage[];
  /** Whether this device keeps the editor for networks without internet. */
  offlineEditor: 'no' | 'saving' | 'ready' | 'failed';
  dialog: 'share' | 'join' | null;
  invitation: string | null;
  setDialog: (dialog: 'share' | 'join' | null, invitation?: string | null) => void;
  dismissMessage: (id: string) => void;
}
export const COLLAB_IDLE = {
  roomId: null,
  connection: 'offline',
  member: null,
  waiting: 0,
  room: null,
  lanRoom: null,
  relayed: false,
  watchers: [],
  remotePicture: null,
  deviceId: null,
  pictureFrom: null,
  exportOn: null,
  mediaNotes: {},
  ownMissing: [],
  transfers: [],
  renderQuestions: [],
  rendering: [],
  messages: [],
} satisfies Partial<CollabStore>;
/** The idle state, keeping notes about the open project (a repair on open happens just before sharing starts). */
export const collabIdle = (state: { messages: CollabMessage[] }) => ({
  ...COLLAB_IDLE,
  messages: state.messages.filter(message => message.project),
});
export const ROLE_LABELS: Record<CollabRole, string> = {
  view: 'Can view',
  comment: 'Can comment',
  edit: 'Can edit',
  manage: 'Can manage',
};

const FEATURES_KEY = 'ms.collab.features';
/** What the server said last; a network without internet cannot ask it. */
function rememberedFeatures(): CollabFeature[] {
  try {
    return readCollabFeatures(localStorage.getItem(FEATURES_KEY));
  } catch {
    return [];
  }
}
export function setCollabFeatures(features: CollabFeature[]): void {
  try {
    localStorage.setItem(FEATURES_KEY, features.join(','));
  } catch {
    /* asked again next time */
  }
  useCollabStore.setState({ features });
}
export const hasCollabFeature = (feature: CollabFeature): boolean =>
  useCollabStore.getState().features.includes(feature);

/** Live state of the shared project for the interface. Nothing here is saved. */
export const useCollabStore = create<CollabStore>()(
  subscribeWithSelector(set => ({
    ...COLLAB_IDLE,
    together: false,
    typingTogether: false,
    available: false,
    features: rememberedFeatures(),
    announced: null,
    offlineEditor: 'no',
    dialog: null,
    invitation: null,
    setDialog: (dialog, invitation = null) => set({ dialog, invitation }),
    dismissMessage: id => set(state => ({ messages: state.messages.filter(message => message.id !== id) })),
  })),
);

/** What the Media panel says about a file whose original is not here yet, with the progress of its transfer. */
export function useMediaNote(id: string): MediaNote | undefined {
  const note = useCollabStore(state => state.mediaNotes[id]);
  const percent = useCollabStore(state => {
    const loading = state.transfers.find(
      transfer => transfer.direction === 'in' && transfer.kind === 'original' && transfer.media === id,
    );
    return loading?.total ? Math.floor((loading.done / loading.total) * 100) : null;
  });
  return note && percent !== null ? { ...note, label: note.preview ? t('Original {percent} %', { percent: formatNumber(percent) }) : t('Loading {percent} %', { percent: formatNumber(percent) }) } : note;
}
