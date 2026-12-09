import { DEV, useChatStore } from '../../stores/chatStore';
import { PresencePeople } from '../collab/PresencePeople';
import { useDevChatNotification } from '../common/toolbar/useDevChatNotification';

/** Circles and chat of a shared project, over the preview. */
export function PhoneChat() {
  const devTabOpen = useChatStore(state => state.thread === DEV);
  const dev = useDevChatNotification({ paused: devTabOpen });
  return (
    <div className="phone-chat">
      <PresencePeople phone dev={dev} />
    </div>
  );
}
