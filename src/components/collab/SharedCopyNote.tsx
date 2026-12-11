import { useCollabStore } from '../../stores/collabStore';
import { t } from '../../i18n';

/** A copy of a shared project is its own project. Says so wherever one is made; nothing while the project is not shared. */
export function SharedCopyNote({ className }: { className?: string }) {
  const shared = useCollabStore(state => state.roomId !== null);
  return shared ? <p className={className} role="note">{t('This project is shared. The copy is separate: edits in it do not reach the others.')}</p> : null;
}
