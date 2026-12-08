import { Logger } from '../../../logger';

const log = Logger.create('OpenEditSettlement');

/**
 * Ends one kind of open edit before the project is switched or closed. Returns what it did, for the log,
 * or null when nothing was open.
 */
export type OpenEditSettler = () => string | null;
const settlers: Set<OpenEditSettler> = import.meta.hot?.data?.openEditSettlers ?? new Set();

export function registerOpenEditSettler(settler: OpenEditSettler): () => void {
  settlers.add(settler);
  return () => { settlers.delete(settler); };
}

/**
 * A project cannot be handed over while a transaction is open. Edits that are still running when the person
 * opens or creates another project are ended here by their owners: a drag or sheet is saved, a tutorial's demo
 * content is removed. Work that cannot end at once (an assistant's running batch) registers nothing and still
 * refuses the switch.
 */
export function settleOpenEdits(): void {
  for (const settler of [...settlers]) {
    try {
      const outcome = settler();
      if (outcome) log.warn(`Before the project switch: ${outcome}`);
    } catch (error) { log.error('An open edit could not be ended before the project switch', error); }
  }
}

if (import.meta.hot) {
  import.meta.hot.dispose(data => { data.openEditSettlers = settlers; });
  import.meta.hot.accept();
}
