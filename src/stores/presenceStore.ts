import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import type { Stroke } from '../collab/comments/reviewComments';
import type { OperationBody } from '../collab/protocol';
import type { DockLayout, PanelType } from '../types/dock';

export interface PresenceObject { kind: 'clip' | 'media' | 'node' | 'composition'; id: string; name?: string }
export interface PresenceAgent { id: string; compositionId: string | null; /** Touched last. */ clips: string[] }
/** Where one person is in one tab. Sent to the others, never stored. */
export interface PresenceState {
  /** This tab, for `following`. */ id: string;
  panel: PanelType | null;
  object: PresenceObject | null;
  /** The control in use, as its label reads. */ field: string | null;
  compositionId: string | null;
  playhead: number; playing: boolean;
  clips: string[]; media: string[];
  /** Relative to the panel it is over. */ pointer: { panel: PanelType; x: number; y: number } | null;
  /** Clips under a drag, as they would be placed. */ drag: { clip: string; track: string; start: number; duration: number }[];
  /** What an unfinished edit does so far. */ gesture: OperationBody | null;
  view: { zoom: number; scrollX: number };
  /** The person this one follows, who then also sends the layout. */ following: string | null;
  layout: DockLayout | null;
  /** Assistants that work in this tab. */ agents?: PresenceAgent[];
  /** Being drawn on the picture of `sketchOn` right now. */ sketch?: Stroke[]; sketchOn?: string | null;
}
export interface PresencePerson { id: string; memberId: string; name: string; color: string; /** An assistant of that person. */ agent?: boolean; state: PresenceState }
interface PresenceStore {
  people: PresencePerson[];
  following: string | null;
  /** For focused work: the people bar stays, marks and pointers in the panels go. */
  quiet: boolean;
  setQuiet: (quiet: boolean) => void;
}
/** Who is where in the open project. Live state only. */
export const usePresenceStore = create<PresenceStore>()(subscribeWithSelector(set => ({ people: [], following: null, quiet: false, setQuiet: quiet => set({ quiet }) })));
