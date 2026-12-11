/**
 * Moving a shared project that still runs rules 1 (the text typed last wins) to the text rules (typing merges).
 * Someone who may edit and has the part `text` on asks the room once per connection; the room then turns every
 * connection away with `rules`, and each editor saves the newer rules and starts again with them (a reload).
 * Nothing is lost: own edits wait in the outbox, which is stored, and are sent after the reload. Where the room
 * cannot move (a room on an older device or server, a locked cloud room), text fields say that the later text wins.
 * Away from the production site (a preview, a dev server) an editor moves only rooms shared on its own origin, so a
 * production invitation opened there by mistake cannot move a real project before the part is on in production.
 */
import {
  COLLAB_RULES_VERSION,
  COLLAB_SUPPORTED_RULES,
  COLLAB_TEXT_RULES_VERSION,
  type CollabMember,
} from '../../../collab/protocol';
import { ROLE_RANK } from '../../../collab/room/roomProtocol';
import { useCollabStore, type CollabMessage } from '../../../stores/collabStore';
import { Logger } from '../../logger';
import { loadSharedText } from './collabText';
import { t } from '../../../i18n';

const log = Logger.create('TextRules');

/**
 * Whether this device asks its room to merge typing, on every connection until the room moved.
 * The room decides: it ignores the request while it is locked (unpaid cloud storage), and the fields keep saying
 * that the text typed last wins (`LaterTextWinsHint`).
 */
export function shouldRaiseRules(
  rules: number,
  member: CollabMember | null,
  { textOn, sharedOn, origin }: { textOn: boolean; sharedOn: string | undefined; origin: string },
): boolean {
  return (
    textOn &&
    mayMoveRoomsHere(sharedOn, origin) &&
    rules < COLLAB_TEXT_RULES_VERSION &&
    !!member &&
    ROLE_RANK[member.role] >= ROLE_RANK.edit
  );
}
/** The sites where every shared project may move; MasterSelects in production. */
export const PRODUCTION_ORIGINS: readonly string[] = ['https://www.masterselects.com', 'https://masterselects.com'];
/**
 * Calls `ask` whenever this editor's parts change; returns the stop. The editor starts with the parts it remembered,
 * and the server's answer, which can turn `text` on, often comes after the room is live.
 */
export const onPartsChange = (ask: () => void): (() => void) => useCollabStore.subscribe(state => state.features, ask);

/** Whether an editor on `origin` may move a room that was shared on `sharedOn` (unknown: joined, or shared before it was noted). */
export const mayMoveRoomsHere = (sharedOn: string | undefined, origin: string): boolean =>
  PRODUCTION_ORIGINS.includes(origin) || sharedOn === origin;
/** The next rules this editor can run after the room turned it away for `rules`; null when it knows none. */
export const newerRules = (rules: number): number | null =>
  COLLAB_SUPPORTED_RULES.find(candidate => candidate > rules) ?? null;

export interface FollowRules {
  /** Rules this device connected with. */
  current: number;
  /** Stores the room's rules with the project (RoomRecord.rules), so the next start uses them. */
  save(rules: number): Promise<void>;
  notify(message: Omit<CollabMessage, 'id'>): void;
  /** This device asked for the move: it starts again at once. */
  raisedHere: boolean;
  reload(): void;
  hidden(): boolean;
}
/** The room turned this device away for its rules. */
export async function followRoomRules({ current, save, notify, raisedHere, reload, hidden }: FollowRules): Promise<void> {
  const next = newerRules(current || COLLAB_RULES_VERSION);
  if (next === null) {
    notify({
      text: t('This project needs a newer MasterSelects version'),
      detail: t('Reload the page to update. Your edits are kept and sent once you are back.'),
      reload: true,
    });
    return;
  }
  try {
    if (next >= COLLAB_TEXT_RULES_VERSION) await loadSharedText();
    await save(next);
  } catch (error) {
    log.error('The newer rules of this project could not be stored', error);
    notify({
      text: t('This project could not switch to typing together'),
      detail: t('Reload the page to try again. Your edits are kept.'),
      reload: true,
    });
    return;
  }
  log.info(`The room runs rules ${next} now; this editor starts again with them`);
  // A tab nobody looks at starts again right away; a person in the middle of work decides when.
  if (raisedHere || hidden()) {
    reload();
    return;
  }
  notify({
    text: t('Typing together is on in this project'),
    detail: t('Reload to go on editing with the others. Your edits are kept and sent after the reload.'),
    reload: true,
  });
}
