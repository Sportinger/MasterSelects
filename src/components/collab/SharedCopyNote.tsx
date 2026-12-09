import { useCollabStore } from '../../stores/collabStore';

/** A copy of a shared project is its own project. Says so wherever one is made; nothing while the project is not shared. */
export function SharedCopyNote({ className }: { className?: string }) {
  const shared = useCollabStore(state => state.roomId !== null);
  return shared ? <p className={className} role="note">This project is shared. The copy is separate: edits in it do not reach the others.</p> : null;
}
